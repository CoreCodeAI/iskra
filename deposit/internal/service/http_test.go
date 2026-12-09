package service

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func (r *rig) call(method, uri, body string, ts int64, sign bool) (*http.Response, string, string) {
	r.t.Helper()
	srv := httptest.NewServer(r.s.APIHandler())
	defer srv.Close()
	req, _ := http.NewRequest(method, srv.URL+uri, strings.NewReader(body))
	stamp := strconv.FormatInt(ts, 10)
	sig := Sign(r.s.HMACKey, method, uri, stamp, body)
	req.Header.Set("X-Deposit-Timestamp", stamp)
	if sign {
		req.Header.Set("X-Deposit-Signature", sig)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		r.t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp, string(b), sig
}

func TestAPIIssuesTheSameAddressAndSignsTheReply(t *testing.T) {
	r := newRig(t)
	now := r.clock.Unix()
	resp, body, sig := r.call("POST", "/v1/addresses", `{"user_id":42}`, now, true)
	if resp.StatusCode != 200 {
		t.Fatalf("status %d: %s", resp.StatusCode, body)
	}
	if got := resp.Header.Get("X-Deposit-Signature"); got != Sign(r.s.HMACKey, "response", sig, body) {
		t.Fatal("the reply is not signed over the request's signature and its body")
	}
	var out struct {
		Address  string `json:"address"`
		Networks []struct {
			Network string `json:"network"`
			Tokens  []struct{ Symbol string }
		} `json:"networks"`
	}
	json.Unmarshal([]byte(body), &out)
	want, _ := keys{}.Address(42)
	if out.Address != want.Hex() || len(out.Networks) != 1 || len(out.Networks[0].Tokens) != 2 {
		t.Fatalf("reply %s", body)
	}
	_, body2, _ := r.call("POST", "/v1/addresses", `{"user_id":42}`, now, true)
	if body2 != body {
		t.Fatalf("second reply differs: %s", body2)
	}
}

func TestAPIRefusesUnsignedStaleAndBadUsers(t *testing.T) {
	r := newRig(t)
	now := r.clock.Unix()
	if resp, _, _ := r.call("POST", "/v1/addresses", `{"user_id":42}`, now, false); resp.StatusCode != 401 {
		t.Fatalf("unsigned: %d", resp.StatusCode)
	}
	if resp, _, _ := r.call("POST", "/v1/addresses", `{"user_id":42}`, now-301, true); resp.StatusCode != 401 {
		t.Fatalf("stale: %d", resp.StatusCode)
	}
	for _, body := range []string{`{"user_id":0}`, `{"user_id":2147483648}`, `{"user_id":-1}`, `nope`} {
		if resp, _, _ := r.call("POST", "/v1/addresses", body, now, true); resp.StatusCode != 400 {
			t.Fatalf("%s: %d", body, resp.StatusCode)
		}
	}
	// A signature for another body does not carry over.
	srv := httptest.NewServer(r.s.APIHandler())
	defer srv.Close()
	req, _ := http.NewRequest("POST", srv.URL+"/v1/addresses", strings.NewReader(`{"user_id":43}`))
	stamp := strconv.FormatInt(now, 10)
	req.Header.Set("X-Deposit-Timestamp", stamp)
	req.Header.Set("X-Deposit-Signature", Sign(r.s.HMACKey, "POST", "/v1/addresses", stamp, `{"user_id":42}`))
	resp, _ := http.DefaultClient.Do(req)
	if resp.StatusCode != 401 {
		t.Fatalf("moved signature: %d", resp.StatusCode)
	}
}

func TestFeedAndCheck(t *testing.T) {
	r := newRig(t)
	now := r.clock.Unix()
	if resp, _, _ := r.call("POST", "/v1/check", `{"user_id":42}`, now, true); resp.StatusCode != 404 {
		t.Fatalf("check before issue: %d", resp.StatusCode)
	}
	a := r.issue(42)
	r.w.setToken(a, usdt, tokens(7))
	resp, body, _ := r.call("POST", "/v1/check", `{"user_id":42}`, now, true)
	if resp.StatusCode != 200 || !strings.Contains(body, `"received":"7000000000000000000"`) {
		t.Fatalf("check: %d %s", resp.StatusCode, body)
	}
	if resp, _, _ := r.call("POST", "/v1/check", `{"user_id":42}`, now, true); resp.StatusCode != 429 {
		t.Fatalf("second check: %d", resp.StatusCode)
	}
	r.s.alert(r.ctx, Warning, "x", "hello")
	_, body, _ = r.call("GET", "/v1/feed?after=0&limit=10", "", now, true)
	var feed struct {
		Items []itemJSON `json:"items"`
		Next  int64      `json:"next"`
	}
	json.Unmarshal([]byte(body), &feed)
	if len(feed.Items) != 2 || feed.Items[0].Kind != "total" || feed.Items[1].Kind != "alert" || feed.Next != feed.Items[1].Seq {
		t.Fatalf("feed %s", body)
	}
	if feed.Items[0].Total.Contract != usdt.Contract.Hex() || feed.Items[0].Total.Decimals != 18 || feed.Items[0].Total.Address != a.Hex() {
		t.Fatalf("total %+v", feed.Items[0].Total)
	}
	_, body, _ = r.call("GET", "/v1/feed?after="+strconv.FormatInt(feed.Next, 10), "", now, true)
	if !strings.Contains(body, `"items":[]`) || !strings.Contains(body, `"next":`+strconv.FormatInt(feed.Next, 10)) {
		t.Fatalf("empty feed %s", body)
	}
}

func TestWebhookMarksOnlySignedActivityOfOurAddresses(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.s.Store.SetWebhook(r.ctx, "bsc", "wh_1", "key")
	srv := httptest.NewServer(r.s.WebhookHandler())
	defer srv.Close()
	r.s.dirty = map[string]map[uint32]uint64{}
	body := `{"webhookId":"wh_1","type":"ADDRESS_ACTIVITY","event":{"network":"BNB_MAINNET","activity":[` +
		`{"fromAddress":"0x0000000000000000000000000000000000000001","toAddress":"` + strings.ToLower(a.Hex()) + `","blockNum":"0x1f4","hash":"0xab","asset":"USDT","category":"token"},` +
		`{"fromAddress":"0x0000000000000000000000000000000000000001","toAddress":"0x0000000000000000000000000000000000000002","blockNum":"0x1f4"}]}}`
	post := func(sig string) int {
		req, _ := http.NewRequest("POST", srv.URL+"/alchemy/bsc", strings.NewReader(body))
		req.Header.Set("X-Alchemy-Signature", sig)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if code := post("00"); code != 401 || len(r.s.dirty["bsc"]) != 0 {
		t.Fatalf("forged delivery: %d %v", code, r.s.dirty)
	}
	m := hmac.New(sha256.New, []byte("key"))
	m.Write([]byte(body))
	if code := post(hex.EncodeToString(m.Sum(nil))); code != 200 {
		t.Fatalf("signed delivery: %d", code)
	}
	if got := r.s.dirty["bsc"]; len(got) != 1 || got[42] != 500 {
		t.Fatalf("dirty %v", got)
	}
}

func TestWebhookTransfersAreListedUntilConfirmed(t *testing.T) {
	r := newRig(t)
	a := r.issue(42)
	r.s.Store.SetWebhook(r.ctx, "bsc", "wh_1", "key")
	srv := httptest.NewServer(r.s.WebhookHandler())
	defer srv.Close()
	to := strings.ToLower(a.Hex())
	transfer := func(hash, contract, value, logIndex string, removed bool) string {
		return `{"fromAddress":"0x0000000000000000000000000000000000000001","toAddress":"` + to + `","blockNum":"0x65","hash":"` + hash +
			`","asset":"USDT","category":"token","rawContract":{"rawValue":"` + value + `","address":"` + contract + `"},"log":{"logIndex":"` + logIndex +
			`","removed":` + strconv.FormatBool(removed) + `}}`
	}
	deliver := func(activity ...string) {
		t.Helper()
		body := `{"webhookId":"wh_1","type":"ADDRESS_ACTIVITY","event":{"network":"BNB_MAINNET","activity":[` + strings.Join(activity, ",") + `]}}`
		m := hmac.New(sha256.New, []byte("key"))
		m.Write([]byte(body))
		req, _ := http.NewRequest("POST", srv.URL+"/alchemy/bsc", strings.NewReader(body))
		req.Header.Set("X-Alchemy-Signature", hex.EncodeToString(m.Sum(nil)))
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != 200 {
			t.Fatalf("delivery: %d", resp.StatusCode)
		}
	}
	hash := "0x" + strings.Repeat("ab", 32)
	other := "0x" + strings.Repeat("cd", 32)
	// 7 USDT, padded to 32 bytes as Alchemy sends it; a coin we do not
	// accept; and a log a reorganization removed.
	seven := "0x" + strings.Repeat("0", 48) + "6124fee993bc0000"
	deliver(
		transfer(hash, strings.ToLower(usdt.Contract.Hex()), seven, "0x3", false),
		transfer(hash, "0x0000000000000000000000000000000000000bad", seven, "0x4", false),
		transfer(other, strings.ToLower(usdt.Contract.Hex()), seven, "0x1", false),
	)
	deliver(transfer(other, strings.ToLower(usdt.Contract.Hex()), seven, "0x1", true))
	deliver(transfer(hash, strings.ToLower(usdt.Contract.Hex()), seven, "0x3", false))

	activity := func() []transferJSON {
		t.Helper()
		resp, body, _ := r.call("POST", "/v1/activity", `{"user_id":42}`, r.clock.Unix(), true)
		if resp.StatusCode != 200 {
			t.Fatalf("activity: %d %s", resp.StatusCode, body)
		}
		var out struct {
			Transfers []transferJSON `json:"transfers"`
		}
		json.Unmarshal([]byte(body), &out)
		return out.Transfers
	}
	got := activity()
	if len(got) != 1 || got[0].TxHash != hash || got[0].Token != "USDT" || got[0].Amount != tokens(7).String() ||
		got[0].Decimals != 18 || got[0].Block != 101 || got[0].Confirmed {
		t.Fatalf("before the read: %+v", got)
	}

	r.w.setToken(a, usdt, tokens(7))
	r.w.next()
	if err := r.read(42); err != nil {
		t.Fatal(err)
	}
	if got := activity(); len(got) != 1 || !got[0].Confirmed {
		t.Fatalf("after a read at its block: %+v", got)
	}

	// A day later the transfer is no longer listed.
	r.clock = r.clock.Add(activityWindow + time.Second)
	if got := activity(); len(got) != 0 {
		t.Fatalf("a day later: %+v", got)
	}
}
