package service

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
	"math"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/alchemy"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/CoreCodeAI/iskra/deposit/internal/tron"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
)

// maxSkew is how far a request's timestamp may be from the clock.
const maxSkew = 5 * time.Minute

// checkEvery is how often one user may ask for an immediate read.
const checkEvery = 10 * time.Second

// Sign is the hex HMAC-SHA256 of parts joined by newlines.
func Sign(key []byte, parts ...string) string {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(strings.Join(parts, "\n")))
	return hex.EncodeToString(m.Sum(nil))
}

// APIHandler serves the app on the internal port. Every request carries
// X-Deposit-Timestamp and X-Deposit-Signature, the HMAC over its method,
// request URI, timestamp and body; every response carries the HMAC over the
// request's signature and the response body, so a reply cannot be forged or
// moved to another request.
func (s *Service) APIHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/addresses", s.handleAddress)
	mux.HandleFunc("POST /v1/check", s.handleCheck)
	mux.HandleFunc("GET /v1/feed", s.handleFeed)
	mux.HandleFunc("POST /v1/activity", s.handleActivity)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(io.LimitReader(r.Body, 64<<10))
		if err != nil {
			http.Error(w, "bad body", http.StatusBadRequest)
			return
		}
		ts := r.Header.Get("X-Deposit-Timestamp")
		sig := r.Header.Get("X-Deposit-Signature")
		unix, err := strconv.ParseInt(ts, 10, 64)
		if err != nil || math.Abs(float64(s.now().Unix()-unix)) > maxSkew.Seconds() {
			http.Error(w, "stale or missing timestamp", http.StatusUnauthorized)
			return
		}
		want := Sign(s.HMACKey, r.Method, r.RequestURI, ts, string(body))
		if !hmac.Equal([]byte(strings.ToLower(sig)), []byte(want)) {
			http.Error(w, "bad signature", http.StatusUnauthorized)
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		rec := &recorder{header: http.Header{}, status: http.StatusOK}
		mux.ServeHTTP(rec, r)
		for k, v := range rec.header {
			w.Header()[k] = v
		}
		w.Header().Set("X-Deposit-Signature", Sign(s.HMACKey, "response", want, rec.body.String()))
		w.WriteHeader(rec.status)
		w.Write(rec.body.Bytes())
	})
}

type recorder struct {
	header http.Header
	body   bytes.Buffer
	status int
}

func (r *recorder) Header() http.Header         { return r.header }
func (r *recorder) Write(b []byte) (int, error) { return r.body.Write(b) }
func (r *recorder) WriteHeader(code int)        { r.status = code }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func errorJSON(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func userOf(r *http.Request) (uint32, error) {
	var req struct {
		UserID int64 `json:"user_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		return 0, errors.New("body must be {\"user_id\": n}")
	}
	if req.UserID < 1 || req.UserID >= 1<<31 {
		return 0, errors.New("user_id must be between 1 and 2^31-1")
	}
	return uint32(req.UserID), nil
}

type tokenJSON struct {
	Symbol   string `json:"symbol"`
	Contract string `json:"contract"`
	Decimals uint8  `json:"decimals"`
}

type networkJSON struct {
	Network string `json:"network"`
	Name    string `json:"name"`
	ChainID uint64 `json:"chain_id"`
	// Address is set on a network whose deposit address is not the user's
	// EVM address: TRON.
	Address string      `json:"address,omitempty"`
	Tokens  []tokenJSON `json:"tokens"`
}

type totalJSON struct {
	UserID    uint32 `json:"user_id"`
	Address   string `json:"address"`
	Network   string `json:"network"`
	Token     string `json:"token"`
	Contract  string `json:"contract"`
	Decimals  uint8  `json:"decimals"`
	Received  string `json:"received"`
	Block     uint64 `json:"block"`
	BlockHash string `json:"block_hash"`
	Time      int64  `json:"time"`
}

func (s *Service) totalJSON(ctx context.Context, t store.Total) (totalJSON, bool) {
	if t.Network == tron.Network {
		if s.Tron == nil || t.Token != tron.USDT.Symbol {
			return totalJSON{}, false
		}
		addr, err := s.Store.TronAddressOf(ctx, t.UserID)
		if err != nil || addr == "" {
			return totalJSON{}, false
		}
		return totalJSON{
			UserID: t.UserID, Address: addr, Network: t.Network, Token: t.Token,
			Contract: tron.USDT.Contract, Decimals: tron.USDT.Decimals, Received: t.Received.String(),
			Block: t.Block, BlockHash: t.BlockHash, Time: t.Time,
		}, true
	}
	n := s.net(t.Network)
	if n == nil {
		return totalJSON{}, false
	}
	tok, ok := n.N.TokenBySymbol(t.Token)
	if !ok {
		return totalJSON{}, false
	}
	return totalJSON{
		UserID: t.UserID, Address: t.Address, Network: t.Network, Token: t.Token,
		Contract: tok.Contract.Hex(), Decimals: tok.Decimals, Received: t.Received.String(),
		Block: t.Block, BlockHash: t.BlockHash, Time: t.Time,
	}, true
}

// Issue returns a user's address, issuing and watching it on first use.
func (s *Service) Issue(ctx context.Context, user uint32) (common.Address, error) {
	addr, err := s.Keys.Address(user)
	if err != nil {
		return common.Address{}, err
	}
	created, err := s.Store.IssueAddress(ctx, user, addr.Hex())
	if err != nil {
		return common.Address{}, err
	}
	if created {
		s.Log.Info("address issued", "user", user, "address", addr.Hex())
		for _, n := range s.Nets {
			s.markDirty(n.N.Name, user, 0)
		}
	}
	return addr, nil
}

func (s *Service) handleAddress(w http.ResponseWriter, r *http.Request) {
	user, err := userOf(r)
	if err != nil {
		errorJSON(w, http.StatusBadRequest, err.Error())
		return
	}
	addr, err := s.Issue(r.Context(), user)
	if err != nil {
		s.Log.Error("issuing an address failed", "user", user, "err", err)
		errorJSON(w, http.StatusInternalServerError, "issuing the address failed")
		return
	}
	nets := make([]networkJSON, 0, len(s.Nets))
	for _, n := range s.Nets {
		nj := networkJSON{Network: n.N.Name, Name: n.N.Display, ChainID: n.N.ChainID, Tokens: []tokenJSON{}}
		for _, t := range n.N.Tokens {
			if t.Shown {
				nj.Tokens = append(nj.Tokens, tokenJSON{t.Symbol, t.Contract.Hex(), t.Decimals})
			}
		}
		nets = append(nets, nj)
	}
	if s.Tron != nil {
		// A TRON address that cannot be issued leaves the EVM ones usable.
		if ta, err := s.issueTron(r.Context(), user); err != nil {
			s.Log.Error("issuing a TRON address failed", "user", user, "err", err)
		} else {
			nets = append(nets, networkJSON{Network: tron.Network, Name: tron.Display, ChainID: tron.ChainID, Address: ta,
				Tokens: []tokenJSON{{tron.USDT.Symbol, tron.USDT.Contract, tron.USDT.Decimals}}})
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"user_id": user, "address": addr.Hex(), "networks": nets})
}

func (s *Service) handleCheck(w http.ResponseWriter, r *http.Request) {
	user, err := userOf(r)
	if err != nil {
		errorJSON(w, http.StatusBadRequest, err.Error())
		return
	}
	addr, err := s.Store.AddressOf(r.Context(), user)
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "lookup failed")
		return
	}
	if addr == "" {
		errorJSON(w, http.StatusNotFound, "no address issued")
		return
	}
	s.mu.Lock()
	last, ok := s.checked[user]
	if ok && s.now().Sub(last) < checkEvery {
		s.mu.Unlock()
		errorJSON(w, http.StatusTooManyRequests, "checked moments ago")
		return
	}
	s.checked[user] = s.now()
	s.mu.Unlock()
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	for _, n := range s.Nets {
		if _, err := s.readUsers(ctx, n, []store.Address{{UserID: user, Address: addr}}); err != nil {
			s.Log.Warn("check read failed", "network", n.N.Name, "user", user, "err", err)
		}
	}
	if s.Tron != nil {
		if ta, err := s.Store.TronAddressOf(ctx, user); err == nil && ta != "" {
			s.markTronHot(user)
			if err := s.readTron(ctx, []store.Address{{UserID: user, Address: ta}}); err != nil {
				s.Log.Warn("check read failed", "network", tron.Network, "user", user, "err", err)
			}
		}
	}
	totals, err := s.Store.TotalsOf(r.Context(), user)
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "reading totals failed")
		return
	}
	out := []totalJSON{}
	for _, t := range totals {
		if tj, ok := s.totalJSON(r.Context(), t); ok {
			out = append(out, tj)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"user_id": user, "address": addr, "totals": out})
}

// activityWindow is how far back a user's transfers are listed.
const activityWindow = 24 * time.Hour

type transferJSON struct {
	Network   string `json:"network"`
	Token     string `json:"token"`
	Contract  string `json:"contract"`
	Decimals  uint8  `json:"decimals"`
	Amount    string `json:"amount"`
	TxHash    string `json:"tx_hash"`
	Block     uint64 `json:"block"`
	SeenAt    int64  `json:"seen_at"`
	Confirmed bool   `json:"confirmed"`
}

// handleActivity lists a user's incoming transfers of the last day, as the
// webhooks reported them, and the user's totals. A transfer is confirmed once
// its token's total was read at or past its block.
func (s *Service) handleActivity(w http.ResponseWriter, r *http.Request) {
	user, err := userOf(r)
	if err != nil {
		errorJSON(w, http.StatusBadRequest, err.Error())
		return
	}
	// An open dialog polls here: keep its TRON address read often.
	if s.Tron != nil {
		s.markTronHot(user)
	}
	transfers, err := s.Store.TransfersOf(r.Context(), user, s.now().Add(-activityWindow), 10)
	if err != nil {
		s.Log.Error("reading transfers failed", "user", user, "err", err)
		errorJSON(w, http.StatusInternalServerError, "reading transfers failed")
		return
	}
	totals, err := s.Store.TotalsOf(r.Context(), user)
	if err != nil {
		errorJSON(w, http.StatusInternalServerError, "reading totals failed")
		return
	}
	outTransfers := []transferJSON{}
	for _, t := range transfers {
		n := s.net(t.Network)
		if n == nil {
			continue
		}
		tok, ok := n.N.TokenBySymbol(t.Token)
		if !ok {
			continue
		}
		outTransfers = append(outTransfers, transferJSON{
			Network: t.Network, Token: t.Token, Contract: tok.Contract.Hex(), Decimals: tok.Decimals,
			Amount: t.Amount.String(), TxHash: t.TxHash, Block: t.Block, SeenAt: t.SeenAt, Confirmed: t.Confirmed,
		})
	}
	outTotals := []totalJSON{}
	for _, t := range totals {
		if tj, ok := s.totalJSON(r.Context(), t); ok {
			outTotals = append(outTotals, tj)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"user_id": user, "transfers": outTransfers, "totals": outTotals})
}

type alertJSON struct {
	Level string `json:"level"`
	Text  string `json:"text"`
	Time  int64  `json:"time"`
}

type itemJSON struct {
	Seq   int64      `json:"seq"`
	Kind  string     `json:"kind"`
	Total *totalJSON `json:"total,omitempty"`
	Alert *alertJSON `json:"alert,omitempty"`
}

func (s *Service) handleFeed(w http.ResponseWriter, r *http.Request) {
	after, err := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
	if err != nil || after < 0 {
		errorJSON(w, http.StatusBadRequest, "after must be a sequence number")
		return
	}
	limit := 500
	if l := r.URL.Query().Get("limit"); l != "" {
		if limit, err = strconv.Atoi(l); err != nil || limit < 1 || limit > 500 {
			errorJSON(w, http.StatusBadRequest, "limit must be 1 to 500")
			return
		}
	}
	items, err := s.Store.Feed(r.Context(), after, limit)
	if err != nil {
		s.Log.Error("feed failed", "err", err)
		errorJSON(w, http.StatusInternalServerError, "feed failed")
		return
	}
	out := make([]itemJSON, 0, len(items))
	next := after
	for _, it := range items {
		next = it.Seq
		switch {
		case it.Total != nil:
			tj, ok := s.totalJSON(r.Context(), *it.Total)
			if !ok {
				continue
			}
			out = append(out, itemJSON{Seq: it.Seq, Kind: "total", Total: &tj})
		case it.Alert != nil:
			out = append(out, itemJSON{Seq: it.Seq, Kind: "alert", Alert: &alertJSON{it.Alert.Level, it.Alert.Text, it.Alert.Time}})
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": out, "next": next})
}

// WebhookHandler takes Alchemy's deliveries at /alchemy/<network>. It keeps
// only which of our addresses moved and in which block; the address is read
// once the confirmed block reaches it.
func (s *Service) WebhookHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /alchemy/{network}", func(w http.ResponseWriter, r *http.Request) {
		n := s.net(r.PathValue("network"))
		if n == nil {
			http.NotFound(w, r)
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil {
			http.Error(w, "bad body", http.StatusBadRequest)
			return
		}
		id, key, err := s.Store.Webhook(r.Context(), n.N.Name)
		if err != nil || key == "" || !alchemy.Verify(key, body, r.Header.Get("X-Alchemy-Signature")) {
			http.Error(w, "bad signature", http.StatusUnauthorized)
			return
		}
		var ev alchemy.Event
		if err := json.Unmarshal(body, &ev); err != nil || ev.WebhookID != id {
			http.Error(w, "bad event", http.StatusBadRequest)
			return
		}
		for _, a := range ev.Event.Activity {
			block, err := hexutil.DecodeUint64(a.BlockNum)
			if err != nil {
				continue
			}
			for _, side := range []string{a.To, a.From} {
				if !common.IsHexAddress(side) {
					continue
				}
				user, ok, err := s.Store.UserOf(r.Context(), common.HexToAddress(side).Hex())
				if err != nil || !ok {
					continue
				}
				s.Log.Info("activity", "network", n.N.Name, "user", user, "from", a.From, "to", a.To,
					"asset", a.Asset, "category", a.Category, "tx", a.Hash, "block", block)
				s.markDirty(n.N.Name, user, block)
				if side == a.To {
					s.recordTransfer(r.Context(), n, user, block, a.Hash, a.Contract.Address, a.Contract.RawValue, a.Log)
				}
			}
		}
		w.WriteHeader(http.StatusOK)
	})
	return mux
}

// recordTransfer keeps an incoming transfer of an accepted token so the
// customer can watch it confirm. What it cannot parse it skips: the read at
// the confirmed block credits the transfer either way.
func (s *Service) recordTransfer(ctx context.Context, n *Net, user uint32, block uint64, hash, contract, rawValue string, log *alchemy.Log) {
	if log == nil || !common.IsHexAddress(contract) || len(hash) != 66 {
		return
	}
	tok, ok := n.N.TokenByContract(common.HexToAddress(contract))
	if !ok {
		return
	}
	index, err := hexutil.DecodeUint64(log.LogIndex)
	if err != nil {
		return
	}
	hash = strings.ToLower(hash)
	if log.Removed {
		if err := s.Store.RemoveTransfer(ctx, n.N.Name, hash, index); err != nil {
			s.Log.Warn("removing a transfer failed", "network", n.N.Name, "tx", hash, "err", err)
		}
		return
	}
	// Alchemy pads the value to 32 bytes, which hexutil refuses.
	digits, ok := strings.CutPrefix(strings.ToLower(rawValue), "0x")
	if !ok {
		return
	}
	amount, ok := new(big.Int).SetString(digits, 16)
	if !ok || amount.Sign() <= 0 {
		return
	}
	if err := s.Store.RecordTransfer(ctx, store.Transfer{
		Network: n.N.Name, TxHash: hash, LogIndex: index, UserID: user, Token: tok.Symbol, Amount: amount, Block: block,
	}); err != nil {
		s.Log.Warn("recording a transfer failed", "network", n.N.Name, "tx", hash, "err", err)
	}
}

// syncHooks makes sure each network has its webhook and every issued
// address is on it.
func (s *Service) syncHooks(ctx context.Context) {
	for _, n := range s.Nets {
		if err := s.syncHook(ctx, n); err != nil {
			s.Log.Warn("webhook sync failed", "network", n.N.Name, "err", err)
			if s.strike("hook:"+n.N.Name) == 30 {
				s.alert(ctx, Warning, "hook:"+n.N.Name, fmt.Sprintf("链上充值：%s 的 Alchemy webhook 半小时没同步成功（%v）；对账仍会每 30 分钟入账", n.N.Display, err))
			}
			continue
		}
		s.clear("hook:" + n.N.Name)
	}
}

func (s *Service) syncHook(ctx context.Context, n *Net) error {
	url := s.HookURL + n.N.Name
	id, _, err := s.Store.Webhook(ctx, n.N.Name)
	if err != nil {
		return err
	}
	if id == "" {
		hooks, err := s.Notify.List(ctx)
		if err != nil {
			return err
		}
		for _, h := range hooks {
			if h.Network == n.N.Notify && h.URL == url && h.Type == "ADDRESS_ACTIVITY" && h.SigningKey != "" {
				id = h.ID
				if err := s.Store.SetWebhook(ctx, n.N.Name, h.ID, h.SigningKey); err != nil {
					return err
				}
				s.Log.Info("webhook found", "network", n.N.Name, "id", h.ID)
				break
			}
		}
	}
	if id == "" {
		// A webhook needs an address to start with; the gas wallet's own
		// activity names no deposit address and is ignored.
		h, err := s.Notify.Create(ctx, n.N.Notify, url, []string{s.gasAddr.Hex()})
		if err != nil {
			return err
		}
		if err := s.Store.SetWebhook(ctx, n.N.Name, h.ID, h.SigningKey); err != nil {
			return err
		}
		id = h.ID
		s.Log.Info("webhook created", "network", n.N.Name, "id", h.ID)
	}
	todo, err := s.Store.Unhooked(ctx, n.N.Name)
	if err != nil {
		return err
	}
	for _, part := range chunks(todo, 500) {
		addrs := make([]string, len(part))
		users := make([]uint32, len(part))
		for i, a := range part {
			addrs[i], users[i] = a.Address, a.UserID
		}
		if err := s.Notify.AddAddresses(ctx, id, addrs); err != nil {
			return err
		}
		if err := s.Store.MarkHooked(ctx, n.N.Name, users); err != nil {
			return err
		}
		s.Log.Info("addresses added to webhook", "network", n.N.Name, "count", len(part))
	}
	return nil
}
