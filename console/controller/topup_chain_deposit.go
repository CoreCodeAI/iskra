package controller

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// Iskra addition (from CoreCode): top-ups through a per-user on-chain deposit
// address. The deposit service (deposit/ in the Iskra repository) derives each
// user's address, watches it, sweeps it to the treasury, and reports the
// cumulative amount received per network and token. This file asks that
// service for addresses, reads its feed, and credits the difference between a
// total and what was already credited (model.CreditChainDeposit): any amount
// of at least one dollar, one dollar of balance per dollar received.

// chainDepositHTTPClient talks to the deposit service. Tests may replace it.
var chainDepositHTTPClient = &http.Client{Timeout: 15 * time.Second}

const (
	chainDepositMaxResponse = 8 << 20
	chainDepositFeedLimit   = 500
	// chainDepositMaxPages bounds one pass, so a long backlog is read over
	// several passes rather than in one run.
	chainDepositMaxPages = 20
)

// chainDepositDecimals are the mainnet tokens the app credits, each counted as
// one dollar, with the decimals their contracts use. A total for any other
// network, token or decimals is refused rather than priced: a service that
// misreads a token, or runs on a testnet, cannot mint balance. USDC.e is
// credited but never listed. TRON's USDT is Tether's TRC-20 USDT.
var chainDepositDecimals = map[string]int{
	"bsc/USDT":        18,
	"bsc/USDC":        18,
	"arbitrum/USDT0":  6,
	"arbitrum/USDC":   6,
	"arbitrum/USDC.e": 6,
	"tron/USDT":       6,
}

// chainDepositKnownToken reports whether the app credits this network's token
// at these decimals.
func chainDepositKnownToken(network string, token string, decimals int) bool {
	want, ok := chainDepositDecimals[model.ChainDepositKey(network, token)]
	return ok && want == decimals
}

// chainDepositStatusError is a refusal from the deposit service.
type chainDepositStatusError struct {
	Status int
	Body   string
}

func (e *chainDepositStatusError) Error() string {
	return fmt.Sprintf("deposit service answered status %d: %s", e.Status, e.Body)
}

// chainDepositSign is the lowercase hex HMAC-SHA256 of the request.
func chainDepositSign(secret string, method string, requestURI string, timestamp string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(method + "\n" + requestURI + "\n" + timestamp + "\n"))
	mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

// chainDepositResponseValid checks X-Deposit-Signature on a 200 response: an
// HMAC over "response\n", the request's signature and the raw body.
func chainDepositResponseValid(secret string, requestSignature string, body []byte, signature string) bool {
	expected, err := hex.DecodeString(strings.TrimSpace(signature))
	if err != nil || len(expected) == 0 {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte("response\n" + requestSignature + "\n"))
	mac.Write(body)
	return hmac.Equal(mac.Sum(nil), expected)
}

// chainDepositCall sends one signed request and returns the verified body of
// a 200 answer. An answer without a good signature is an error, and so is any
// other status.
func chainDepositCall(ctx context.Context, method string, requestURI string, body []byte) ([]byte, error) {
	secret := setting.ChainDepositHmacSecret
	baseURL := strings.TrimRight(strings.TrimSpace(setting.ChainDepositApiUrl), "/")
	if baseURL == "" || secret == "" {
		return nil, errors.New("deposit service is not configured")
	}
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	signature := chainDepositSign(secret, method, requestURI, timestamp, body)
	request, err := http.NewRequestWithContext(ctx, method, baseURL+requestURI, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	request.Header.Set("X-Deposit-Timestamp", timestamp)
	request.Header.Set("X-Deposit-Signature", signature)
	if len(body) > 0 {
		request.Header.Set("Content-Type", "application/json")
	}
	response, err := chainDepositHTTPClient.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	responseBody, err := io.ReadAll(io.LimitReader(response.Body, chainDepositMaxResponse))
	if err != nil {
		return nil, err
	}
	if response.StatusCode != http.StatusOK {
		return nil, &chainDepositStatusError{Status: response.StatusCode, Body: truncateChainDepositText(string(responseBody))}
	}
	if !chainDepositResponseValid(secret, signature, responseBody, response.Header.Get("X-Deposit-Signature")) {
		return nil, errors.New("deposit service response signature is missing or wrong")
	}
	return responseBody, nil
}

func truncateChainDepositText(text string) string {
	if len(text) > 200 {
		return text[:200]
	}
	return text
}

type chainDepositToken struct {
	Symbol   string `json:"symbol"`
	Contract string `json:"contract"`
	Decimals int    `json:"decimals"`
}

type chainDepositNetwork struct {
	Network string `json:"network"`
	Name    string `json:"name"`
	ChainID int64  `json:"chain_id"`
	// Address is set on a network whose address is not the user's EVM
	// address: TRON.
	Address string              `json:"address,omitempty"`
	Tokens  []chainDepositToken `json:"tokens"`
}

// ChainDepositAddress is what the console shows: the user's address and the
// networks and tokens it accepts.
type ChainDepositAddress struct {
	UserID   int                   `json:"user_id"`
	Address  string                `json:"address"`
	Networks []chainDepositNetwork `json:"networks"`
}

type chainDepositTotalItem struct {
	UserID    int    `json:"user_id"`
	Address   string `json:"address"`
	Network   string `json:"network"`
	Token     string `json:"token"`
	Contract  string `json:"contract"`
	Decimals  int    `json:"decimals"`
	Received  string `json:"received"`
	Block     int64  `json:"block"`
	BlockHash string `json:"block_hash"`
	Time      int64  `json:"time"`
}

type chainDepositAlert struct {
	Level string `json:"level"`
	Text  string `json:"text"`
	Time  int64  `json:"time"`
}

type chainDepositFeedItem struct {
	Seq   int64                  `json:"seq"`
	Kind  string                 `json:"kind"`
	Total *chainDepositTotalItem `json:"total"`
	Alert *chainDepositAlert     `json:"alert"`
}

type chainDepositFeed struct {
	Items []chainDepositFeedItem `json:"items"`
	Next  int64                  `json:"next"`
}

// errChainDepositOtherUser: the service answered for a user the app did not
// ask about.
var errChainDepositOtherUser = errors.New("deposit service answered for another user")

func chainDepositUserBody(userId int) []byte {
	return []byte(`{"user_id":` + strconv.Itoa(userId) + `}`)
}

func chainDepositFetchAddress(ctx context.Context, userId int) (*ChainDepositAddress, error) {
	body, err := chainDepositCall(ctx, http.MethodPost, "/v1/addresses", chainDepositUserBody(userId))
	if err != nil {
		return nil, err
	}
	address := &ChainDepositAddress{}
	if err := common.Unmarshal(body, address); err != nil {
		return nil, err
	}
	if address.UserID != userId || address.Address == "" {
		return nil, errChainDepositOtherUser
	}
	return address, nil
}

func chainDepositFetchFeed(ctx context.Context, after int64) (*chainDepositFeed, error) {
	body, err := chainDepositCall(ctx, http.MethodGet, fmt.Sprintf("/v1/feed?after=%d&limit=%d", after, chainDepositFeedLimit), nil)
	if err != nil {
		return nil, err
	}
	feed := &chainDepositFeed{}
	if err := common.Unmarshal(body, feed); err != nil {
		return nil, err
	}
	return feed, nil
}

// RequestChainDepositAddress answers the caller's deposit address, creating
// it on the first request.
func RequestChainDepositAddress(c *gin.Context) {
	if !canUseChainDeposit(c.GetInt("role")) {
		paymentError(c, common.NewMessage("Payment method does not exist"))
		return
	}
	id := c.GetInt("id")
	address, err := chainDepositFetchAddress(c.Request.Context(), id)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("chain deposit failed to get address user_id=%d error=%q", id, err.Error()))
		paymentError(c, common.NewMessage("Failed to get the deposit address"))
		return
	}
	common.ApiSuccess(c, address)
}

// chainDepositPassAfterCheck runs one feed pass in the background once the
// service has read the caller's address, through the same gate as the
// activity's passes: at most one at a time and one per interval, however many
// customers press the button. Tests run it in line.
var chainDepositPassAfterCheck = func() {
	gopool.Go(func() {
		if err := chainDepositActivityPass(context.Background()); err != nil {
			common.SysError(common.LogText("chain deposit pass after check failed: %s", err.Error()))
		}
	})
}

// RequestChainDepositCheck is the "I have sent it" button: the deposit service
// reads the caller's address now, and one feed pass follows to credit what it
// found.
func RequestChainDepositCheck(c *gin.Context) {
	if !canUseChainDeposit(c.GetInt("role")) {
		paymentError(c, common.NewMessage("Payment method does not exist"))
		return
	}
	id := c.GetInt("id")
	if _, err := chainDepositCall(c.Request.Context(), http.MethodPost, "/v1/check", chainDepositUserBody(id)); err != nil {
		var status *chainDepositStatusError
		switch {
		case errors.As(err, &status) && status.Status == http.StatusNotFound:
			paymentError(c, common.NewMessage("No deposit address yet. Open the deposit address first."))
		case errors.As(err, &status) && status.Status == http.StatusTooManyRequests:
			paymentError(c, common.NewMessage("Checked a moment ago. Try again in a few seconds."))
		default:
			logger.LogError(c.Request.Context(), common.LogText("chain deposit check failed user_id=%d error=%q", id, err.Error()))
			paymentError(c, common.NewMessage("Failed to check the deposit"))
		}
		return
	}
	chainDepositPassAfterCheck()
	common.ApiSuccess(c, gin.H{"checked": true})
}

// chainDepositTotalToModel validates a total from the feed.
func chainDepositTotalToModel(item *chainDepositTotalItem) (model.ChainDepositTotal, error) {
	received, ok := new(big.Int).SetString(item.Received, 10)
	if !ok || received.Sign() < 0 || item.UserID <= 0 || !chainDepositKnownToken(item.Network, item.Token, item.Decimals) {
		return model.ChainDepositTotal{}, model.ErrChainDepositInvalidTotal
	}
	return model.ChainDepositTotal{UserId: item.UserID, Network: item.Network, Token: item.Token, Decimals: item.Decimals, Received: received}, nil
}

// chainDepositNotice is one message for the root user.
type chainDepositNotice struct {
	Subject string
	Content string
}

// sendChainDepositNotice is replaced in tests.
var sendChainDepositNotice = func(notice chainDepositNotice) {
	service.NotifyChainDepositWatchers(notice.Subject, notice.Content)
}

// chainDepositCreditedNotice describes a credit.
func chainDepositCreditedNotice(total model.ChainDepositTotal, result *model.ChainDepositResult) chainDepositNotice {
	return chainDepositNotice{
		Subject: fmt.Sprintf("链上充值到账：用户 #%d，%s %s", total.UserId, result.Dollars.String(), model.ChainDepositTokenName(total.Token)),
		Content: strings.Join([]string{
			fmt.Sprintf("用户：#%d", total.UserId),
			"网络：" + model.ChainDepositNetworkName(total.Network),
			"币种：" + total.Token,
			"金额：" + result.Dollars.String() + " USD",
			fmt.Sprintf("到账额度：%s（赠送 %s）", logger.FormatQuota(result.Quota), logger.FormatQuota(result.BonusQuota)),
			"订单：" + result.TopUp.TradeNo,
		}, "\n"),
	}
}

// chainDepositAlertNotice is how an alert reads.
func chainDepositAlertNotice(level string, text string) chainDepositNotice {
	if level == "critical" {
		return chainDepositNotice{Subject: "🚨 链上充值严重告警", Content: text}
	}
	return chainDepositNotice{Subject: "⚠️ 链上充值告警", Content: text}
}

// applyChainDepositTotal credits one total and returns the alert, if any, the
// operators should read about it. The credit's own notice is sent here: only
// the server that wins the credit gets that far.
func applyChainDepositTotal(item *chainDepositTotalItem) (alert *chainDepositNotice, err error) {
	total, err := chainDepositTotalToModel(item)
	if err != nil {
		notice := chainDepositAlertNotice("warning", fmt.Sprintf("无法处理的累计数据 用户 #%d %s %s decimals=%d received=%q", item.UserID, item.Network, item.Token, item.Decimals, item.Received))
		return &notice, nil
	}
	result, err := model.CreditChainDeposit(total)
	switch {
	case errors.Is(err, gorm.ErrRecordNotFound), errors.Is(err, model.ErrTopUpQuotaLimitExceeded), errors.Is(err, model.ErrInvalidTopUpQuota), errors.Is(err, model.ErrWalletQuotaLimitExceeded):
		// Retrying cannot help: say so, and the next change of the total
		// credits the whole difference once the cause is fixed.
		notice := chainDepositAlertNotice("warning", fmt.Sprintf("未能入账 用户 #%d %s %s 累计 %s（最小单位）：%s", total.UserId, model.ChainDepositNetworkName(total.Network), total.Token, total.Received.String(), err.Error()))
		return &notice, nil
	case err != nil:
		return nil, err
	}
	switch result.Outcome {
	case model.ChainDepositCredits:
		logger.LogInfo(context.Background(), common.LogText("chain deposit credited user_id=%d network=%s token=%s dollars=%s trade_no=%s quota=%d", total.UserId, total.Network, total.Token, result.Dollars.String(), result.TopUp.TradeNo, result.Quota))
		sendChainDepositNotice(chainDepositCreditedNotice(total, result))
	case model.ChainDepositLower:
		notice := chainDepositAlertNotice("warning", fmt.Sprintf("累计到账低于已入账，未入账 用户 #%d %s %s 服务累计 %s，已入账 %s（最小单位）",
			total.UserId, model.ChainDepositNetworkName(total.Network), total.Token, total.Received.String(), result.Credited.String()))
		return &notice, nil
	}
	return nil, nil
}

// RunChainDepositPass reads the deposit feed from the saved cursor, credits
// its totals, and moves the cursor forward. Totals are idempotent, so two
// servers may read the same page; only the one that moves the cursor sends
// that page's alerts, which makes each alert go out at most once.
func RunChainDepositPass(ctx context.Context) error {
	if !isChainDepositConfigured() {
		return nil
	}
	for range chainDepositMaxPages {
		cursor, err := model.GetChainDepositCursor()
		if err != nil {
			return err
		}
		feed, err := chainDepositFetchFeed(ctx, cursor)
		if err != nil {
			return err
		}
		// A page whose totals the service dropped comes back empty with a
		// later next; the cursor still moves past it.
		if feed.Next <= cursor {
			return nil
		}
		var alerts []chainDepositNotice
		for i := range feed.Items {
			item := &feed.Items[i]
			switch {
			case item.Kind == "total" && item.Total != nil:
				alert, err := applyChainDepositTotal(item.Total)
				if err != nil {
					// Leave the cursor where it is: the page is read again.
					return fmt.Errorf("feed seq %d: %w", item.Seq, err)
				}
				if alert != nil {
					alerts = append(alerts, *alert)
				}
			case item.Kind == "alert" && item.Alert != nil:
				alerts = append(alerts, chainDepositAlertNotice(item.Alert.Level, item.Alert.Text))
			}
		}
		won, err := model.AdvanceChainDepositCursor(cursor, feed.Next)
		if err != nil {
			return err
		}
		if won {
			for _, alert := range alerts {
				sendChainDepositNotice(alert)
			}
		}
		// A short page is the end of the feed, unless the service dropped
		// every total on it: then the next page is read at once.
		if len(feed.Items) > 0 && len(feed.Items) < chainDepositFeedLimit {
			return nil
		}
	}
	return nil
}

// chainDepositPassAlertAfter is how many scheduled passes in a row may fail
// before the operators hear of it: five minutes of 15-second passes. A total
// that fails every time holds the cursor, and every credit after it waits.
const chainDepositPassAlertAfter = 20

var chainDepositPassFailures atomic.Int64

// noteChainDepositPass counts failed scheduled passes, alerts once when they
// reach chainDepositPassAlertAfter, and says so again when a pass succeeds.
func noteChainDepositPass(err error) {
	if err == nil {
		if chainDepositPassFailures.Swap(0) >= chainDepositPassAlertAfter {
			sendChainDepositNotice(chainDepositNotice{Subject: "✅ 链上充值入账已恢复", Content: "入账恢复正常。"})
		}
		return
	}
	if chainDepositPassFailures.Add(1) == chainDepositPassAlertAfter {
		sendChainDepositNotice(chainDepositAlertNotice("critical", fmt.Sprintf("入账连续 %d 次失败（约 5 分钟），之后的链上入账都在等待：%s",
			chainDepositPassAlertAfter, truncateChainDepositText(err.Error()))))
	}
}

// Stages of a transfer, in order, as the deposit dialog follows it.
const (
	// The block has not been read at the confirmed height yet.
	chainDepositStageConfirming = "confirming"
	// Confirmed, and the app has not credited it yet.
	chainDepositStageCrediting = "crediting"
	// Confirmed, but what is left to credit is under one dollar, which
	// waits for more (model.ChainDepositWaiting).
	chainDepositStageWaiting  = "waiting"
	chainDepositStageCredited = "credited"
)

type chainDepositTransferItem struct {
	Network   string `json:"network"`
	Token     string `json:"token"`
	Decimals  int    `json:"decimals"`
	Amount    string `json:"amount"`
	TxHash    string `json:"tx_hash"`
	SeenAt    int64  `json:"seen_at"`
	Confirmed bool   `json:"confirmed"`
}

type chainDepositActivityReply struct {
	UserID    int                        `json:"user_id"`
	Transfers []chainDepositTransferItem `json:"transfers"`
	Totals    []chainDepositTotalItem    `json:"totals"`
}

// ChainDepositTransfer is one transfer as the dialog shows it.
type ChainDepositTransfer struct {
	Network     string `json:"network"`
	NetworkName string `json:"network_name"`
	Token       string `json:"token"`
	// Amount is the coins sent, as a decimal.
	Amount string `json:"amount"`
	TxHash string `json:"tx_hash"`
	SeenAt int64  `json:"seen_at"`
	Stage  string `json:"stage"`
	// CreditedUSD is what the credit added, in dollars of balance. Only a
	// transfer whose point a credit ended at carries it: one credit can cover
	// several transfers.
	CreditedUSD float64 `json:"credited_usd,omitempty"`
}

func chainDepositFetchActivity(ctx context.Context, userId int) (*chainDepositActivityReply, error) {
	body, err := chainDepositCall(ctx, http.MethodPost, "/v1/activity", chainDepositUserBody(userId))
	if err != nil {
		return nil, err
	}
	reply := &chainDepositActivityReply{}
	if err := common.Unmarshal(body, reply); err != nil {
		return nil, err
	}
	if reply.UserID != userId {
		return nil, errChainDepositOtherUser
	}
	return reply, nil
}

// chainDepositStages places each transfer, newest first, against the totals
// the service has confirmed and what the app has credited of them. A
// transfer's point is the total as it stood once the transfer arrived: the
// present total less the newer confirmed transfers of its token. It is credited
// once the credited total reaches its point.
func chainDepositStages(userId int, reply *chainDepositActivityReply, credited map[string]*big.Int) []ChainDepositTransfer {
	points := make(map[string]*big.Int, len(reply.Totals))
	for _, total := range reply.Totals {
		if value, ok := new(big.Int).SetString(total.Received, 10); ok {
			points[model.ChainDepositKey(total.Network, total.Token)] = value
		}
	}
	out := make([]ChainDepositTransfer, 0, len(reply.Transfers))
	for _, item := range reply.Transfers {
		units, ok := new(big.Int).SetString(item.Amount, 10)
		if !ok || units.Sign() <= 0 || !chainDepositKnownToken(item.Network, item.Token, item.Decimals) {
			continue
		}
		key := model.ChainDepositKey(item.Network, item.Token)
		transfer := ChainDepositTransfer{
			Network:     item.Network,
			NetworkName: model.ChainDepositNetworkName(item.Network),
			Token:       model.ChainDepositTokenName(item.Token),
			Amount:      model.ChainDepositDollars(units, item.Decimals).String(),
			TxHash:      item.TxHash,
			SeenAt:      item.SeenAt,
			Stage:       chainDepositStageConfirming,
		}
		point, done := points[key], credited[key]
		if done == nil {
			done = new(big.Int)
		}
		if item.Confirmed && point != nil && point.Sign() > 0 {
			switch {
			case done.Cmp(point) >= 0:
				transfer.Stage = chainDepositStageCredited
				if done.Cmp(point) == 0 {
					topUp := model.GetTopUpByTradeNo(model.ChainDepositTradeNo(userId, item.Network, item.Token, done))
					if topUp != nil && topUp.UserId == userId {
						transfer.CreditedUSD = topUp.Money
					}
				}
			case model.ChainDepositDollars(new(big.Int).Sub(point, done), item.Decimals).LessThan(decimal.NewFromInt(1)):
				transfer.Stage = chainDepositStageWaiting
			default:
				transfer.Stage = chainDepositStageCrediting
			}
			points[key] = new(big.Int).Sub(point, units)
		}
		out = append(out, transfer)
	}
	return out
}

// chainDepositActivityPass credits what the service has confirmed without
// waiting for the next scheduled pass. A dialog polls every few seconds, so
// passes started this way are at most one at a time and one per interval.
var chainDepositActivityPass = func(ctx context.Context) error {
	if !chainDepositActivityPassGate.TryLock() {
		return nil
	}
	defer chainDepositActivityPassGate.Unlock()
	if time.Since(chainDepositActivityPassLast) < chainDepositActivityPassEvery {
		return nil
	}
	chainDepositActivityPassLast = time.Now()
	return RunChainDepositPass(ctx)
}

var (
	chainDepositActivityPassGate  sync.Mutex
	chainDepositActivityPassLast  time.Time
	chainDepositActivityPassEvery = 2 * time.Second
)

func chainDepositActivity(ctx context.Context, userId int) ([]ChainDepositTransfer, error) {
	reply, err := chainDepositFetchActivity(ctx, userId)
	if err != nil {
		return nil, err
	}
	credited, err := model.ChainDepositCreditedOf(userId)
	if err != nil {
		return nil, err
	}
	transfers := chainDepositStages(userId, reply, credited)
	for _, transfer := range transfers {
		if transfer.Stage != chainDepositStageCrediting {
			continue
		}
		if err := chainDepositActivityPass(ctx); err != nil {
			// The scheduled pass credits it; the dialog shows it crediting.
			common.SysError(common.LogText("chain deposit pass for activity failed: %s", err.Error()))
			return transfers, nil
		}
		if credited, err = model.ChainDepositCreditedOf(userId); err != nil {
			return nil, err
		}
		return chainDepositStages(userId, reply, credited), nil
	}
	return transfers, nil
}

// RequestChainDepositActivity answers the caller's transfers of the last day
// and how far each has got.
func RequestChainDepositActivity(c *gin.Context) {
	if !canUseChainDeposit(c.GetInt("role")) {
		paymentError(c, common.NewMessage("Payment method does not exist"))
		return
	}
	id := c.GetInt("id")
	transfers, err := chainDepositActivity(c.Request.Context(), id)
	if err != nil {
		logger.LogError(c.Request.Context(), common.LogText("chain deposit activity failed user_id=%d error=%q", id, err.Error()))
		paymentError(c, common.NewMessage("Failed to check the deposit"))
		return
	}
	common.ApiSuccess(c, gin.H{"transfers": transfers})
}
