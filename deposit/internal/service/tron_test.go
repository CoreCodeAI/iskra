package service

import (
	"context"
	"encoding/json"
	"errors"
	"math/big"
	"strings"
	"sync"
	"testing"

	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/CoreCodeAI/iskra/deposit/internal/tron"
)

// tronNode is one fake TRON node: its solidified block and its balances.
type tronNode struct {
	mu       sync.Mutex
	height   uint64
	fork     bool // ids its blocks on another chain
	balances map[string]*big.Int
	down     bool
}

func newTronNode() *tronNode {
	return &tronNode{height: 1000, balances: map[string]*big.Int{}}
}

func (n *tronNode) id(h uint64) string {
	tail := "aa"
	if n.fork {
		tail = "bb"
	}
	return strings.Repeat("0", 16-len(big.NewInt(int64(h)).Text(16))) + big.NewInt(int64(h)).Text(16) + strings.Repeat(tail, 24)
}

func (n *tronNode) Solidified(context.Context) (tron.Block, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.down {
		return tron.Block{}, errors.New("down")
	}
	return tron.Block{Number: n.height, ID: n.id(n.height)}, nil
}

func (n *tronNode) BlockAt(_ context.Context, h uint64) (tron.Block, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	if h > n.height {
		return tron.Block{}, errors.New("not yet")
	}
	return tron.Block{Number: h, ID: n.id(h)}, nil
}

func (n *tronNode) TokenBalance(_ context.Context, t tron.Token, owner string) (*big.Int, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.down {
		return nil, errors.New("down")
	}
	if t != tron.USDT {
		return nil, errors.New("unknown token")
	}
	if b := n.balances[owner]; b != nil {
		return new(big.Int).Set(b), nil
	}
	return new(big.Int), nil
}

func (n *tronNode) set(owner string, v int64) {
	n.mu.Lock()
	n.balances[owner] = big.NewInt(v)
	n.mu.Unlock()
}

type tronRig struct {
	*rig
	main, check *tronNode
}

func newTronRig(t *testing.T) *tronRig {
	r := newRig(t)
	tr := &tronRig{rig: r, main: newTronNode(), check: newTronNode()}
	r.s.Tron = &TronNet{Main: tr.main, Check: tr.check}
	return tr
}

func (r *tronRig) issueTron(user uint32) string {
	r.t.Helper()
	r.issue(user)
	a, err := r.s.issueTron(r.ctx, user)
	if err != nil {
		r.t.Fatal(err)
	}
	return a
}

// advance solidifies one more block on both nodes.
func (r *tronRig) advance() {
	for _, n := range []*tronNode{r.main, r.check} {
		n.mu.Lock()
		n.height++
		n.mu.Unlock()
	}
}

func (r *tronRig) readTron(user uint32, addr string) error {
	return r.s.readTron(r.ctx, []store.Address{{UserID: user, Address: addr}})
}

func (r *tronRig) tronTotal(user uint32) (string, uint64) {
	r.t.Helper()
	totals, err := r.s.Store.TotalsOf(r.ctx, user)
	if err != nil {
		r.t.Fatal(err)
	}
	for _, t := range totals {
		if t.Network == tron.Network && t.Token == "USDT" {
			return t.Received.String(), t.Block
		}
	}
	return "none", 0
}

func TestTronAddressIsDerivedAndStable(t *testing.T) {
	r := newTronRig(t)
	a := r.issueTron(42)
	acc, _ := keys{}.TronAccount(42)
	if a != tron.Encode(acc) || !strings.HasPrefix(a, "T") {
		t.Fatalf("address %s", a)
	}
	if b := r.issueTron(42); b != a {
		t.Fatalf("second issue %s, first %s", b, a)
	}
	if evm, _ := r.s.Store.AddressOf(r.ctx, 42); strings.EqualFold(evm, acc.Hex()) {
		t.Fatal("the TRON address shares the EVM key")
	}
}

func TestTronCreditsTheSmallerBalanceAtTheBlockBothSolidified(t *testing.T) {
	r := newTronRig(t)
	a := r.issueTron(7)
	r.main.set(a, 5_000_000)
	r.check.set(a, 3_000_000) // lags a deposit
	r.check.height = 990
	if err := r.readTron(7, a); err != nil {
		t.Fatal(err)
	}
	if got, block := r.tronTotal(7); got != "3000000" || block != 990 {
		t.Fatalf("total %s at %d", got, block)
	}
	r.check.set(a, 5_000_000)
	r.check.height = 1000
	if err := r.readTron(7, a); err != nil {
		t.Fatal(err)
	}
	if got, block := r.tronTotal(7); got != "5000000" || block != 1000 {
		t.Fatalf("total %s at %d", got, block)
	}
	if len(r.alerts()) != 0 {
		t.Fatalf("alerts %v", r.alerts())
	}
}

func TestTronNodesOnDifferentChainsReadNothing(t *testing.T) {
	r := newTronRig(t)
	a := r.issueTron(7)
	r.main.set(a, 5_000_000)
	r.check.set(a, 5_000_000)
	r.check.fork = true
	if err := r.readTron(7, a); err == nil || !strings.Contains(err.Error(), "disagree") {
		t.Fatalf("read: %v", err)
	}
	if got, _ := r.tronTotal(7); got != "none" {
		t.Fatalf("credited %s", got)
	}
	r.check.fork = false
	r.check.down = true
	if err := r.readTron(7, a); err == nil {
		t.Fatal("read with one node down")
	}
	if got, _ := r.tronTotal(7); got != "none" {
		t.Fatalf("credited %s", got)
	}
}

func TestTronLastingDisagreementAlertsOnce(t *testing.T) {
	r := newTronRig(t)
	a := r.issueTron(7)
	r.main.set(a, 900_000_000) // lies high
	r.check.set(a, 1_000_000)
	for i := 0; i < tronDisagreeAlertAfter+5; i++ {
		r.advance()
		if err := r.readTron(7, a); err != nil {
			t.Fatal(err)
		}
	}
	if got, _ := r.tronTotal(7); got != "1000000" {
		t.Fatalf("total %s", got)
	}
	if al := r.alerts(); len(al) != 1 || !strings.Contains(al[0], "900") {
		t.Fatalf("alerts %v", al)
	}
}

func TestTronLowerBalanceAlertsAndKeepsTheHigh(t *testing.T) {
	r := newTronRig(t)
	a := r.issueTron(7)
	r.main.set(a, 5_000_000)
	r.check.set(a, 5_000_000)
	r.readTron(7, a)
	r.advance()
	r.main.set(a, 1_000_000)
	r.check.set(a, 1_000_000)
	r.readTron(7, a)
	if got, _ := r.tronTotal(7); got != "5000000" {
		t.Fatalf("total %s", got)
	}
	if al := r.alerts(); len(al) != 1 || !strings.Contains(al[0], "TRON") {
		t.Fatalf("alerts %v", al)
	}
}

func TestTronInTheAPI(t *testing.T) {
	r := newTronRig(t)
	now := r.clock.Unix()
	_, body, _ := r.call("POST", "/v1/addresses", `{"user_id":42}`, now, true)
	var out struct {
		Networks []networkJSON `json:"networks"`
	}
	json.Unmarshal([]byte(body), &out)
	if len(out.Networks) != 2 || out.Networks[0].Address != "" {
		t.Fatalf("reply %s", body)
	}
	tn := out.Networks[1]
	acc, _ := keys{}.TronAccount(42)
	if tn.Network != "tron" || tn.ChainID != tron.ChainID || tn.Address != tron.Encode(acc) ||
		len(tn.Tokens) != 1 || tn.Tokens[0].Contract != tron.USDT.Contract || tn.Tokens[0].Decimals != 6 {
		t.Fatalf("tron %+v", tn)
	}

	r.main.set(tn.Address, 12_500_000)
	r.check.set(tn.Address, 12_500_000)
	resp, body, _ := r.call("POST", "/v1/check", `{"user_id":42}`, now, true)
	if resp.StatusCode != 200 {
		t.Fatalf("check: %d %s", resp.StatusCode, body)
	}
	_, body, _ = r.call("GET", "/v1/feed?after=0&limit=10", "", now, true)
	var feed struct {
		Items []itemJSON `json:"items"`
	}
	json.Unmarshal([]byte(body), &feed)
	var got *totalJSON
	for _, it := range feed.Items {
		if it.Total != nil && it.Total.Network == "tron" {
			got = it.Total
		}
	}
	if got == nil || got.Received != "12500000" || got.Address != tn.Address || got.Contract != tron.USDT.Contract || got.Decimals != 6 {
		t.Fatalf("feed %s", body)
	}
}

func TestTronHotAddressesAreReadUntilTheyCool(t *testing.T) {
	r := newTronRig(t)
	a := r.issueTron(7)
	r.main.set(a, 2_000_000)
	r.check.set(a, 2_000_000)
	r.s.readTronHot(r.ctx)
	if got, _ := r.tronTotal(7); got != "2000000" {
		t.Fatalf("hot read: %s", got)
	}
	r.clock = r.clock.Add(tronHotFor + 1)
	r.advance()
	r.main.set(a, 3_000_000)
	r.check.set(a, 3_000_000)
	r.s.readTronHot(r.ctx)
	if got, _ := r.tronTotal(7); got != "2000000" {
		t.Fatalf("cooled address was read: %s", got)
	}
	r.s.reconcileTron(r.ctx)
	if got, _ := r.tronTotal(7); got != "3000000" {
		t.Fatalf("reconcile: %s", got)
	}
}
