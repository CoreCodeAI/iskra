package chain

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
)

const multicall3ABI = `[{"type":"function","name":"aggregate3","stateMutability":"payable",
 "inputs":[{"name":"calls","type":"tuple[]","components":[
   {"name":"target","type":"address"},{"name":"allowFailure","type":"bool"},{"name":"callData","type":"bytes"}]}],
 "outputs":[{"name":"returnData","type":"tuple[]","components":[
   {"name":"success","type":"bool"},{"name":"returnData","type":"bytes"}]}]}]`

var aggregate3 = func() abi.ABI {
	a, err := abi.JSON(strings.NewReader(multicall3ABI))
	if err != nil {
		panic(err)
	}
	return a
}()

type call3 struct {
	Target       common.Address
	AllowFailure bool
	CallData     []byte
}

type result3 struct {
	Success    bool
	ReturnData []byte
}

// balanceOf(address)
var balanceOfSelector = []byte{0x70, 0xa0, 0x82, 0x31}

// DefaultBatch is how many balanceOf calls one eth_call carries.
const DefaultBatch = 300

// Block is a confirmed block. Balances are read by its hash, so a reorg
// between finding the block and reading it fails the read instead of
// reading another chain.
type Block struct {
	Number uint64
	Hash   common.Hash
}

// Balance is one token balance of one address, in the token's base units.
type Balance struct {
	Address common.Address
	Token   Token
	Amount  *big.Int
}

// Reader reads one network over JSON-RPC.
type Reader struct {
	client  *Client
	network Network
	batch   int
}

// NewReader checks that the endpoint serves the network's chain.
func NewReader(ctx context.Context, client *Client, network Network) (*Reader, error) {
	var id hexutil.Uint64
	if err := client.Call(ctx, &id, "eth_chainId"); err != nil {
		return nil, fmt.Errorf("eth_chainId: %w", err)
	}
	if uint64(id) != network.ChainID {
		return nil, fmt.Errorf("endpoint serves chain %d, not %s (%d)", uint64(id), network.Name, network.ChainID)
	}
	return &Reader{client: client, network: network, batch: DefaultBatch}, nil
}

// BlockAt returns the canonical block at a height.
func (r *Reader) BlockAt(ctx context.Context, number uint64) (Block, error) {
	return r.block(ctx, hexutil.EncodeUint64(number))
}

// ConfirmedBlock returns the newest block at the network's confirmed tag,
// stepped back by its Behind.
func (r *Reader) ConfirmedBlock(ctx context.Context) (Block, error) {
	b, err := r.block(ctx, r.network.Confirmed)
	if err != nil || r.network.Behind == 0 {
		return b, err
	}
	if b.Number < r.network.Behind {
		return Block{}, fmt.Errorf("%s block %d is below %d", r.network.Confirmed, b.Number, r.network.Behind)
	}
	return r.BlockAt(ctx, b.Number-r.network.Behind)
}

func (r *Reader) block(ctx context.Context, tag string) (Block, error) {
	var head struct {
		Number *hexutil.Big `json:"number"`
		Hash   *common.Hash `json:"hash"`
	}
	if err := r.client.Call(ctx, &head, "eth_getBlockByNumber", tag, false); err != nil {
		return Block{}, fmt.Errorf("eth_getBlockByNumber %s: %w", tag, err)
	}
	if head.Number == nil || head.Hash == nil || !head.Number.ToInt().IsUint64() {
		return Block{}, fmt.Errorf("no %s block", tag)
	}
	return Block{Number: head.Number.ToInt().Uint64(), Hash: *head.Hash}, nil
}

// Balances reads every listed token of every address at block b. It trusts
// the node it reads: a node that lies about balances is believed. One token
// that fails fails the whole read, so a paused token stops every read on its
// network until it is removed from the list.
func (r *Reader) Balances(ctx context.Context, b Block, addrs []common.Address) ([]Balance, error) {
	out := make([]Balance, 0, len(addrs)*len(r.network.Tokens))
	for _, a := range addrs {
		for _, t := range r.network.Tokens {
			out = append(out, Balance{Address: a, Token: t})
		}
	}
	for start := 0; start < len(out); start += r.batch {
		end := min(start+r.batch, len(out))
		if err := r.read(ctx, b, out[start:end]); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (r *Reader) read(ctx context.Context, b Block, part []Balance) error {
	calls := make([]call3, len(part))
	for i, p := range part {
		data := make([]byte, 0, 36)
		data = append(data, balanceOfSelector...)
		data = append(data, common.LeftPadBytes(p.Address.Bytes(), 32)...)
		calls[i] = call3{Target: p.Token.Contract, AllowFailure: true, CallData: data}
	}
	input, err := aggregate3.Pack("aggregate3", calls)
	if err != nil {
		return err
	}
	msg := map[string]any{"to": Multicall3, "data": hexutil.Bytes(input)}
	at := map[string]any{"blockHash": b.Hash, "requireCanonical": true}
	var raw hexutil.Bytes
	if err := r.client.Call(ctx, &raw, "eth_call", msg, at); err != nil {
		return fmt.Errorf("eth_call aggregate3 at %d: %w", b.Number, err)
	}
	values, err := aggregate3.Unpack("aggregate3", raw)
	if err != nil {
		return fmt.Errorf("decode aggregate3: %w", err)
	}
	if len(values) != 1 {
		return errors.New("aggregate3 returned no results")
	}
	results := *abi.ConvertType(values[0], new([]result3)).(*[]result3)
	if len(results) != len(part) {
		return fmt.Errorf("aggregate3 returned %d results for %d calls", len(results), len(part))
	}
	for i, res := range results {
		// A token that reverts or returns anything but one word is an error,
		// never a zero balance.
		if !res.Success || len(res.ReturnData) != 32 {
			return fmt.Errorf("balanceOf %s on %s failed at block %d", part[i].Address, part[i].Token.Symbol, b.Number)
		}
		part[i].Amount = new(big.Int).SetBytes(res.ReturnData)
	}
	return nil
}
