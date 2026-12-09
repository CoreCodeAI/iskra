package service

import (
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/rlp"
)

type decoded struct {
	from  common.Address
	nonce uint64
	price *big.Int
	gas   uint64
	to    common.Address
	value *big.Int
	data  []byte
	hash  common.Hash
}

func decode(t *testing.T, raw []byte) decoded {
	t.Helper()
	var f struct {
		Nonce    uint64
		GasPrice *big.Int
		Gas      uint64
		To       common.Address
		Value    *big.Int
		Data     []byte
		V, R, S  *big.Int
	}
	if err := rlp.DecodeBytes(raw, &f); err != nil {
		t.Fatal(err)
	}
	unsigned, _ := rlp.EncodeToBytes([]any{f.Nonce, f.GasPrice, f.Gas, f.To, f.Value, f.Data, big.NewInt(56), uint(0), uint(0)})
	recid := new(big.Int).Sub(f.V, big.NewInt(56*2+35)).Uint64()
	sig := append(append(common.LeftPadBytes(f.R.Bytes(), 32), common.LeftPadBytes(f.S.Bytes(), 32)...), byte(recid))
	pub, err := crypto.SigToPub(crypto.Keccak256(unsigned), sig)
	if err != nil {
		t.Fatal(err)
	}
	return decoded{crypto.PubkeyToAddress(*pub), f.Nonce, f.GasPrice, f.Gas, f.To, f.Value, f.Data, crypto.Keccak256Hash(raw)}
}

// mine applies a broadcast transaction to the world in the next block,
// charging the estimate's gas, as a node would.
func (r *rig) mine(raw []byte) {
	d := decode(r.t, raw)
	w := r.w
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.nonces[d.from] != d.nonce {
		return
	}
	fee := new(big.Int).Mul(new(big.Int).SetUint64(w.estimate), d.price)
	have := w.native[d.from]
	if have == nil {
		have = new(big.Int)
	}
	cost := new(big.Int).Add(fee, d.value)
	if have.Cmp(cost) < 0 || d.gas < w.estimate {
		r.t.Errorf("tx from %s cannot pay: has %s, needs %s (gas %d)", d.from, have, cost, d.gas)
		return
	}
	w.native[d.from] = new(big.Int).Sub(have, cost)
	if d.value.Sign() > 0 {
		to := w.native[d.to]
		if to == nil {
			to = new(big.Int)
		}
		w.native[d.to] = new(big.Int).Add(to, d.value)
	}
	if len(d.data) == 68 {
		amount := new(big.Int).SetBytes(d.data[36:68])
		dest := common.BytesToAddress(d.data[16:36])
		bal := w.tokens[d.from][d.to]
		w.tokens[d.from][d.to] = new(big.Int).Sub(bal, amount)
		if w.tokens[dest] == nil {
			w.tokens[dest] = map[common.Address]*big.Int{}
		}
		prev := w.tokens[dest][d.to]
		if prev == nil {
			prev = new(big.Int)
		}
		w.tokens[dest][d.to] = new(big.Int).Add(prev, amount)
	}
	w.nonces[d.from]++
	w.block.Number++
	w.block.Hash = common.BigToHash(new(big.Int).SetUint64(w.block.Number))
	w.receipts[d.hash] = &chain.Receipt{Status: 1, BlockNumber: w.block.Number, BlockHash: w.block.Hash}
}

func TestDepositIsCreditedOnceBothProvidersAgree(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	if err := r.read(42); err != nil {
		t.Fatal(err)
	}
	if got := r.received(42, "USDT"); got != tokens(10).String() {
		t.Fatalf("received %s", got)
	}
	if got := r.received(42, "USDC"); got != "none" {
		t.Fatalf("a token never received has a total: %s", got)
	}
	items, _ := r.s.Store.Feed(r.ctx, 0, 500)
	if len(items) != 1 || items[0].Total == nil {
		t.Fatalf("feed %+v", items)
	}
	// The same read again adds nothing to the feed.
	r.w.next()
	r.read(42)
	if items2, _ := r.s.Store.Feed(r.ctx, items[0].Seq, 500); len(items2) != 0 {
		t.Fatalf("an unchanged total re-entered the feed: %+v", items2)
	}
}

func TestProvidersDisagreeHoldsCredit(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.check.lie = true
	if err := r.read(42); err == nil {
		t.Fatal("a disputed read succeeded")
	}
	if got := r.received(42, "USDT"); got != "none" {
		t.Fatalf("credited %s on a disputed read", got)
	}
	if al := r.alerts(); len(al) != 1 || !strings.Contains(al[0], "不一致") {
		t.Fatalf("alerts %q", al)
	}
	r.check.lie, r.check.down = false, true
	if err := r.read(42); err == nil || r.received(42, "USDT") != "none" {
		t.Fatal("credited with the second provider down")
	}
}

func TestLowerTotalAlertsAndKeepsTheHigh(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.read(42)
	r.w.next()
	r.w.setToken(a, usdt, tokens(4))
	r.read(42)
	if got := r.received(42, "USDT"); got != tokens(10).String() {
		t.Fatalf("received %s", got)
	}
	if al := r.alerts(); len(al) != 1 || !strings.Contains(al[0], "降到") {
		t.Fatalf("alerts %q", al)
	}
}

func TestSweepKeepsTheTotalAndCountsDepositsDuringIt(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.w.native[a] = big.NewInt(1e18)
	r.read(42)

	// Broadcast but not mined; three more arrive meanwhile.
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err != nil {
		t.Fatal(err)
	}
	r.w.setToken(a, usdt, tokens(13))
	r.w.next()
	if err := r.read(42); err != nil {
		t.Fatal(err)
	}
	if got := r.received(42, "USDT"); got != tokens(13).String() {
		t.Fatalf("before the sweep is mined: %s", got)
	}

	// Now it is mined: the 10 it was signed for leave, 3 stay.
	r.w.mu.Lock()
	raw := r.w.sent[len(r.w.sent)-1]
	r.w.mu.Unlock()
	r.mine(raw)
	if got := r.w.token(chain.Treasury, usdt); got.Cmp(tokens(10)) != 0 {
		t.Fatalf("treasury has %s", got)
	}
	if err := r.read(42); err != nil {
		t.Fatal(err)
	}
	if got := r.received(42, "USDT"); got != tokens(13).String() {
		t.Fatalf("after the sweep: %s", got)
	}
	sweeps, _ := r.s.Store.Sweeps(r.ctx, "bsc", 42)
	if len(sweeps) != 1 || sweeps[0].State != store.Mined || sweeps[0].Amount.Cmp(tokens(10)) != 0 {
		t.Fatalf("sweeps %+v", sweeps)
	}
	if al := r.alerts(); len(al) != 0 {
		t.Fatalf("alerts %q", al)
	}
}

func TestGasTopUpIsOnlyTheShortfall(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.read(42)
	r.w.mine = r.mine
	gas := withMargin(r.w.estimate)
	need := new(big.Int).Mul(new(big.Int).SetUint64(gas), r.w.price)
	left := new(big.Int).Div(need, big.NewInt(3))
	r.w.native[a] = new(big.Int).Set(left)

	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err != nil {
		t.Fatal(err)
	}
	if len(r.w.sent) != 2 {
		t.Fatalf("sent %d transactions, want a top-up and a sweep", len(r.w.sent))
	}
	top := decode(t, r.w.sent[0])
	if top.from != r.s.gasAddr || top.to != a || top.value.Cmp(new(big.Int).Sub(need, left)) != 0 {
		t.Fatalf("top-up %s → %s of %s, want %s", top.from, top.to, top.value, new(big.Int).Sub(need, left))
	}
	sweep := decode(t, r.w.sent[1])
	if sweep.from != a || sweep.gas != gas || sweep.to != usdt.Contract {
		t.Fatalf("sweep %+v", sweep)
	}
	if gas != 65_000 {
		t.Fatalf("gas limit %d, want the estimate plus 30%%", gas)
	}

	// The leftover of that sweep covers the next one: no top-up.
	r.w.setToken(a, usdt, tokens(6))
	r.w.native[a] = new(big.Int).Set(need)
	r.read(42)
	r.w.sent = nil
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err != nil {
		t.Fatal(err)
	}
	if len(r.w.sent) != 1 || decode(t, r.w.sent[0]).from != a {
		t.Fatalf("sent %d transactions, want only the sweep", len(r.w.sent))
	}
}

func TestOneTokenIsSweptAndLessIsNot(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.native[a] = big.NewInt(1e18)
	under := new(big.Int).Sub(tokens(1), big.NewInt(1))
	r.w.setToken(a, usdt, under)
	r.read(42)
	r.s.sweepNetwork(r.ctx, r.n)
	if len(r.w.sent) != 0 {
		t.Fatal("swept less than one token")
	}

	r.w.setToken(a, usdt, tokens(1))
	r.w.next()
	if err := r.read(42); err != nil {
		t.Fatal(err)
	}
	r.s.sweepNetwork(r.ctx, r.n)
	if len(r.w.sent) != 1 {
		t.Fatalf("sent %d transactions for one token, want the sweep", len(r.w.sent))
	}
	if d := decode(t, r.w.sent[0]); d.from != a || d.to != usdt.Contract {
		t.Fatalf("sweep %+v", d)
	}
}

// A sweep recorded but never broadcast (a crash, or a node that refused it)
// is replaced after replaceAfter; the replacement's amount counts, the first
// one is dropped, and nothing counts twice.
func TestUnsentSweepIsReplacedAndCountedOnce(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.w.native[a] = big.NewInt(1e18)
	r.read(42)
	r.main.down, r.check.down = true, true
	r.s.sweepOne(r.ctx, r.n, 42, usdt)
	r.main.down, r.check.down = false, false
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err != errWait {
		t.Fatalf("second sweep while the first may land: %v", err)
	}
	r.clock = r.clock.Add(replaceAfter + time.Minute)
	r.w.sent = nil
	r.w.price = big.NewInt(2_000_000_000)
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err != nil {
		t.Fatal(err)
	}
	if len(r.w.sent) != 1 {
		t.Fatalf("sent %d", len(r.w.sent))
	}
	r.mine(r.w.sent[0])
	if err := r.read(42); err != nil {
		t.Fatal(err)
	}
	if got := r.received(42, "USDT"); got != tokens(10).String() {
		t.Fatalf("received %s", got)
	}
	sweeps, _ := r.s.Store.Sweeps(r.ctx, "bsc", 42)
	if len(sweeps) != 2 || sweeps[0].State != store.Dropped || sweeps[1].State != store.Mined {
		t.Fatalf("sweeps %+v", sweeps)
	}
}

// A transaction the service did not sign spends from the address: credit
// is held and, once it repeats, the operators are told.
func TestForeignSpendHoldsAndAlerts(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.w.native[a] = big.NewInt(1e18)
	r.read(42)
	r.w.mine = r.mine
	r.s.sweepOne(r.ctx, r.n, 42, usdt)
	r.read(42)
	// Someone else sends from the address.
	r.w.nonces[a]++
	r.w.setToken(a, usdt, tokens(20))
	for range 3 {
		r.w.next()
		if err := r.read(42); err == nil {
			t.Fatal("read with a foreign transaction succeeded")
		}
	}
	if got := r.received(42, "USDT"); got != tokens(10).String() {
		t.Fatalf("received %s", got)
	}
	if al := r.alerts(); len(al) != 1 || !strings.Contains(al[0], "别的密钥") {
		t.Fatalf("alerts %q", al)
	}
}

func TestSweepGoesOnlyToTheTreasury(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.w.native[a] = big.NewInt(1e18)
	r.read(42)
	r.s.sweepOne(r.ctx, r.n, 42, usdt)
	d := decode(t, r.w.sent[0])
	if common.BytesToAddress(d.data[16:36]) != chain.Treasury || d.value.Sign() != 0 {
		t.Fatalf("swept to %s", common.BytesToAddress(d.data[16:36]))
	}
}

func TestEmptyGasWalletAlertsAndWaits(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.w.native[r.s.gasAddr] = big.NewInt(1)
	r.read(42)
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err == nil {
		t.Fatal("swept with no gas")
	}
	if len(r.w.sent) != 0 {
		t.Fatal("sent with an empty gas wallet")
	}
	if al := r.alerts(); len(al) != 1 || !strings.Contains(al[0], "Gas 钱包") {
		t.Fatalf("alerts %q", al)
	}
	// Credit goes on.
	r.w.setToken(a, usdt, tokens(12))
	r.w.next()
	if err := r.read(42); err != nil || r.received(42, "USDT") != tokens(12).String() {
		t.Fatalf("credit stopped: %v", err)
	}
}

// An unchanged replacement is the same transaction: it is rebroadcast, not
// recorded twice.
func TestIdenticalReplacementIsOneSweep(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.w.native[a] = big.NewInt(1e18)
	r.read(42)
	r.main.down, r.check.down = true, true
	r.s.sweepOne(r.ctx, r.n, 42, usdt)
	r.main.down, r.check.down = false, false
	r.clock = r.clock.Add(replaceAfter + time.Minute)
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err != nil {
		t.Fatal(err)
	}
	r.mine(r.w.sent[0])
	if err := r.read(42); err != nil {
		t.Fatal(err)
	}
	sweeps, _ := r.s.Store.Sweeps(r.ctx, "bsc", 42)
	if len(sweeps) != 1 || sweeps[0].State != store.Mined || r.received(42, "USDT") != tokens(10).String() {
		t.Fatalf("sweeps %+v, received %s", sweeps, r.received(42, "USDT"))
	}
}

func TestConfirmedBlockIsTheLowerOfBoth(t *testing.T) {
	r := newRig(t)
	r.check.lag = 3
	b, err := r.s.confirmedByBoth(r.ctx, r.n)
	if err != nil || b.Number != r.w.block.Number-3 {
		t.Fatalf("block %d, err %v", b.Number, err)
	}
	r.check.lag, r.main.lag = 0, 2
	if b, _ = r.s.confirmedByBoth(r.ctx, r.n); b.Number != r.w.block.Number-2 {
		t.Fatalf("block %d", b.Number)
	}
	r.main.lag, r.check.fork = 0, true
	if _, err := r.s.confirmedByBoth(r.ctx, r.n); err == nil {
		t.Fatal("providers on different chains agreed")
	}
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	if err := r.read(42); err == nil || r.received(42, "USDT") != "none" {
		t.Fatal("credited across a fork")
	}
}

func TestTopUpOverTheCapIsRefused(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.read(42)
	r.w.estimate = 50_000_000 // a wrong estimate: 65e6 gas × 1 gwei is over the cap
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err == nil {
		t.Fatal("swept with an over-cap top-up")
	}
	if len(r.w.sent) != 0 {
		t.Fatal("sent over the cap")
	}
	if al := r.alerts(); len(al) != 1 || !strings.Contains(al[0], "超过上限") {
		t.Fatalf("alerts %q", al)
	}
}

func TestGasPriceTheSecondProviderDoesNotBackIsRefused(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.read(42)
	r.check.price = big.NewInt(100_000_000) // a tenth of Alchemy's
	if err := r.s.sweepOne(r.ctx, r.n, 42, usdt); err == nil || len(r.w.sent) != 0 {
		t.Fatalf("swept at a price only one provider reports: %v", err)
	}
}

func TestArbitrumPadsTheFeeCap(t *testing.T) {
	r := newRig(t)
	r.n.N.PricePad = 125
	p, err := r.s.feeCap(r.ctx, r.n)
	if err != nil || p.Cmp(big.NewInt(1_250_000_000)) != 0 {
		t.Fatalf("fee cap %v, err %v", p, err)
	}
}

func TestDirtyAddressStaysUntilBothProvidersReadItsBlock(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(10))
	r.s.markDirty(r.n.N.Name, 42, r.w.block.Number)
	marked := func() bool {
		r.s.mu.Lock()
		defer r.s.mu.Unlock()
		_, ok := r.s.dirty[r.n.N.Name][42]
		return ok
	}
	// The second provider confirms two blocks less: the read is below the
	// transfer's block, so the address stays marked.
	r.check.lag = 2
	r.s.readDirty(r.ctx)
	if !marked() {
		t.Fatal("cleared by a read below the block it moved in")
	}
	r.check.lag = 0
	r.s.readDirty(r.ctx)
	if marked() {
		t.Fatal("still marked after a read at its block")
	}
}

func TestBackupCopiesTheDatabaseHourlyAndKeepsTwoDays(t *testing.T) {
	r := newRig(t)
	r.issue(42)
	dir := t.TempDir()
	r.s.BackupDir = dir
	// Two days and two hours of older copies.
	for h := range backupsKept + 2 {
		old := r.clock.Add(-time.Duration(h+1) * time.Hour).UTC().Format("20060102T15")
		if err := os.WriteFile(filepath.Join(dir, "deposit-"+old+".db"), nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	r.s.backup(r.ctx)
	r.s.backup(r.ctx) // the same hour again writes nothing

	names, _ := filepath.Glob(filepath.Join(dir, "deposit-*.db"))
	if len(names) != backupsKept {
		t.Fatalf("%d copies kept, want %d", len(names), backupsKept)
	}
	newest := filepath.Join(dir, "deposit-"+r.clock.UTC().Format("20060102T15")+".db")
	if names[len(names)-1] != newest {
		t.Fatalf("newest copy is %s", names[len(names)-1])
	}
	copied, err := store.Open(newest)
	if err != nil {
		t.Fatal(err)
	}
	defer copied.Close()
	if a, err := copied.AddressOf(r.ctx, 42); err != nil || a == "" {
		t.Fatalf("the copy lacks the issued address: %q %v", a, err)
	}
}
