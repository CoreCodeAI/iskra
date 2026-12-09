// Package service watches the issued deposit addresses, keeps the
// cumulative totals the app credits from, and sweeps balances into the
// treasury.
package service

import (
	"context"
	"crypto/ecdsa"
	"fmt"
	"log/slog"
	"math/big"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/alchemy"
	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/ethereum/go-ethereum/common"
)

// Chain is what the service asks of a node. *chain.Reader implements it.
type Chain interface {
	ConfirmedBlock(ctx context.Context) (chain.Block, error)
	BlockAt(ctx context.Context, number uint64) (chain.Block, error)
	Balances(ctx context.Context, b chain.Block, addrs []common.Address) ([]chain.Balance, error)
	NonceAt(ctx context.Context, b chain.Block, a common.Address) (uint64, error)
	Nonce(ctx context.Context, a common.Address, tag string) (uint64, error)
	NativeBalance(ctx context.Context, a common.Address) (*big.Int, error)
	TokenBalance(ctx context.Context, t chain.Token, a common.Address) (*big.Int, error)
	GasPrice(ctx context.Context) (*big.Int, error)
	EstimateGas(ctx context.Context, from, to common.Address, value *big.Int, data []byte) (uint64, error)
	SendRaw(ctx context.Context, raw []byte) error
	Receipt(ctx context.Context, h common.Hash) (*chain.Receipt, error)
	TxKnown(ctx context.Context, h common.Hash) (bool, error)
}

// Keys derives deposit addresses and their keys. *hd.Deriver implements it.
type Keys interface {
	Address(index uint32) (common.Address, error)
	PrivateKey(index uint32) (*ecdsa.PrivateKey, error)
	// TronAccount is the account hash of the user's TRON address.
	TronAccount(index uint32) (common.Address, error)
}

// Net is one network with its two providers.
type Net struct {
	N chain.Network
	// Main is Alchemy: every read and every broadcast starts here.
	Main Chain
	// Check is the chain team's public node. Nothing is credited or
	// settled until it returns the same answer at the same block.
	Check Chain
}

// Config is what the service runs with.
type Config struct {
	Store   *store.Store
	Keys    Keys
	GasKey  *ecdsa.PrivateKey
	Nets    []*Net
	HMACKey []byte
	// Notify manages the webhooks; nil leaves them alone.
	Notify *alchemy.Notify
	// HookURL is the public webhook URL; the network's name is appended.
	HookURL string
	// Tron watches TRON USDT, credited and never swept; nil leaves TRON out.
	Tron *TronNet
	// Sweep turns sweeping on. It never applies to TRON.
	Sweep bool
	// BackupDir receives an hourly copy of the database; empty turns the
	// copies off.
	BackupDir string
	Log       *slog.Logger
}

// Service is the running deposit service.
type Service struct {
	Config
	gasAddr common.Address
	now     func() time.Time
	// poll is how often a gas top-up's receipt is asked for, 30 times.
	poll time.Duration

	mu       sync.Mutex
	dirty    map[string]map[uint32]uint64 // network → user → block to wait for
	alerted  map[string]time.Time
	strikes  map[string]int
	checked  map[uint32]time.Time
	failures map[string]int
	backoff  map[string]time.Time // network → no dirty reads before
	tronHot  map[uint32]time.Time // user → when their dialog last asked
}

// New returns a service for a configuration.
func New(c Config) *Service {
	if c.Log == nil {
		c.Log = slog.Default()
	}
	s := &Service{
		Config:   c,
		now:      time.Now,
		poll:     3 * time.Second,
		dirty:    map[string]map[uint32]uint64{},
		alerted:  map[string]time.Time{},
		strikes:  map[string]int{},
		checked:  map[uint32]time.Time{},
		failures: map[string]int{},
		backoff:  map[string]time.Time{},
		tronHot:  map[uint32]time.Time{},
	}
	if c.GasKey != nil {
		s.gasAddr = addressOf(c.GasKey)
	}
	return s
}

func (s *Service) net(name string) *Net {
	for _, n := range s.Nets {
		if n.N.Name == name {
			return n
		}
	}
	return nil
}

// Alert levels.
const (
	Warning  = "warning"
	Critical = "critical"
)

// alert queues a message for the operators, at most once an hour per key.
func (s *Service) alert(ctx context.Context, level, key, text string) {
	s.mu.Lock()
	last, seen := s.alerted[key]
	if seen && s.now().Sub(last) < time.Hour {
		s.mu.Unlock()
		return
	}
	s.alerted[key] = s.now()
	s.mu.Unlock()
	s.Log.Warn("alert", "level", level, "key", key, "text", text)
	if err := s.Store.AddAlert(ctx, level, text); err != nil {
		s.Log.Error("recording an alert failed", "err", err)
	}
}

// strike counts a condition seen again; clear resets it. A condition that
// a lagging node can cause alerts only once it repeats.
func (s *Service) strike(key string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.strikes[key]++
	return s.strikes[key]
}

func (s *Service) clear(key string) {
	s.mu.Lock()
	delete(s.strikes, key)
	s.mu.Unlock()
}

func (s *Service) markDirty(network string, user uint32, block uint64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	m := s.dirty[network]
	if m == nil {
		m = map[uint32]uint64{}
		s.dirty[network] = m
	}
	if block > m[user] || m[user] == 0 {
		m[user] = block
	}
}

// Run runs every loop until ctx ends.
func (s *Service) Run(ctx context.Context) {
	var wg sync.WaitGroup
	every := func(first, period time.Duration, f func(context.Context)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			t := time.NewTimer(first)
			defer t.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-t.C:
				}
				f(ctx)
				t.Reset(period)
			}
		}()
	}
	every(30*time.Second, 30*time.Minute, s.reconcile)
	if s.BackupDir != "" {
		every(time.Minute, time.Hour, s.backup)
	}
	every(5*time.Second, 5*time.Second, s.readDirty)
	if s.Notify != nil {
		every(time.Second, time.Minute, s.syncHooks)
	}
	if s.Tron != nil {
		every(20*time.Second, tronHotEvery, s.readTronHot)
		every(2*time.Minute, tronReconcileEvery, s.reconcileTron)
	}
	if s.Sweep {
		for _, n := range s.Nets {
			every(time.Minute, 2*time.Minute, func(ctx context.Context) { s.sweepNetwork(ctx, n) })
		}
	}
	wg.Wait()
}

// reconcile reads every issued address on every network.
func (s *Service) reconcile(ctx context.Context) {
	users, err := s.Store.Addresses(ctx)
	if err != nil {
		s.Log.Error("reconcile: listing addresses failed", "err", err)
		return
	}
	for _, n := range s.Nets {
		for _, part := range chunks(users, chain.DefaultBatch/len(n.N.Tokens)) {
			if _, err := s.readUsers(ctx, n, part); err != nil {
				s.Log.Error("reconcile: read failed", "network", n.N.Name, "users", len(part), "err", err)
				if s.strike("reconcile:"+n.N.Name) >= 3 {
					s.alert(ctx, Warning, "reconcile:"+n.N.Name, fmt.Sprintf("链上充值：%s 对账连续失败：%v", n.N.Display, err))
				}
				continue
			}
			s.clear("reconcile:" + n.N.Name)
			// Stay well under the free tier's per-second limit.
			select {
			case <-ctx.Done():
				return
			case <-time.After(300 * time.Millisecond):
			}
		}
	}
	s.Log.Info("reconciled", "addresses", len(users))
}

// readDirty reads the addresses a webhook or a sweep named, once the
// network's confirmed block has reached the block they moved in.
func (s *Service) readDirty(ctx context.Context) {
	for _, n := range s.Nets {
		s.mu.Lock()
		pending := len(s.dirty[n.N.Name])
		wait := s.now().Before(s.backoff[n.N.Name])
		s.mu.Unlock()
		if pending == 0 || wait {
			continue
		}
		b, err := n.Main.ConfirmedBlock(ctx)
		if err != nil {
			s.Log.Warn("confirmed block failed", "network", n.N.Name, "err", err)
			continue
		}
		var ready []store.Address
		s.mu.Lock()
		for u, block := range s.dirty[n.N.Name] {
			if block <= b.Number {
				ready = append(ready, store.Address{UserID: u})
			}
		}
		s.mu.Unlock()
		for i := range ready {
			a, err := s.Store.AddressOf(ctx, ready[i].UserID)
			if err != nil || a == "" {
				s.Log.Error("dirty address not found", "user", ready[i].UserID, "err", err)
				continue
			}
			ready[i].Address = a
		}
		for _, part := range chunks(ready, chain.DefaultBatch/len(n.N.Tokens)) {
			read, err := s.readUsers(ctx, n, part)
			if err != nil {
				s.Log.Warn("read failed", "network", n.N.Name, "err", err)
				// A held or failing read is retried a minute later, not
				// every five seconds against a keyless public node.
				s.mu.Lock()
				s.backoff[n.N.Name] = s.now().Add(time.Minute)
				s.mu.Unlock()
				if s.strike("dirty:"+n.N.Name) >= 10 {
					s.alert(ctx, Warning, "dirty:"+n.N.Name, fmt.Sprintf("链上充值：%s 读取连续失败 10 次，新到账暂缓入账：%v", n.N.Display, err))
				}
				continue
			}
			s.clear("dirty:" + n.N.Name)
			// The read is at the block both providers confirm, which can be
			// below the main provider's: an address that moved after it
			// stays marked for the next round.
			s.mu.Lock()
			for _, u := range part {
				if s.dirty[n.N.Name][u.UserID] <= read {
					delete(s.dirty[n.N.Name], u.UserID)
				}
			}
			s.mu.Unlock()
		}
	}
}

func chunks[T any](xs []T, size int) [][]T {
	if size < 1 {
		size = 1
	}
	var out [][]T
	for len(xs) > 0 {
		k := min(size, len(xs))
		out = append(out, xs[:k])
		xs = xs[k:]
	}
	return out
}

// backupsKept is how many hourly copies of the database stay: two days.
const backupsKept = 48

// backup copies the database into BackupDir once an hour and keeps the
// newest backupsKept copies. The sweeps table is the only record of what left
// each address, and without it every total would read low; the disk's daily
// snapshot covers losing the machine, these copies a bad write.
func (s *Service) backup(ctx context.Context) {
	if err := s.writeBackup(ctx); err != nil {
		s.Log.Warn("backup failed", "err", err)
		if s.strike("backup") >= 3 {
			s.alert(ctx, Warning, "backup", fmt.Sprintf("链上充值：数据库备份连续 3 次失败：%v", err))
		}
		return
	}
	s.clear("backup")
}

func (s *Service) writeBackup(ctx context.Context) error {
	if err := os.MkdirAll(s.BackupDir, 0o700); err != nil {
		return err
	}
	path := filepath.Join(s.BackupDir, "deposit-"+s.now().UTC().Format("20060102T15")+".db")
	if _, err := os.Stat(path); err == nil {
		return nil
	}
	if err := s.Store.Backup(ctx, path); err != nil {
		os.Remove(path)
		return err
	}
	names, err := filepath.Glob(filepath.Join(s.BackupDir, "deposit-*.db"))
	if err != nil {
		return err
	}
	sort.Strings(names)
	for len(names) > backupsKept {
		if err := os.Remove(names[0]); err != nil {
			return err
		}
		names = names[1:]
	}
	return nil
}
