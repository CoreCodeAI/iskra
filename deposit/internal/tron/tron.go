// Package tron reads TRC-20 balances on TRON at its solidified (irreversible)
// block, through a node's HTTP API. It only reads: TRON deposits are credited
// and never swept, so nothing here signs or sends.
//
// A TRON address is the 20-byte account hash every EVM address is (Keccak of
// the public key), behind a 0x41 prefix, in Base58Check: the same key has a
// TRON address and an EVM address that share those 20 bytes.
package tron

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
)

// prefix is the first byte of every mainnet TRON address.
const prefix = 0x41

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"

// Encode is the TRON address of a 20-byte account hash.
func Encode(a common.Address) string {
	payload := append([]byte{prefix}, a.Bytes()...)
	sum := checksum(payload)
	return base58(append(payload, sum[:4]...))
}

// Decode is the 20-byte account hash of a TRON address. It refuses anything
// but a 0x41 address with a correct checksum.
func Decode(s string) (common.Address, error) {
	raw, err := unbase58(s)
	if err != nil {
		return common.Address{}, err
	}
	if len(raw) != 25 || raw[0] != prefix {
		return common.Address{}, fmt.Errorf("%q is not a TRON mainnet address", s)
	}
	sum := checksum(raw[:21])
	if !bytes.Equal(sum[:4], raw[21:]) {
		return common.Address{}, fmt.Errorf("%q has a wrong checksum", s)
	}
	return common.BytesToAddress(raw[1:21]), nil
}

func checksum(b []byte) [32]byte {
	first := sha256.Sum256(b)
	return sha256.Sum256(first[:])
}

func base58(b []byte) string {
	n := new(big.Int).SetBytes(b)
	base, mod := big.NewInt(58), new(big.Int)
	var out []byte
	for n.Sign() > 0 {
		n.DivMod(n, base, mod)
		out = append(out, alphabet[mod.Int64()])
	}
	for _, c := range b {
		if c != 0 {
			break
		}
		out = append(out, alphabet[0])
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return string(out)
}

func unbase58(s string) ([]byte, error) {
	n := new(big.Int)
	base := big.NewInt(58)
	for _, c := range s {
		i := strings.IndexRune(alphabet, c)
		if i < 0 {
			return nil, fmt.Errorf("%q is not Base58", s)
		}
		n.Mul(n, base).Add(n, big.NewInt(int64(i)))
	}
	out := n.Bytes()
	for _, c := range s {
		if c != rune(alphabet[0]) {
			break
		}
		out = append([]byte{0}, out...)
	}
	return out, nil
}

// Token is one accepted TRC-20 coin, identified by its contract.
type Token struct {
	Symbol   string
	Contract string // Base58
	Decimals uint8
}

// USDT is Tether's TRC-20 USDT.
var USDT = Token{Symbol: "USDT", Contract: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", Decimals: 6}

// Network names TRON in totals and in the app API.
const Network = "tron"

// Display is TRON's name shown to customers.
const Display = "TRON (TRC-20)"

// ChainID is TRON mainnet's chain id, as its JSON-RPC reports it.
const ChainID = 728126428

// Block is a solidified block.
type Block struct {
	Number uint64
	ID     string // hex, without 0x
}

// Client reads one node's HTTP API. Errors name only its host.
type Client struct {
	base string
	host string
	http *http.Client
}

// NewClient returns a client for a node's base URL, such as
// https://api.trongrid.io. Only https is accepted.
func NewClient(base string) (*Client, error) {
	u, err := url.Parse(base)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return nil, errors.New("a TRON node URL must be https://host")
	}
	return &Client{base: strings.TrimRight(base, "/"), host: u.Host, http: &http.Client{Timeout: 20 * time.Second}}, nil
}

func (c *Client) post(ctx context.Context, path string, in, out any) error {
	body, err := json.Marshal(in)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+path, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("tron %s: %s: bad request", c.host, path)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("tron %s: %s: request failed", c.host, path)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("tron %s: %s: reading the reply failed", c.host, path)
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("tron %s: %s: status %d", c.host, path, resp.StatusCode)
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("tron %s: %s: the reply is not JSON", c.host, path)
	}
	return nil
}

type blockReply struct {
	BlockID string `json:"blockID"`
	Header  struct {
		Raw struct {
			Number uint64 `json:"number"`
		} `json:"raw_data"`
	} `json:"block_header"`
}

func (c *Client) block(r blockReply, path string) (Block, error) {
	// A block id begins with its number: a reply whose two disagree is not
	// a block.
	if len(r.BlockID) != 64 || r.Header.Raw.Number == 0 || r.BlockID[:16] != fmt.Sprintf("%016x", r.Header.Raw.Number) {
		return Block{}, fmt.Errorf("tron %s: %s: not a block", c.host, path)
	}
	return Block{Number: r.Header.Raw.Number, ID: strings.ToLower(r.BlockID)}, nil
}

// Solidified is the node's newest solidified block.
func (c *Client) Solidified(ctx context.Context) (Block, error) {
	var r blockReply
	if err := c.post(ctx, "/walletsolidity/getnowblock", struct{}{}, &r); err != nil {
		return Block{}, err
	}
	return c.block(r, "getnowblock")
}

// BlockAt is the solidified block at a height.
func (c *Client) BlockAt(ctx context.Context, n uint64) (Block, error) {
	var r blockReply
	if err := c.post(ctx, "/walletsolidity/getblockbynum", map[string]uint64{"num": n}, &r); err != nil {
		return Block{}, err
	}
	b, err := c.block(r, "getblockbynum")
	if err == nil && b.Number != n {
		return Block{}, fmt.Errorf("tron %s: asked for block %d, got %d", c.host, n, b.Number)
	}
	return b, err
}

// TokenBalance is owner's balance of a token in the node's solidified state.
// A call that fails or returns anything but one word is an error, never a
// zero.
func (c *Client) TokenBalance(ctx context.Context, t Token, owner string) (*big.Int, error) {
	a, err := Decode(owner)
	if err != nil {
		return nil, err
	}
	var r struct {
		Result struct {
			Result bool `json:"result"`
		} `json:"result"`
		Constant []string `json:"constant_result"`
	}
	req := map[string]any{
		"owner_address":     owner,
		"contract_address":  t.Contract,
		"function_selector": "balanceOf(address)",
		"parameter":         hex.EncodeToString(common.LeftPadBytes(a.Bytes(), 32)),
		"visible":           true,
	}
	if err := c.post(ctx, "/walletsolidity/triggerconstantcontract", req, &r); err != nil {
		return nil, err
	}
	if !r.Result.Result || len(r.Constant) != 1 || len(r.Constant[0]) != 64 {
		return nil, fmt.Errorf("tron %s: balanceOf %s failed", c.host, t.Symbol)
	}
	word, err := hex.DecodeString(r.Constant[0])
	if err != nil {
		return nil, fmt.Errorf("tron %s: balanceOf %s returned no number", c.host, t.Symbol)
	}
	return new(big.Int).SetBytes(word), nil
}
