package service

import (
	"context"
	"fmt"
	"math/big"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/CoreCodeAI/iskra/deposit/internal/tron"
)

// TRON deposits: each user also gets a TRON address, derived from the same
// seed at m/44'/195'/0'/0/<user id>, that takes Tether's TRC-20 USDT. They are
// credited and never swept, so an address's received total is simply its
// balance. Should sweeping ever come, received must become balance + sweeps
// as on the EVM networks, and the read must happen at one block.
//
// TRON has no Alchemy webhook. Addresses whose dialog is open are read every
// few seconds, and every address every tronReconcileEvery. Each read asks two
// nodes for the balance in their solidified (irreversible) state and records
// the smaller: one node that lies can only raise its own answer, and a node
// that lags is caught up with on the next read.

// TronSource is what the service asks of a TRON node. *tron.Client
// implements it.
type TronSource interface {
	Solidified(ctx context.Context) (tron.Block, error)
	BlockAt(ctx context.Context, n uint64) (tron.Block, error)
	TokenBalance(ctx context.Context, t tron.Token, owner string) (*big.Int, error)
}

// TronNet is TRON with its two nodes.
type TronNet struct {
	Main  TronSource
	Check TronSource
}

const (
	// tronHotFor is how long after a user opens the deposit dialog, or asks
	// for a check, their TRON address is read every tronHotEvery.
	tronHotFor   = 30 * time.Minute
	tronHotEvery = 15 * time.Second
	// tronReconcileEvery reads every TRON address. Public nodes take no key,
	// so this is paced rather than frequent.
	tronReconcileEvery = 2 * time.Hour
	// tronDisagreeAlertAfter is how many reads in a row may find the two
	// nodes' balances different before the operators hear of it: a lag
	// after a deposit lasts a read or two, a node that keeps lying does not
	// stop.
	tronDisagreeAlertAfter = 20
)

// issueTron derives, records and starts watching a user's TRON address.
func (s *Service) issueTron(ctx context.Context, user uint32) (string, error) {
	acc, err := s.Keys.TronAccount(user)
	if err != nil {
		return "", err
	}
	addr := tron.Encode(acc)
	created, err := s.Store.IssueTronAddress(ctx, user, addr)
	if err != nil {
		return "", err
	}
	if created {
		s.Log.Info("tron address issued", "user", user, "address", addr)
	}
	s.markTronHot(user)
	return addr, nil
}

func (s *Service) markTronHot(user uint32) {
	s.mu.Lock()
	s.tronHot[user] = s.now()
	s.mu.Unlock()
}

// readTronHot reads the TRON addresses of users who opened the dialog lately.
func (s *Service) readTronHot(ctx context.Context) {
	var users []store.Address
	s.mu.Lock()
	for u, since := range s.tronHot {
		if s.now().Sub(since) > tronHotFor {
			delete(s.tronHot, u)
			continue
		}
		users = append(users, store.Address{UserID: u})
	}
	s.mu.Unlock()
	var ready []store.Address
	for _, u := range users {
		a, err := s.Store.TronAddressOf(ctx, u.UserID)
		if err != nil || a == "" {
			continue
		}
		ready = append(ready, store.Address{UserID: u.UserID, Address: a})
	}
	if len(ready) == 0 {
		return
	}
	if err := s.readTron(ctx, ready); err != nil {
		s.Log.Warn("tron read failed", "users", len(ready), "err", err)
		if s.strike("tron-read") >= 40 {
			s.alert(ctx, Warning, "tron-read", fmt.Sprintf("链上充值：TRON 读取连续失败约 10 分钟，TRON 到账暂缓入账：%v", err))
		}
		return
	}
	s.clear("tron-read")
}

// reconcileTron reads every TRON address.
func (s *Service) reconcileTron(ctx context.Context) {
	users, err := s.Store.TronAddresses(ctx)
	if err != nil {
		s.Log.Error("tron reconcile: listing addresses failed", "err", err)
		return
	}
	for _, part := range chunks(users, 20) {
		if err := s.readTron(ctx, part); err != nil {
			s.Log.Error("tron reconcile: read failed", "users", len(part), "err", err)
			if s.strike("tron-reconcile") >= 3 {
				s.alert(ctx, Warning, "tron-reconcile", fmt.Sprintf("链上充值：TRON 对账连续失败：%v", err))
			}
			continue
		}
		s.clear("tron-reconcile")
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Second):
		}
	}
	s.Log.Info("tron reconciled", "addresses", len(users))
}

// tronSolidifiedByBoth is the lower of the two nodes' solidified heights,
// with the same block id from each: two nodes on different chains read
// nothing.
func (s *Service) tronSolidifiedByBoth(ctx context.Context) (tron.Block, error) {
	m, err := s.Tron.Main.Solidified(ctx)
	if err != nil {
		return tron.Block{}, err
	}
	c, err := s.Tron.Check.Solidified(ctx)
	if err != nil {
		return tron.Block{}, fmt.Errorf("second node: %w", err)
	}
	if c.Number < m.Number {
		if m, err = s.Tron.Main.BlockAt(ctx, c.Number); err != nil {
			return tron.Block{}, err
		}
	} else if c.Number > m.Number {
		if c, err = s.Tron.Check.BlockAt(ctx, m.Number); err != nil {
			return tron.Block{}, fmt.Errorf("second node: %w", err)
		}
	}
	if m != c {
		return tron.Block{}, fmt.Errorf("nodes disagree on block %d: %s and %s", m.Number, m.ID, c.ID)
	}
	return m, nil
}

// readTron records each user's TRON USDT total: the smaller of the two
// nodes' solidified balances, labelled with the block both have solidified.
// Each node's state is at or past that block, and a balance that nothing
// sweeps only grows, so the smaller is never more than arrived.
func (s *Service) readTron(ctx context.Context, users []store.Address) error {
	b, err := s.tronSolidifiedByBoth(ctx)
	if err != nil {
		return err
	}
	t := tron.USDT
	for _, u := range users {
		m, err := s.Tron.Main.TokenBalance(ctx, t, u.Address)
		if err != nil {
			return err
		}
		c, err := s.Tron.Check.TokenBalance(ctx, t, u.Address)
		if err != nil {
			return fmt.Errorf("second node: %w", err)
		}
		bal := m
		key := fmt.Sprintf("tron-disagree:%d", u.UserID)
		if m.Cmp(c) != 0 {
			if c.Cmp(m) < 0 {
				bal = c
			}
			if s.strike(key) == tronDisagreeAlertAfter {
				s.alert(ctx, Critical, key, fmt.Sprintf("链上充值：两个 TRON 节点对用户 %d（%s）的 USDT 余额连续 %d 次不一致（%s 和 %s），按较小值入账，请核对",
					u.UserID, u.Address, tronDisagreeAlertAfter, chain.FormatUnits(m, t.Decimals), chain.FormatUnits(c, t.Decimals)))
			}
		} else {
			s.clear(key)
		}
		out, prev, err := s.Store.ApplyTotal(ctx, store.Total{
			UserID: u.UserID, Network: tron.Network, Token: t.Symbol,
			Received: bal, Balance: bal, Block: b.Number, BlockHash: b.ID,
		})
		if err != nil {
			return err
		}
		switch out {
		case store.Raised:
			s.Log.Info("received", "network", tron.Network, "user", u.UserID, "address", u.Address, "token", t.Symbol,
				"total", chain.FormatUnits(bal, t.Decimals), "was", chain.FormatUnits(prev, t.Decimals), "block", b.Number)
		case store.Lowered:
			s.alert(ctx, Critical, fmt.Sprintf("lowered:%s:%d:%s", tron.Network, u.UserID, t.Symbol),
				fmt.Sprintf("链上充值：用户 %d 的 TRON 地址 %s 上 USDT 余额从 %s 降到 %s（区块 %d）。TRON 不归集，余额本不该减少，需人工核对",
					u.UserID, u.Address, chain.FormatUnits(prev, t.Decimals), chain.FormatUnits(bal, t.Decimals), b.Number))
		}
	}
	return nil
}
