package chain

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"fmt"
	"math/big"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/rlp"
)

// Network returns the network the reader serves.
func (r *Reader) Network() Network { return r.network }

func atHash(b Block) map[string]any {
	return map[string]any{"blockHash": b.Hash, "requireCanonical": true}
}

// NonceAt is how many transactions a has sent as of block b.
func (r *Reader) NonceAt(ctx context.Context, b Block, a common.Address) (uint64, error) {
	var n hexutil.Uint64
	if err := r.client.Call(ctx, &n, "eth_getTransactionCount", a, atHash(b)); err != nil {
		return 0, fmt.Errorf("nonce of %s at %d: %w", a, b.Number, err)
	}
	return uint64(n), nil
}

// Nonce is a's transaction count at a tag: "latest" counts mined
// transactions, "pending" also the ones the node holds.
func (r *Reader) Nonce(ctx context.Context, a common.Address, tag string) (uint64, error) {
	var n hexutil.Uint64
	if err := r.client.Call(ctx, &n, "eth_getTransactionCount", a, tag); err != nil {
		return 0, fmt.Errorf("nonce of %s: %w", a, err)
	}
	return uint64(n), nil
}

// NativeBalance is a's balance of the chain's own coin at the latest block.
func (r *Reader) NativeBalance(ctx context.Context, a common.Address) (*big.Int, error) {
	var v hexutil.Big
	if err := r.client.Call(ctx, &v, "eth_getBalance", a, "latest"); err != nil {
		return nil, fmt.Errorf("balance of %s: %w", a, err)
	}
	return v.ToInt(), nil
}

// TokenBalance is a's balance of token t at the latest block. It decides
// how much to sweep, never how much to credit.
func (r *Reader) TokenBalance(ctx context.Context, t Token, a common.Address) (*big.Int, error) {
	data := append(append([]byte{}, balanceOfSelector...), common.LeftPadBytes(a.Bytes(), 32)...)
	var raw hexutil.Bytes
	msg := map[string]any{"to": t.Contract, "data": hexutil.Bytes(data)}
	if err := r.client.Call(ctx, &raw, "eth_call", msg, "latest"); err != nil {
		return nil, fmt.Errorf("balanceOf %s on %s: %w", a, t.Symbol, err)
	}
	if len(raw) != 32 {
		return nil, fmt.Errorf("balanceOf %s on %s returned %d bytes", a, t.Symbol, len(raw))
	}
	return new(big.Int).SetBytes(raw), nil
}

// GasPrice is the node's current gas price, in wei.
func (r *Reader) GasPrice(ctx context.Context) (*big.Int, error) {
	var v hexutil.Big
	if err := r.client.Call(ctx, &v, "eth_gasPrice"); err != nil {
		return nil, err
	}
	if v.ToInt().Sign() <= 0 {
		return nil, errors.New("eth_gasPrice returned zero")
	}
	return v.ToInt(), nil
}

// EstimateGas estimates a call's gas. On Arbitrum the estimate includes the
// L1 data cost.
func (r *Reader) EstimateGas(ctx context.Context, from, to common.Address, value *big.Int, data []byte) (uint64, error) {
	msg := map[string]any{"from": from, "to": to}
	if value != nil && value.Sign() > 0 {
		msg["value"] = (*hexutil.Big)(value)
	}
	if len(data) > 0 {
		msg["data"] = hexutil.Bytes(data)
	}
	var g hexutil.Uint64
	if err := r.client.Call(ctx, &g, "eth_estimateGas", msg); err != nil {
		return 0, err
	}
	if g == 0 {
		return 0, errors.New("eth_estimateGas returned zero")
	}
	return uint64(g), nil
}

// SendRaw broadcasts a signed transaction.
func (r *Reader) SendRaw(ctx context.Context, raw []byte) error {
	var h common.Hash
	return r.client.Call(ctx, &h, "eth_sendRawTransaction", hexutil.Bytes(raw))
}

// Receipt is the part of a transaction receipt the service uses.
type Receipt struct {
	Status      uint64
	BlockNumber uint64
	BlockHash   common.Hash
}

// Receipt returns a mined transaction's receipt, or nil if the node knows
// of no receipt for it.
func (r *Reader) Receipt(ctx context.Context, h common.Hash) (*Receipt, error) {
	var out struct {
		Status      *hexutil.Uint64 `json:"status"`
		BlockNumber *hexutil.Uint64 `json:"blockNumber"`
		BlockHash   *common.Hash    `json:"blockHash"`
	}
	err := r.client.Call(ctx, &out, "eth_getTransactionReceipt", h)
	if errors.Is(err, ErrEmptyResult) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if out.Status == nil || out.BlockNumber == nil || out.BlockHash == nil {
		return nil, fmt.Errorf("receipt of %s lacks status or block", h)
	}
	return &Receipt{Status: uint64(*out.Status), BlockNumber: uint64(*out.BlockNumber), BlockHash: *out.BlockHash}, nil
}

// TxKnown reports whether the node knows a transaction, mined or pending.
func (r *Reader) TxKnown(ctx context.Context, h common.Hash) (bool, error) {
	var out map[string]any
	err := r.client.Call(ctx, &out, "eth_getTransactionByHash", h)
	if errors.Is(err, ErrEmptyResult) {
		return false, nil
	}
	return err == nil, err
}

// TransferData is the calldata of ERC-20 transfer(to, amount).
func TransferData(to common.Address, amount *big.Int) []byte {
	data := make([]byte, 0, 68)
	data = append(data, 0xa9, 0x05, 0x9c, 0xbb)
	data = append(data, common.LeftPadBytes(to.Bytes(), 32)...)
	return append(data, common.LeftPadBytes(amount.Bytes(), 32)...)
}

// LegacyTx is an EIP-155 transaction. Both chains accept it, and its one
// gas price is the fee cap the gas rule sizes the top-up by.
type LegacyTx struct {
	Nonce    uint64
	GasPrice *big.Int
	Gas      uint64
	To       common.Address
	Value    *big.Int
	Data     []byte
}

// Sign signs tx for chainID and returns the raw transaction and its hash.
func (tx LegacyTx) Sign(chainID uint64, key *ecdsa.PrivateKey) ([]byte, common.Hash, error) {
	value := tx.Value
	if value == nil {
		value = new(big.Int)
	}
	id := new(big.Int).SetUint64(chainID)
	unsigned, err := rlp.EncodeToBytes([]any{tx.Nonce, tx.GasPrice, tx.Gas, tx.To, value, tx.Data, id, uint(0), uint(0)})
	if err != nil {
		return nil, common.Hash{}, err
	}
	sig, err := crypto.Sign(crypto.Keccak256(unsigned), key)
	if err != nil {
		return nil, common.Hash{}, err
	}
	v := new(big.Int).Add(new(big.Int).Mul(id, big.NewInt(2)), big.NewInt(35+int64(sig[64])))
	r, s := new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:64])
	raw, err := rlp.EncodeToBytes([]any{tx.Nonce, tx.GasPrice, tx.Gas, tx.To, value, tx.Data, v, r, s})
	if err != nil {
		return nil, common.Hash{}, err
	}
	return raw, crypto.Keccak256Hash(raw), nil
}
