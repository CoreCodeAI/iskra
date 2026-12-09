package chain

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sync/atomic"
	"time"
)

// maxResponse bounds a reply; a 300-balance batch is about 50 KB.
const maxResponse = 4 << 20

// Client is a minimal JSON-RPC 2.0 client over HTTP. Its endpoint URL can
// carry an API key in its path, so no error it returns contains the URL.
type Client struct {
	endpoint string
	redacted string
	http     *http.Client
	id       atomic.Uint64
}

// ErrEmptyResult is a null or missing result: an unknown transaction or
// receipt, or a node that does not have the block.
var ErrEmptyResult = errors.New("empty result")

// RPCError is an error object a node returned.
type RPCError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func (e *RPCError) Error() string { return fmt.Sprintf("rpc error %d: %.200s", e.Code, e.Message) }

// NewClient returns a client for endpoint, an http or https URL.
func NewClient(endpoint string) (*Client, error) {
	u, err := url.Parse(endpoint)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return nil, errors.New("rpc endpoint is not an http(s) URL")
	}
	return &Client{
		endpoint: endpoint,
		redacted: u.Scheme + "://" + u.Host,
		http: &http.Client{
			Timeout: 30 * time.Second,
			// A redirect would resend the request, key and all, elsewhere.
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}, nil
}

// Call invokes method with params and decodes its result into result.
func (c *Client) Call(ctx context.Context, result any, method string, params ...any) error {
	if params == nil {
		params = []any{}
	}
	id := c.id.Add(1)
	body, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": id, "method": method, "params": params})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("%s: building the request failed", method)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) {
			ue.URL = c.redacted
		}
		return fmt.Errorf("%s: %w", method, err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponse+1))
	if err != nil {
		return fmt.Errorf("%s: reading the response: %w", method, err)
	}
	if len(raw) > maxResponse {
		return fmt.Errorf("%s: response is over %d bytes", method, maxResponse)
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: %s answered HTTP %d", method, c.redacted, resp.StatusCode)
	}
	var out struct {
		ID     uint64          `json:"id"`
		Result json.RawMessage `json:"result"`
		Error  *RPCError       `json:"error"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return fmt.Errorf("%s: decoding the response: %w", method, err)
	}
	if out.ID != id {
		return fmt.Errorf("%s: response id %d, want %d", method, out.ID, id)
	}
	if out.Error != nil {
		return fmt.Errorf("%s: %w", method, out.Error)
	}
	if len(out.Result) == 0 || string(out.Result) == "null" {
		return fmt.Errorf("%s: %w", method, ErrEmptyResult)
	}
	return json.Unmarshal(out.Result, result)
}
