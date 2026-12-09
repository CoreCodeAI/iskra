package chain

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestClientNeverPrintsTheURL(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := ln.Addr().String()
	ln.Close() // nothing listens there now
	c, err := NewClient("http://" + addr + "/v2/secret-api-key")
	if err != nil {
		t.Fatal(err)
	}
	var out string
	err = c.Call(context.Background(), &out, "eth_chainId")
	if err == nil {
		t.Fatal("a closed port answered")
	}
	if strings.Contains(err.Error(), "secret-api-key") {
		t.Fatalf("error leaks the key: %v", err)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "nope", http.StatusTooManyRequests)
	}))
	defer srv.Close()
	c, _ = NewClient(srv.URL + "/v2/secret-api-key")
	if err := c.Call(context.Background(), &out, "eth_chainId"); err == nil || strings.Contains(err.Error(), "secret-api-key") || !strings.Contains(err.Error(), "429") {
		t.Fatalf("err = %v", err)
	}
}

func TestClientReturnsNodeErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"jsonrpc":"2.0","id":1,"error":{"code":-32000,"message":"missing trie node"}}`))
	}))
	defer srv.Close()
	c, _ := NewClient(srv.URL)
	var out string
	err := c.Call(context.Background(), &out, "eth_call")
	var rpcErr *RPCError
	if !errors.As(err, &rpcErr) || rpcErr.Code != -32000 {
		t.Fatalf("err = %v", err)
	}
}

func TestClientChecksIDAndSize(t *testing.T) {
	for name, body := range map[string]string{
		"wrong id": `{"jsonrpc":"2.0","id":99,"result":"0x1"}`,
		"too big":  `{"jsonrpc":"2.0","id":1,"result":"0x` + strings.Repeat("0", maxResponse) + `"}`,
		"null":     `{"jsonrpc":"2.0","id":1,"result":null}`,
	} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte(body)) }))
		c, _ := NewClient(srv.URL)
		var out string
		if err := c.Call(context.Background(), &out, "eth_chainId"); err == nil {
			t.Errorf("%s: accepted", name)
		}
		srv.Close()
	}
}

func TestClientDoesNotFollowRedirects(t *testing.T) {
	hit := false
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { hit = true }))
	defer other.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL+r.URL.Path, http.StatusTemporaryRedirect)
	}))
	defer srv.Close()
	c, _ := NewClient(srv.URL + "/v2/secret-api-key")
	var out string
	if err := c.Call(context.Background(), &out, "eth_chainId"); err == nil || hit {
		t.Fatalf("redirect followed: err=%v hit=%v", err, hit)
	}
}

func TestNewClientRejectsNonHTTP(t *testing.T) {
	for _, u := range []string{"", "ws://node", "node:8545", "https://"} {
		if _, err := NewClient(u); err == nil {
			t.Errorf("%q accepted", u)
		}
	}
}
