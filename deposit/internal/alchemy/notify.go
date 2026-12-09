// Package alchemy manages Alchemy Address Activity webhooks and checks the
// signature on their deliveries.
package alchemy

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// API is Alchemy's webhook management host. Tests point it at a stub.
var API = "https://dashboard.alchemy.com"

// Notify calls Alchemy's webhook API with the team's auth token.
type Notify struct {
	token string
	http  *http.Client
}

// New returns a client for an auth token.
func New(token string) *Notify {
	return &Notify{token: token, http: &http.Client{
		Timeout:       30 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

// Hook is one webhook.
type Hook struct {
	ID         string `json:"id"`
	Network    string `json:"network"`
	Type       string `json:"webhook_type"`
	URL        string `json:"webhook_url"`
	SigningKey string `json:"signing_key"`
	Active     bool   `json:"is_active"`
}

func (n *Notify) do(ctx context.Context, method, path string, in, out any) error {
	var body io.Reader
	if in != nil {
		b, err := json.Marshal(in)
		if err != nil {
			return err
		}
		body = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, API+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("X-Alchemy-Token", n.token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := n.http.Do(req)
	if err != nil {
		return fmt.Errorf("alchemy %s %s: %w", method, path, err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("alchemy %s %s: HTTP %d: %.200s", method, path, resp.StatusCode, raw)
	}
	if out == nil {
		return nil
	}
	return json.Unmarshal(raw, out)
}

// List returns the team's webhooks.
func (n *Notify) List(ctx context.Context) ([]Hook, error) {
	var out struct {
		Data []Hook `json:"data"`
	}
	err := n.do(ctx, http.MethodGet, "/api/team-webhooks", nil, &out)
	return out.Data, err
}

// Create makes an Address Activity webhook.
func (n *Notify) Create(ctx context.Context, network, url string, addresses []string) (Hook, error) {
	var out struct {
		Data Hook `json:"data"`
	}
	err := n.do(ctx, http.MethodPost, "/api/create-webhook", map[string]any{
		"network": network, "webhook_type": "ADDRESS_ACTIVITY", "webhook_url": url, "addresses": addresses,
	}, &out)
	if err == nil && (out.Data.ID == "" || out.Data.SigningKey == "") {
		err = errors.New("alchemy create-webhook returned no id or signing key")
	}
	return out.Data, err
}

// AddAddresses adds addresses to a webhook.
func (n *Notify) AddAddresses(ctx context.Context, id string, addresses []string) error {
	return n.do(ctx, http.MethodPatch, "/api/update-webhook-addresses", map[string]any{
		"webhook_id": id, "addresses_to_add": addresses, "addresses_to_remove": []string{},
	}, nil)
}

// Verify checks a delivery's X-Alchemy-Signature: the hex HMAC-SHA256 of
// the raw body under the webhook's signing key.
func Verify(signingKey string, body []byte, signature string) bool {
	m := hmac.New(sha256.New, []byte(signingKey))
	m.Write(body)
	want := m.Sum(nil)
	got, err := hex.DecodeString(strings.TrimSpace(signature))
	return err == nil && hmac.Equal(got, want)
}

// Event is the part of an Address Activity delivery the service uses: which
// addresses moved and in which block, and for token transfers the contract,
// amount and log, which are only shown to the customer. Amounts are never
// credited.
type Event struct {
	WebhookID string `json:"webhookId"`
	Type      string `json:"type"`
	Event     struct {
		Network  string `json:"network"`
		Activity []struct {
			From     string `json:"fromAddress"`
			To       string `json:"toAddress"`
			BlockNum string `json:"blockNum"`
			Hash     string `json:"hash"`
			Asset    string `json:"asset"`
			Category string `json:"category"`
			Contract struct {
				RawValue string `json:"rawValue"`
				Address  string `json:"address"`
			} `json:"rawContract"`
			Log *Log `json:"log"`
		} `json:"activity"`
	} `json:"event"`
}

// Log is the event log behind a token transfer.
type Log struct {
	LogIndex string `json:"logIndex"`
	// Removed: a reorganization dropped the log's block.
	Removed bool `json:"removed"`
}
