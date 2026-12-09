package chain

import (
	"context"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
)

var testHash = common.HexToHash("0xabc0000000000000000000000000000000000000000000000000000000000001")

// fakeNode answers the three methods the reader uses. balances maps
// token contract + holder to an amount; revert lists contracts whose
// balanceOf fails; ret overrides a contract's return data. reply, when set,
// replaces the whole eth_call result. Handler failures use t.Error, never
// t.Fatal, as they run off the test goroutine.
type fakeNode struct {
	t        *testing.T
	chainID  uint64
	balances map[[2]common.Address]*big.Int
	revert   map[common.Address]bool
	ret      map[common.Address][]byte
	drop     bool // return one result fewer than calls
	reply    any
	calls    int
	tags     []string // eth_getBlockByNumber arguments, in order
}

func (f *fakeNode) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID     json.RawMessage   `json:"id"`
		Method string            `json:"method"`
		Params []json.RawMessage `json:"params"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		f.t.Error(err)
		return
	}
	var result any
	switch req.Method {
	case "eth_chainId":
		result = hexutil.Uint64(f.chainID)
	case "eth_getBlockByNumber":
		var tag string
		json.Unmarshal(req.Params[0], &tag)
		f.tags = append(f.tags, tag)
		switch tag {
		case "safe", "latest":
			result = map[string]any{"number": "0x2a", "hash": testHash}
		default:
			n, err := hexutil.DecodeUint64(tag)
			if err != nil {
				f.t.Errorf("block tag %q", tag)
				return
			}
			result = map[string]any{"number": tag, "hash": common.BigToHash(new(big.Int).SetUint64(n))}
		}
	case "eth_call":
		f.calls++
		var at struct {
			BlockHash        common.Hash `json:"blockHash"`
			RequireCanonical bool        `json:"requireCanonical"`
		}
		json.Unmarshal(req.Params[1], &at)
		if at.BlockHash != testHash || !at.RequireCanonical {
			f.t.Errorf("eth_call at %+v, want the confirmed block's hash, canonical", at)
		}
		var msg struct {
			To   common.Address `json:"to"`
			Data hexutil.Bytes  `json:"data"`
		}
		json.Unmarshal(req.Params[0], &msg)
		if msg.To != Multicall3 {
			f.t.Errorf("eth_call to %s", msg.To)
		}
		m := aggregate3.Methods["aggregate3"]
		args, err := m.Inputs.Unpack(msg.Data[4:])
		if err != nil {
			f.t.Error(err)
			return
		}
		in := *abiConvert[[]call3](args[0])
		out := make([]result3, len(in))
		for i, c := range in {
			if string(c.CallData[:4]) != string(balanceOfSelector) || !c.AllowFailure {
				f.t.Errorf("call %d is not an allow-failure balanceOf", i)
			}
			holder := common.BytesToAddress(c.CallData[4:])
			switch {
			case f.revert[c.Target]:
				out[i] = result3{Success: false}
			case f.ret[c.Target] != nil:
				out[i] = result3{Success: true, ReturnData: f.ret[c.Target]}
			default:
				amt := f.balances[[2]common.Address{c.Target, holder}]
				if amt == nil {
					amt = new(big.Int)
				}
				out[i] = result3{Success: true, ReturnData: common.LeftPadBytes(amt.Bytes(), 32)}
			}
		}
		if f.drop {
			out = out[:len(out)-1]
		}
		packed, err := m.Outputs.Pack(out)
		if err != nil {
			f.t.Error(err)
			return
		}
		result = hexutil.Bytes(packed)
		if f.reply != nil {
			result = f.reply
		}
	default:
		f.t.Errorf("unexpected method %s", req.Method)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": req.ID, "result": result})
}

func testNetwork() Network {
	return Network{Name: "test", ChainID: 7, Confirmed: "safe", Tokens: []Token{
		{"AAA", common.HexToAddress("0xa1"), 6, true},
		{"BBB", common.HexToAddress("0xb2"), 18, false},
	}}
}

func dial(t *testing.T, f *fakeNode) *Client {
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	c, err := NewClient(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestNewReaderChecksChain(t *testing.T) {
	c := dial(t, &fakeNode{t: t, chainID: 8})
	if _, err := NewReader(context.Background(), c, testNetwork()); err == nil || !strings.Contains(err.Error(), "chain 8") {
		t.Fatalf("err = %v", err)
	}
}

func TestBalancesAcrossBatches(t *testing.T) {
	n := testNetwork()
	h1, h2 := common.HexToAddress("0x1001"), common.HexToAddress("0x1002")
	big18, _ := new(big.Int).SetString("123456789000000000000000000000", 10) // past 2^64
	f := &fakeNode{t: t, chainID: 7, balances: map[[2]common.Address]*big.Int{
		{n.Tokens[0].Contract, h1}: big.NewInt(5_000_000),
		{n.Tokens[1].Contract, h2}: big18,
	}}
	ctx := context.Background()
	r, err := NewReader(ctx, dial(t, f), n)
	if err != nil {
		t.Fatal(err)
	}
	r.batch = 3
	b, err := r.ConfirmedBlock(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if b.Number != 42 || b.Hash != testHash {
		t.Fatalf("block %+v", b)
	}
	got, err := r.Balances(ctx, b, []common.Address{h1, h2})
	if err != nil {
		t.Fatal(err)
	}
	if f.calls != 2 {
		t.Errorf("%d eth_calls for 4 balances in batches of 3, want 2", f.calls)
	}
	want := []string{"5000000", "0", "0", big18.String()}
	if len(got) != len(want) {
		t.Fatalf("%d balances, want %d", len(got), len(want))
	}
	for i, g := range got {
		if g.Amount.String() != want[i] {
			t.Errorf("balance %d (%s %s) = %s, want %s", i, g.Address, g.Token.Symbol, g.Amount, want[i])
		}
	}
	if got[3].Address != h2 || got[3].Token.Symbol != "BBB" {
		t.Errorf("order: last is %s %s", got[3].Address, got[3].Token.Symbol)
	}
}

func TestConfirmedBlockStepsBack(t *testing.T) {
	n := testNetwork()
	n.Confirmed, n.Behind = "latest", 20
	f := &fakeNode{t: t, chainID: 7}
	ctx := context.Background()
	r, err := NewReader(ctx, dial(t, f), n)
	if err != nil {
		t.Fatal(err)
	}
	b, err := r.ConfirmedBlock(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if b.Number != 22 || b.Hash != common.BigToHash(big.NewInt(22)) {
		t.Fatalf("block %+v, want 22 with its own hash", b)
	}
	if len(f.tags) != 2 || f.tags[0] != "latest" || f.tags[1] != "0x16" {
		t.Errorf("asked for %v, want latest then 0x16", f.tags)
	}
	n.Behind = 43
	r, err = NewReader(ctx, dial(t, f), n)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.ConfirmedBlock(ctx); err == nil {
		t.Error("a step past block 0 returned a block")
	}
}

func TestBalancesRefusesAFailedCall(t *testing.T) {
	n := testNetwork()
	for name, f := range map[string]*fakeNode{
		"revert":      {t: t, chainID: 7, revert: map[common.Address]bool{n.Tokens[1].Contract: true}},
		"short":       {t: t, chainID: 7, ret: map[common.Address][]byte{n.Tokens[0].Contract: {1}}},
		"long":        {t: t, chainID: 7, ret: map[common.Address][]byte{n.Tokens[0].Contract: make([]byte, 33)}},
		"empty":       {t: t, chainID: 7, ret: map[common.Address][]byte{n.Tokens[0].Contract: {}}},
		"one missing": {t: t, chainID: 7, drop: true},
		"no contract": {t: t, chainID: 7, reply: "0x"},
		"null":        {t: t, chainID: 7, reply: json.RawMessage("null")},
		"garbage":     {t: t, chainID: 7, reply: "0x1234"},
	} {
		ctx := context.Background()
		r, err := NewReader(ctx, dial(t, f), n)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := r.Balances(ctx, Block{Number: 42, Hash: testHash}, []common.Address{common.HexToAddress("0x1")}); err == nil {
			t.Errorf("%s: a failed balanceOf read as a balance", name)
		}
	}
}

func TestNetworks(t *testing.T) {
	for _, name := range Names() {
		n, _ := Lookup(name)
		// "latest" alone would read a block a node behind its peer cannot
		// serve yet.
		if n.Confirmed != "finalized" && n.Confirmed != "safe" && (n.Confirmed != "latest" || n.Behind == 0) {
			t.Errorf("%s reads at %q, %d behind", name, n.Confirmed, n.Behind)
		}
		seen := map[common.Address]bool{}
		for _, tok := range n.Tokens {
			if tok.Contract == (common.Address{}) || seen[tok.Contract] {
				t.Errorf("%s: %s contract missing or repeated", name, tok.Symbol)
			}
			seen[tok.Contract] = true
		}
	}
	if _, err := Lookup("base"); err == nil {
		t.Error("an unlisted network was found")
	}
}

func abiConvert[T any](v any) *T {
	return abi.ConvertType(v, new(T)).(*T)
}
