package service

import (
	"context"
	"crypto/ecdsa"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

// world is the chain both fake providers read; lie makes one disagree.
type world struct {
	mu       sync.Mutex
	block    chain.Block
	tokens   map[common.Address]map[common.Address]*big.Int // holder → contract → amount
	native   map[common.Address]*big.Int
	nonces   map[common.Address]uint64
	receipts map[common.Hash]*chain.Receipt
	sent     [][]byte
	price    *big.Int
	estimate uint64
	// mine, when set, is called for each broadcast transaction.
	mine func(raw []byte)
}

func newWorld() *world {
	return &world{
		block:    chain.Block{Number: 100, Hash: common.HexToHash("0x100")},
		tokens:   map[common.Address]map[common.Address]*big.Int{},
		native:   map[common.Address]*big.Int{},
		nonces:   map[common.Address]uint64{},
		receipts: map[common.Hash]*chain.Receipt{},
		price:    big.NewInt(1_000_000_000),
		estimate: 50_000,
	}
}

func (w *world) next() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.block.Number++
	w.block.Hash = common.BigToHash(new(big.Int).SetUint64(w.block.Number))
}

func (w *world) setToken(holder common.Address, t chain.Token, amount *big.Int) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.tokens[holder] == nil {
		w.tokens[holder] = map[common.Address]*big.Int{}
	}
	w.tokens[holder][t.Contract] = amount
}

func (w *world) token(holder common.Address, t chain.Token) *big.Int {
	if v := w.tokens[holder][t.Contract]; v != nil {
		return new(big.Int).Set(v)
	}
	return new(big.Int)
}

type fake struct {
	w    *world
	lie  bool
	down bool
	// lag puts this provider's confirmed tag this many blocks back; fork
	// gives it other hashes.
	lag   uint64
	fork  bool
	price *big.Int
}

func (f *fake) hashOf(n uint64) common.Hash {
	if f.fork {
		return common.BigToHash(new(big.Int).SetUint64(n + 1_000_000))
	}
	if n == f.w.block.Number {
		return f.w.block.Hash
	}
	return common.BigToHash(new(big.Int).SetUint64(n))
}

func (f *fake) ConfirmedBlock(context.Context) (chain.Block, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	n := f.w.block.Number - f.lag
	return chain.Block{Number: n, Hash: f.hashOf(n)}, nil
}

func (f *fake) BlockAt(_ context.Context, n uint64) (chain.Block, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	return chain.Block{Number: n, Hash: f.hashOf(n)}, nil
}

func (f *fake) Balances(_ context.Context, b chain.Block, addrs []common.Address) ([]chain.Balance, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	if f.down {
		return nil, fmt.Errorf("down")
	}
	// Any block of this provider's chain up to the newest is canonical. The
	// world keeps no history: every block reads today's balances.
	if b.Number > f.w.block.Number || b.Hash != f.hashOf(b.Number) {
		return nil, fmt.Errorf("block %d is not canonical", b.Number)
	}
	var out []chain.Balance
	for _, a := range addrs {
		for _, t := range testNet.Tokens {
			v := f.w.token(a, t)
			if f.lie {
				v.Add(v, big.NewInt(1))
			}
			out = append(out, chain.Balance{Address: a, Token: t, Amount: v})
		}
	}
	return out, nil
}

func (f *fake) NonceAt(_ context.Context, _ chain.Block, a common.Address) (uint64, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	return f.w.nonces[a], nil
}

func (f *fake) Nonce(_ context.Context, a common.Address, _ string) (uint64, error) {
	return f.NonceAt(context.Background(), chain.Block{}, a)
}

func (f *fake) NativeBalance(_ context.Context, a common.Address) (*big.Int, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	if v := f.w.native[a]; v != nil {
		return new(big.Int).Set(v), nil
	}
	return new(big.Int), nil
}

func (f *fake) TokenBalance(_ context.Context, t chain.Token, a common.Address) (*big.Int, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	return f.w.token(a, t), nil
}

func (f *fake) GasPrice(context.Context) (*big.Int, error) {
	if f.price != nil {
		return new(big.Int).Set(f.price), nil
	}
	return new(big.Int).Set(f.w.price), nil
}

func (f *fake) EstimateGas(context.Context, common.Address, common.Address, *big.Int, []byte) (uint64, error) {
	return f.w.estimate, nil
}

func (f *fake) SendRaw(_ context.Context, raw []byte) error {
	if f.down {
		return fmt.Errorf("down")
	}
	f.w.mu.Lock()
	for _, s := range f.w.sent {
		if string(s) == string(raw) {
			f.w.mu.Unlock()
			return nil
		}
	}
	f.w.sent = append(f.w.sent, raw)
	mine := f.w.mine
	f.w.mu.Unlock()
	if mine != nil {
		mine(raw)
	}
	return nil
}

func (f *fake) Receipt(_ context.Context, h common.Hash) (*chain.Receipt, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	if r := f.w.receipts[h]; r != nil {
		c := *r
		return &c, nil
	}
	return nil, nil
}

func (f *fake) TxKnown(_ context.Context, h common.Hash) (bool, error) {
	f.w.mu.Lock()
	defer f.w.mu.Unlock()
	return f.w.receipts[h] != nil, nil
}

var testNet = chain.Network{
	Name: "bsc", Display: "BNB Smart Chain", ChainID: 56, GasFloor: big.NewInt(1), MaxTopup: big.NewInt(1e15), PricePad: 100,
	Tokens: []chain.Token{
		{Symbol: "USDT", Contract: common.HexToAddress("0x55d398326f99059fF775485246999027B3197955"), Decimals: 18, Shown: true},
		{Symbol: "USDC", Contract: common.HexToAddress("0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d"), Decimals: 18, Shown: true},
	},
}

var usdt = testNet.Tokens[0]

// keys derives a fixed key per index.
type keys struct{}

func (keys) PrivateKey(i uint32) (*ecdsa.PrivateKey, error) {
	return crypto.ToECDSA(common.LeftPadBytes(big.NewInt(int64(i)+1000).Bytes(), 32))
}

func (k keys) Address(i uint32) (common.Address, error) {
	p, err := k.PrivateKey(i)
	if err != nil {
		return common.Address{}, err
	}
	return crypto.PubkeyToAddress(p.PublicKey), nil
}

type rig struct {
	t     *testing.T
	w     *world
	main  *fake
	check *fake
	s     *Service
	n     *Net
	ctx   context.Context
	clock time.Time
}

func newRig(t *testing.T) *rig {
	t.Helper()
	db, err := store.Open(filepath.Join(t.TempDir(), "deposit.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	w := newWorld()
	r := &rig{t: t, w: w, main: &fake{w: w}, check: &fake{w: w}, ctx: context.Background(), clock: time.Unix(1_800_000_000, 0)}
	r.n = &Net{N: testNet, Main: r.main, Check: r.check}
	gas, _ := crypto.ToECDSA(common.LeftPadBytes([]byte{7}, 32))
	r.s = New(Config{Store: db, Keys: keys{}, GasKey: gas, Nets: []*Net{r.n}, HMACKey: []byte("k"),
		Sweep: true, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	r.s.now = func() time.Time { return r.clock }
	db.SetClock(r.s.now)
	r.s.poll = time.Millisecond
	w.native[r.s.gasAddr] = big.NewInt(1e18)
	return r
}

func (r *rig) issue(user uint32) common.Address {
	r.t.Helper()
	a, err := r.s.Issue(r.ctx, user)
	if err != nil {
		r.t.Fatal(err)
	}
	return a
}

func (r *rig) read(user uint32) error {
	a, _ := r.s.Store.AddressOf(r.ctx, user)
	_, err := r.s.readUsers(r.ctx, r.n, []store.Address{{UserID: user, Address: a}})
	return err
}

func (r *rig) received(user uint32, token string) string {
	r.t.Helper()
	totals, err := r.s.Store.TotalsOf(r.ctx, user)
	if err != nil {
		r.t.Fatal(err)
	}
	for _, t := range totals {
		if t.Network == "bsc" && t.Token == token {
			return t.Received.String()
		}
	}
	return "none"
}

func (r *rig) alerts() []string {
	items, err := r.s.Store.Feed(r.ctx, 0, 500)
	if err != nil {
		r.t.Fatal(err)
	}
	var out []string
	for _, it := range items {
		if it.Alert != nil {
			out = append(out, it.Alert.Text)
		}
	}
	return out
}

func tokens(n int64) *big.Int { return new(big.Int).Mul(big.NewInt(n), big.NewInt(1e18)) }

// TronAccount is a key apart from the EVM one, as the real derivation path is.
func (k keys) TronAccount(i uint32) (common.Address, error) { return k.Address(i + 1_000_000) }
