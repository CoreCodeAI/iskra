package tron

import (
	"context"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common"
)

func TestAddressEncoding(t *testing.T) {
	for _, c := range []struct{ hex, b58 string }{
		// Tether's USDT contract, and the all-zero black-hole address.
		{"0xa614f803B6FD780986A42c78Ec9c7f77e6DeD13C", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"},
		{"0x0000000000000000000000000000000000000000", "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb"},
	} {
		if got := Encode(common.HexToAddress(c.hex)); got != c.b58 {
			t.Errorf("Encode(%s) = %s, want %s", c.hex, got, c.b58)
		}
		a, err := Decode(c.b58)
		if err != nil || a != common.HexToAddress(c.hex) {
			t.Errorf("Decode(%s) = %s, %v", c.b58, a.Hex(), err)
		}
	}
	for _, bad := range []string{
		"TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u", // checksum
		"0xa614f803B6FD780986A42c78Ec9c7f77e6DeD13C",
		"1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2", // a Bitcoin address
		"",
	} {
		if _, err := Decode(bad); err == nil {
			t.Errorf("Decode(%q) accepted", bad)
		}
	}
}

// node answers the three calls the client makes.
func node(t *testing.T, reply func(path string, body map[string]any) string) *Client {
	t.Helper()
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		json.Unmarshal(raw, &body)
		io.WriteString(w, reply(r.URL.Path, body))
	}))
	t.Cleanup(srv.Close)
	c, err := NewClient(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	c.http = srv.Client()
	return c
}

const blockJSON = `{"blockID":"0000000005499a61b2f3c8e1e5d3a1f0c0ffee00000000000000000000000000","block_header":{"raw_data":{"number":88709729}}}`

func TestClientReadsBlocksAndBalances(t *testing.T) {
	owner := Encode(common.HexToAddress("0x836D03907f10A63715fc191D069fC2c7438B2e1A"))
	c := node(t, func(path string, body map[string]any) string {
		switch path {
		case "/walletsolidity/getnowblock", "/walletsolidity/getblockbynum":
			return blockJSON
		case "/walletsolidity/triggerconstantcontract":
			if body["contract_address"] != USDT.Contract || body["function_selector"] != "balanceOf(address)" ||
				body["parameter"] != "000000000000000000000000836d03907f10a63715fc191d069fc2c7438b2e1a" {
				return `{"result":{"result":false}}`
			}
			return `{"result":{"result":true},"constant_result":["00000000000000000000000000000000000000000000000000000000004c4b40"]}`
		}
		return `{}`
	})
	ctx := context.Background()
	b, err := c.Solidified(ctx)
	if err != nil || b.Number != 88709729 {
		t.Fatalf("Solidified = %+v, %v", b, err)
	}
	if _, err := c.BlockAt(ctx, 88709729); err != nil {
		t.Fatal(err)
	}
	if _, err := c.BlockAt(ctx, 5); err == nil {
		t.Error("a block of another height was accepted")
	}
	bal, err := c.TokenBalance(ctx, USDT, owner)
	if err != nil || bal.Cmp(big.NewInt(5_000_000)) != 0 {
		t.Fatalf("TokenBalance = %v, %v", bal, err)
	}
}

func TestClientRefusesWhatIsNotAnAnswer(t *testing.T) {
	owner := Encode(common.HexToAddress("0x836D03907f10A63715fc191D069fC2c7438B2e1A"))
	for name, reply := range map[string]string{
		"failed call":   `{"result":{"result":false},"constant_result":["00000000000000000000000000000000000000000000000000000000004c4b40"]}`,
		"no result":     `{"result":{"result":true},"constant_result":[]}`,
		"short word":    `{"result":{"result":true},"constant_result":["4c4b40"]}`,
		"two words":     `{"result":{"result":true},"constant_result":["00000000000000000000000000000000000000000000000000000000004c4b40","00"]}`,
		"not json":      `<html>`,
		"block id lies": `{"blockID":"0000000000000001b2f3c8e1e5d3a1f0c0ffee00000000000000000000000000","block_header":{"raw_data":{"number":88709729}}}`,
	} {
		c := node(t, func(string, map[string]any) string { return reply })
		ctx := context.Background()
		if strings.HasPrefix(reply, `{"blockID"`) {
			if _, err := c.Solidified(ctx); err == nil {
				t.Errorf("%s: accepted", name)
			}
			continue
		}
		if bal, err := c.TokenBalance(ctx, USDT, owner); err == nil {
			t.Errorf("%s: read %v", name, bal)
		}
	}
	if _, err := NewClient("http://api.trongrid.io"); err == nil {
		t.Error("a plain http node was accepted")
	}
}
