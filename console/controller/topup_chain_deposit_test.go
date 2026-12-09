package controller

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// Iskra: tests for the on-chain deposit top-up (topup_chain_deposit.go),
// adapted from CoreCode's.

const chainDepositTestSecret = "deposit-hmac-secret"

// chainDepositStub is a deposit service. It checks each request's signature
// with its own HMAC code, answers addresses, checks and a feed, and signs
// its answers unless told to tamper.
type chainDepositStub struct {
	t      *testing.T
	server *httptest.Server

	mu         sync.Mutex
	items      []map[string]any
	badRequest []string // requests whose signature did not verify
	requests   []string // "METHOD uri" of each request
	checkCode  int
	// transfers and totals are what /v1/activity answers.
	transfers []map[string]any
	totals    []map[string]any
	// responseMode is "", "unsigned", "wrong" or "request-signature".
	responseMode string
}

func (s *chainDepositStub) mac(parts ...string) string {
	mac := hmac.New(sha256.New, []byte(chainDepositTestSecret))
	mac.Write([]byte(strings.Join(parts, "")))
	return hex.EncodeToString(mac.Sum(nil))
}

func (s *chainDepositStub) setItems(items ...map[string]any) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.items = items
}

func (s *chainDepositStub) handle(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	s.mu.Lock()
	defer s.mu.Unlock()
	uri := r.URL.RequestURI()
	s.requests = append(s.requests, r.Method+" "+uri)
	timestamp := r.Header.Get("X-Deposit-Timestamp")
	signature := r.Header.Get("X-Deposit-Signature")
	seconds, _ := strconv.ParseInt(timestamp, 10, 64)
	if signature != s.mac(r.Method, "\n", uri, "\n", timestamp, "\n", string(body)) || seconds == 0 {
		s.badRequest = append(s.badRequest, r.Method+" "+uri)
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	var answer string
	switch {
	case r.URL.Path == "/v1/addresses":
		var request struct {
			UserID int `json:"user_id"`
		}
		require.NoError(s.t, common.Unmarshal(body, &request))
		answer = `{"user_id":` + strconv.Itoa(request.UserID) + `,"address":"0xAbC0000000000000000000000000000000000001","networks":[{"network":"bsc","name":"BNB Smart Chain","chain_id":56,"tokens":[{"symbol":"USDT","contract":"0x55d398326f99059fF775485246999027B3197955","decimals":18}]},{"network":"tron","name":"TRON (TRC-20)","chain_id":728126428,"address":"TWer2Ygk5TEheHp3TPuYeqxmB6SsGZmaL6","tokens":[{"symbol":"USDT","contract":"TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t","decimals":6}]}]}`
	case r.URL.Path == "/v1/check":
		if s.checkCode != 0 {
			w.WriteHeader(s.checkCode)
			return
		}
		answer = `{"user_id":1,"address":"0xAbC0000000000000000000000000000000000001","totals":[]}`
	case r.URL.Path == "/v1/activity":
		var request struct {
			UserID int `json:"user_id"`
		}
		require.NoError(s.t, common.Unmarshal(body, &request))
		transfers, totals := s.transfers, s.totals
		if transfers == nil {
			transfers = []map[string]any{}
		}
		if totals == nil {
			totals = []map[string]any{}
		}
		raw, err := common.Marshal(map[string]any{"user_id": request.UserID, "transfers": transfers, "totals": totals})
		require.NoError(s.t, err)
		answer = string(raw)
	case r.URL.Path == "/v1/feed":
		after, _ := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
		limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
		// A "dropped" item is a total the service cannot describe: it
		// fills its place on the page and moves next, but is not sent.
		var page []map[string]any
		next := after
		read := 0
		for _, item := range s.items {
			seq := int64(item["seq"].(int))
			if seq > after && read < limit {
				read++
				next = seq
				if item["kind"] != "dropped" {
					page = append(page, item)
				}
			}
		}
		if page == nil {
			page = []map[string]any{}
		}
		raw, err := common.Marshal(map[string]any{"items": page, "next": next})
		require.NoError(s.t, err)
		answer = string(raw)
	default:
		w.WriteHeader(http.StatusNotFound)
		return
	}
	switch s.responseMode {
	case "unsigned":
	case "wrong":
		w.Header().Set("X-Deposit-Signature", strings.Repeat("ab", 32))
	case "request-signature":
		// Signed as a request would be, not as a response.
		w.Header().Set("X-Deposit-Signature", signature)
	default:
		w.Header().Set("X-Deposit-Signature", s.mac("response\n", signature, "\n", answer))
	}
	_, _ = w.Write([]byte(answer))
}

func chainTotal(seq int, user int, network string, token string, decimals int, received string) map[string]any {
	return map[string]any{"seq": seq, "kind": "total", "total": map[string]any{
		"user_id": user, "address": "0xAbC0000000000000000000000000000000000001", "network": network, "token": token,
		"contract": "0x55d398326f99059fF775485246999027B3197955", "decimals": decimals, "received": received,
		"block": 1, "block_hash": "0x01", "time": 1,
	}}
}

func chainAlert(seq int, level string, text string) map[string]any {
	return map[string]any{"seq": seq, "kind": "alert", "alert": map[string]any{"level": level, "text": text, "time": 1}}
}

// noticeRecorder replaces the root-user notice sender and keeps what it was
// asked to send.
type noticeRecorder struct {
	mu      sync.Mutex
	notices []chainDepositNotice
}

func (f *noticeRecorder) count(substring string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	count := 0
	for _, notice := range f.notices {
		if strings.Contains(notice.Subject+"\n"+notice.Content, substring) {
			count++
		}
	}
	return count
}

func setupChainDeposit(t *testing.T) (*chainDepositStub, *noticeRecorder, *gorm.DB) {
	t.Helper()
	previous := struct {
		enabled, adminOnly, confirmed bool
		url, secret, termsVersion     string
		quotaPerUnit                  float64
		db, logDB                     *gorm.DB
		dbType, logDBType             common.DatabaseType
		master, memoryCache, redis    bool
		sqlitePath                    string
		sender                        func(chainDepositNotice)
		passAfterCheck                func()
	}{
		setting.ChainDepositEnabled, setting.ChainDepositAdminOnly, operation_setting.GetPaymentSetting().ComplianceConfirmed,
		setting.ChainDepositApiUrl, setting.ChainDepositHmacSecret, operation_setting.GetPaymentSetting().ComplianceTermsVersion,
		common.QuotaPerUnit, model.DB, model.LOG_DB, common.MainDatabaseType(), common.LogDatabaseType(),
		common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath,
		sendChainDepositNotice, chainDepositPassAfterCheck,
	}
	// CHAIN_DEPOSIT_TEST_DSN runs these tests against a real MySQL or
	// PostgreSQL database instead of SQLite; each test empties its tables.
	dsn := os.Getenv("CHAIN_DEPOSIT_TEST_DSN")
	t.Setenv("SQL_DSN", dsn)
	t.Setenv("LOG_SQL_DSN", "")
	common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled = false, false, false
	common.SQLitePath = filepath.Join(t.TempDir(), "chain.db")
	require.NoError(t, model.InitDB())
	db := model.DB
	sqlDB, err := db.DB()
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.TopUp{}, &model.Log{}, &model.ChainDepositCredit{}, &model.ChainDepositCursor{}))
	model.LOG_DB = db
	common.SetLogDatabaseType(common.MainDatabaseType())
	if dsn != "" {
		for _, table := range []any{&model.ChainDepositCredit{}, &model.ChainDepositCursor{}, &model.TopUp{}, &model.Log{}, &model.User{}} {
			require.NoError(t, db.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(table).Error)
		}
	}

	stub := &chainDepositStub{t: t}
	stub.server = httptest.NewServer(http.HandlerFunc(stub.handle))
	notices := &noticeRecorder{}
	sendChainDepositNotice = func(notice chainDepositNotice) {
		notices.mu.Lock()
		defer notices.mu.Unlock()
		notices.notices = append(notices.notices, notice)
	}
	chainDepositPassAfterCheck = func() { _ = RunChainDepositPass(context.Background()) }

	common.QuotaPerUnit = 500000
	operation_setting.GetPaymentSetting().ComplianceConfirmed = true
	operation_setting.GetPaymentSetting().ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
	setting.ChainDepositEnabled, setting.ChainDepositAdminOnly = true, true
	setting.ChainDepositApiUrl, setting.ChainDepositHmacSecret = stub.server.URL+"/", chainDepositTestSecret
	t.Cleanup(func() {
		stub.server.Close()
		setting.ChainDepositEnabled, setting.ChainDepositAdminOnly = previous.enabled, previous.adminOnly
		setting.ChainDepositApiUrl, setting.ChainDepositHmacSecret = previous.url, previous.secret
		sendChainDepositNotice, chainDepositPassAfterCheck = previous.sender, previous.passAfterCheck
		common.QuotaPerUnit = previous.quotaPerUnit
		operation_setting.GetPaymentSetting().ComplianceConfirmed = previous.confirmed
		operation_setting.GetPaymentSetting().ComplianceTermsVersion = previous.termsVersion
		model.DB, model.LOG_DB = previous.db, previous.logDB
		common.SetDatabaseTypes(previous.dbType, previous.logDBType)
		common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath = previous.master, previous.memoryCache, previous.redis, previous.sqlitePath
		require.NoError(t, sqlDB.Close())
	})
	return stub, notices, db
}

func chainDepositTestUser(t *testing.T, db *gorm.DB, name string, role int) *model.User {
	t.Helper()
	user := &model.User{Username: name, Role: role, Status: common.UserStatusEnabled, AffCode: name + "-aff"}
	require.NoError(t, db.Create(user).Error)
	return user
}

func chainDepositQuota(t *testing.T, db *gorm.DB, userId int) int {
	t.Helper()
	var user model.User
	require.NoError(t, db.Select("quota").Where("id = ?", userId).First(&user).Error)
	return user.Quota
}

func chainDepositTopUps(t *testing.T, db *gorm.DB, userId int) []model.TopUp {
	t.Helper()
	var topUps []model.TopUp
	require.NoError(t, db.Where("user_id = ?", userId).Order("id").Find(&topUps).Error)
	return topUps
}

// chainDepositLogParts returns each top-up log's structured content, oldest
// first.
func chainDepositLogParts(t *testing.T, db *gorm.DB, userId int) []common.Message {
	t.Helper()
	var logs []model.Log
	require.NoError(t, db.Where("user_id = ? AND type = ?", userId, model.LogTypeTopup).Order("id").Find(&logs).Error)
	parts := make([]common.Message, 0, len(logs))
	for _, log := range logs {
		var other struct {
			ContentParts []common.Message `json:"content_parts"`
		}
		require.NoError(t, common.UnmarshalJsonStr(log.Other, &other))
		require.Len(t, other.ContentParts, 1)
		parts = append(parts, other.ContentParts[0])
	}
	return parts
}

func callChainDeposit(handler gin.HandlerFunc, user *model.User, path string) map[string]any {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodPost, path, nil)
	ctx.Set("id", user.Id)
	ctx.Set("role", user.Role)
	handler(ctx)
	var body map[string]any
	_ = common.Unmarshal(recorder.Body.Bytes(), &body)
	return body
}

func chainDepositItemFor(userId int, network string, token string, decimals int, received string) *chainDepositTotalItem {
	return &chainDepositTotalItem{UserID: userId, Network: network, Token: token, Decimals: decimals, Received: received}
}

func TestChainDepositRequestsAreSignedAndAnswersVerified(t *testing.T) {
	stub, notices, db := setupChainDeposit(t)
	admin := chainDepositTestUser(t, db, "chain_admin", common.RoleAdminUser)

	body := callChainDeposit(RequestChainDepositAddress, admin, "/api/user/chain-deposit/address")
	require.Equal(t, true, body["success"], "%v", body)
	assert.Equal(t, "0xAbC0000000000000000000000000000000000001", body["data"].(map[string]any)["address"])
	networks := body["data"].(map[string]any)["networks"].([]any)
	require.Len(t, networks, 2)
	assert.NotContains(t, networks[0].(map[string]any), "address", "an EVM network uses the user's address")
	assert.Equal(t, "TWer2Ygk5TEheHp3TPuYeqxmB6SsGZmaL6", networks[1].(map[string]any)["address"], "TRON carries its own address")

	require.NoError(t, RunChainDepositPass(context.Background()))
	stub.mu.Lock()
	assert.Empty(t, stub.badRequest, "the stub recomputes every signature itself")
	assert.Contains(t, stub.requests, "GET /v1/feed?after=0&limit=500", "the query is part of the signed URI")
	stub.mu.Unlock()

	// An answer that is unsigned, wrongly signed, or signed as a request
	// would be credits nothing and leaves the cursor where it was.
	stub.setItems(chainTotal(1, admin.Id, "bsc", "USDT", 18, "5000000000000000000"), chainAlert(2, "critical", "gas wallet empty"))
	for _, mode := range []string{"unsigned", "wrong", "request-signature"} {
		stub.mu.Lock()
		stub.responseMode = mode
		stub.mu.Unlock()
		require.Error(t, RunChainDepositPass(context.Background()), mode)
		body := callChainDeposit(RequestChainDepositAddress, admin, "/api/user/chain-deposit/address")
		assert.NotEqual(t, true, body["success"], mode)
	}
	assert.Zero(t, chainDepositQuota(t, db, admin.Id))
	assert.Zero(t, notices.count("gas wallet empty"))

	// A request signed with another key is refused by the service.
	setting.ChainDepositHmacSecret = "another-secret"
	_, err := chainDepositFetchFeed(context.Background(), 0)
	var status *chainDepositStatusError
	require.ErrorAs(t, err, &status)
	assert.Equal(t, http.StatusUnauthorized, status.Status)

	setting.ChainDepositHmacSecret = chainDepositTestSecret
	stub.mu.Lock()
	stub.responseMode = ""
	stub.mu.Unlock()
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 5*500000, chainDepositQuota(t, db, admin.Id))
	assert.Equal(t, 1, notices.count("gas wallet empty"))
}

func TestChainDepositCreditsEachDifferenceOnce(t *testing.T) {
	stub, notices, db := setupChainDeposit(t)
	user := chainDepositTestUser(t, db, "chain_credit", common.RoleCommonUser)

	// 12.5 dollars in 18-decimal units, which does not fit an int64.
	stub.setItems(chainTotal(1, user.Id, "bsc", "USDT", 18, "12500000000000000000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	topUps := chainDepositTopUps(t, db, user.Id)
	require.Len(t, topUps, 1)
	assert.Equal(t, "CHAIN_bsc_USDT_"+strconv.Itoa(user.Id)+"_12500000000000000000", topUps[0].TradeNo)
	assert.Equal(t, common.TopUpStatusSuccess, topUps[0].Status)
	assert.Equal(t, model.PaymentMethodChainDeposit, topUps[0].PaymentMethod)
	assert.Equal(t, model.PaymentProviderChainDeposit, topUps[0].PaymentProvider)
	assert.InDelta(t, 12.5, topUps[0].Money, 0.001, "money is the dollars received")
	assert.Equal(t, 6250000, chainDepositQuota(t, db, user.Id), "one dollar of balance per dollar")

	// The service now reports 20 dollars: only the 7.5 added is credited.
	// Arbitrum's USDT0 is a separate total and is named USDT.
	stub.setItems(chainTotal(1, user.Id, "bsc", "USDT", 18, "12500000000000000000"), chainTotal(2, user.Id, "bsc", "USDT", 18, "20000000000000000000"),
		chainTotal(3, user.Id, "arbitrum", "USDT0", 6, "3250000"), chainTotal(4, user.Id, "tron", "USDT", 6, "2000000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Len(t, chainDepositTopUps(t, db, user.Id), 4)
	assert.Equal(t, 6250000+3750000+1625000+1000000, chainDepositQuota(t, db, user.Id))
	parts := chainDepositLogParts(t, db, user.Id)
	require.Len(t, parts, 4)
	assert.Equal(t, "Online top-up succeeded, amount added: {{quota}}, payment amount: {{amount}}", parts[1].Key)
	assert.Equal(t, "7.5 USDT (BNB Smart Chain)", parts[1].Params["amount"])
	assert.Equal(t, "3.25 USDT (Arbitrum One)", parts[2].Params["amount"])
	assert.Equal(t, "2 USDT (TRON)", parts[3].Params["amount"])

	// The same totals again, as after a lost cursor or a replayed page,
	// credit nothing.
	require.NoError(t, db.Model(&model.ChainDepositCursor{}).Where("1 = 1").Update("last_seq", 0).Error)
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Len(t, chainDepositTopUps(t, db, user.Id), 4)
	assert.Equal(t, 4, notices.count("链上充值到账"))

	// 20 dollars is 2e19 base units, past int64; every digit is kept.
	_, err := applyChainDepositTotal(chainDepositItemFor(user.Id, "bsc", "USDT", 18, "20000000000000000001"))
	require.NoError(t, err)
	var credit model.ChainDepositCredit
	require.NoError(t, db.Where("user_id = ? AND network = ?", user.Id, "bsc").First(&credit).Error)
	assert.Equal(t, "20000000000000000000", credit.Credited, "a millionth of a cent waits")
}

func TestChainDepositLowerTotalCreditsNothingAndAlertsOnce(t *testing.T) {
	stub, notices, db := setupChainDeposit(t)
	user := chainDepositTestUser(t, db, "chain_lower", common.RoleCommonUser)
	stub.setItems(chainTotal(1, user.Id, "bsc", "USDC", 18, "5000000000000000000"), chainTotal(2, user.Id, "bsc", "USDC", 18, "4000000000000000000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	require.NoError(t, RunChainDepositPass(context.Background()))

	assert.Equal(t, 5*500000, chainDepositQuota(t, db, user.Id))
	assert.Len(t, chainDepositTopUps(t, db, user.Id), 1)
	assert.Equal(t, 1, notices.count("累计到账低于已入账"))
}

func TestChainDepositUnderOneDollarWaitsThenCredits(t *testing.T) {
	stub, _, db := setupChainDeposit(t)
	user := chainDepositTestUser(t, db, "chain_wait", common.RoleCommonUser)

	stub.setItems(chainTotal(1, user.Id, "bsc", "USDT", 18, "600000000000000000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Empty(t, chainDepositTopUps(t, db, user.Id))

	// 0.6 and then 0.5 more: the uncredited 1.1 is credited whole.
	stub.setItems(chainTotal(2, user.Id, "bsc", "USDT", 18, "1100000000000000000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 550000, chainDepositQuota(t, db, user.Id))

	// The least that credits is exactly one dollar, with 18 decimals.
	stub.setItems(chainTotal(3, user.Id, "bsc", "USDT", 18, "2099999999999999999"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Len(t, chainDepositTopUps(t, db, user.Id), 1)
	stub.setItems(chainTotal(4, user.Id, "bsc", "USDT", 18, "2100000000000000000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 550000+500000, chainDepositQuota(t, db, user.Id))
}

func TestChainDepositBonusTierReadsEachCreditInRubles(t *testing.T) {
	stub, notices, db := setupChainDeposit(t)
	user := chainDepositTestUser(t, db, "chain_bonus", common.RoleCommonUser)
	general := operation_setting.GetGeneralSetting()
	previousType, previousRate, previousTiers := general.QuotaDisplayType, general.CustomCurrencyExchangeRate, setting.ChainDepositBonusTiers
	t.Cleanup(func() {
		general.QuotaDisplayType, general.CustomCurrencyExchangeRate, setting.ChainDepositBonusTiers = previousType, previousRate, previousTiers
	})
	general.QuotaDisplayType = operation_setting.QuotaDisplayTypeCustom
	general.CustomCurrencyExchangeRate = 82
	setting.ChainDepositBonusTiers = map[int]float64{10000: 0.02, 50000: 0.03, 100000: 0.05}

	// 121.95 USDT is 9,999.90 rubles: under the first tier, no bonus.
	stub.setItems(chainTotal(1, user.Id, "tron", "USDT", 6, "121950000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 60975000, chainDepositQuota(t, db, user.Id))

	// 121.96 more is 10,000.72 rubles: 2% of its quota on top. The tier is
	// read per credit, not on the running total.
	stub.setItems(chainTotal(2, user.Id, "tron", "USDT", 6, "243910000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 60975000+60980000+1219600, chainDepositQuota(t, db, user.Id))

	// 1,220 more is 100,040 rubles: the 5% tier.
	stub.setItems(chainTotal(3, user.Id, "tron", "USDT", 6, "1463910000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 60975000+60980000+1219600+610000000+30500000, chainDepositQuota(t, db, user.Id))

	parts := chainDepositLogParts(t, db, user.Id)
	require.Len(t, parts, 3)
	assert.Equal(t, "Online top-up succeeded, amount added: {{quota}}, payment amount: {{amount}}", parts[0].Key)
	assert.Equal(t, "Online top-up succeeded, amount added: {{quota}} including a bonus of {{bonus}}, payment amount: {{amount}}", parts[1].Key)
	assert.Equal(t, "121.96 USDT (TRON)", parts[1].Params["amount"])
	assert.Equal(t, 3, notices.count("链上充值到账"))
}

func TestChainDepositWalletOptionsRefuseWhatCannotPrice(t *testing.T) {
	tiers, err := setting.ParseChainDepositBonusTiers(`{"10000":0.02,"100000":0.05}`)
	require.NoError(t, err)
	assert.Equal(t, map[int]float64{10000: 0.02, 100000: 0.05}, tiers)
	empty, err := setting.ParseChainDepositBonusTiers(`{}`)
	require.NoError(t, err)
	assert.Empty(t, empty)
	for _, bad := range []string{``, `null`, `[]`, `{"0":0.1}`, `{"1.5":0.1}`, `{"100":0}`, `{"100":1.5}`, `{"abc":0.1}`} {
		_, err := setting.ParseChainDepositBonusTiers(bad)
		assert.Error(t, err, bad)
	}
	options, err := setting.ParseChainDepositAmountOptions(`[500,1000]`)
	require.NoError(t, err)
	assert.Equal(t, []int{500, 1000}, options)
	for _, bad := range []string{``, `{}`, `[0]`, `[-5]`, `[1.5]`} {
		_, err := setting.ParseChainDepositAmountOptions(bad)
		assert.Error(t, err, bad)
	}
}

func TestChainDepositConcurrentPassesCreditOnce(t *testing.T) {
	stub, notices, db := setupChainDeposit(t)
	user := chainDepositTestUser(t, db, "chain_race", common.RoleCommonUser)
	stub.setItems(chainTotal(1, user.Id, "bsc", "USDT", 18, "30000000000000000000"), chainAlert(2, "warning", "gas wallet low"))

	var wg sync.WaitGroup
	for range 6 {
		wg.Go(func() {
			// A busy SQLite may refuse a pass; the next one finishes it.
			_ = RunChainDepositPass(context.Background())
		})
	}
	wg.Wait()
	require.NoError(t, RunChainDepositPass(context.Background()))

	assert.Len(t, chainDepositTopUps(t, db, user.Id), 1)
	assert.Equal(t, 30*500000, chainDepositQuota(t, db, user.Id))
	assert.Equal(t, 1, notices.count("链上充值到账"))
	assert.Equal(t, 1, notices.count("gas wallet low"), "only the pass that moved the cursor sends the alert")

	// A second reader of the same page cannot move the cursor.
	won, err := model.AdvanceChainDepositCursor(0, 7)
	require.NoError(t, err)
	assert.False(t, won)
}

func TestChainDepositRefusesTotalsOutsideTheMainnetTokens(t *testing.T) {
	stub, notices, db := setupChainDeposit(t)
	user := chainDepositTestUser(t, db, "chain_allow_list", common.RoleCommonUser)
	stub.setItems(
		chainTotal(1, user.Id, "bsc", "SHIB", 18, "5000000000000000000"),
		// BSC's USDT has 18 decimals: read at 6 it would be a trillion times more.
		chainTotal(2, user.Id, "bsc", "USDT", 6, "5000000"),
		chainTotal(3, user.Id, "bsc-testnet", "USDT", 18, "5000000000000000000"),
		chainTotal(4, 987654, "bsc", "USDT", 18, "5000000000000000000"),
		chainTotal(5, user.Id, "arbitrum", "USDC.e", 6, "2000000"),
		// TRON's USDT has 6 decimals, and TRON takes no USDC.
		chainTotal(6, user.Id, "tron", "USDT", 18, "5000000000000000000"),
		chainTotal(7, user.Id, "tron", "USDC", 6, "5000000"),
	)
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 5, notices.count("无法处理的累计数据"))
	assert.Equal(t, 1, notices.count("未能入账"), "an unknown user is reported, not retried")
	assert.Equal(t, 2*500000, chainDepositQuota(t, db, user.Id), "USDC.e is credited like USDC")
}

func TestChainDepositRepeatedPassFailuresAlertOnceAndRecover(t *testing.T) {
	_, notices, _ := setupChainDeposit(t)
	chainDepositPassFailures.Store(0)
	t.Cleanup(func() { chainDepositPassFailures.Store(0) })

	for range chainDepositPassAlertAfter - 1 {
		noteChainDepositPass(errors.New("feed seq 7: database is locked"))
	}
	assert.Zero(t, notices.count("入账连续"), "a short outage stays quiet")
	for range 5 {
		noteChainDepositPass(errors.New("feed seq 7: database is locked"))
	}
	assert.Equal(t, 1, notices.count("入账连续"))
	noteChainDepositPass(nil)
	noteChainDepositPass(nil)
	assert.Equal(t, 1, notices.count("已恢复"))
}

func TestChainDepositGatingAndCheck(t *testing.T) {
	stub, _, db := setupChainDeposit(t)
	customer := chainDepositTestUser(t, db, "chain_customer", common.RoleCommonUser)
	admin := chainDepositTestUser(t, db, "chain_admin2", common.RoleAdminUser)

	body := callChainDeposit(RequestChainDepositAddress, customer, "/api/user/chain-deposit/address")
	assert.NotEqual(t, true, body["success"], "administrators only")
	stub.mu.Lock()
	assert.Empty(t, stub.requests, "a refused caller never reaches the service")
	stub.mu.Unlock()

	// "I've sent it" runs one pass that credits what the service found.
	stub.setItems(chainTotal(1, admin.Id, "bsc", "USDT", 18, "3000000000000000000"))
	body = callChainDeposit(RequestChainDepositCheck, admin, "/api/user/chain-deposit/check")
	require.Equal(t, true, body["success"], "%v", body)
	assert.Equal(t, 3*500000, chainDepositQuota(t, db, admin.Id))
	for code, want := range map[int]string{http.StatusNotFound: "No deposit address yet", http.StatusTooManyRequests: "Checked a moment ago"} {
		stub.mu.Lock()
		stub.checkCode = code
		stub.mu.Unlock()
		body = callChainDeposit(RequestChainDepositCheck, admin, "/api/user/chain-deposit/check")
		assert.Contains(t, body["data"], want)
	}

	setting.ChainDepositAdminOnly = false
	body = callChainDeposit(RequestChainDepositAddress, customer, "/api/user/chain-deposit/address")
	assert.Equal(t, true, body["success"], "%v", body)

	// Off means off for everyone, but crediting goes on.
	setting.ChainDepositEnabled = false
	assert.False(t, canUseChainDeposit(common.RoleRootUser))
	stub.setItems(chainTotal(2, customer.Id, "bsc", "USDT", 18, "2000000000000000000"))
	require.NoError(t, RunChainDepositPass(context.Background()))
	assert.Equal(t, 2*500000, chainDepositQuota(t, db, customer.Id))

	setting.ChainDepositEnabled = true
	operation_setting.GetPaymentSetting().ComplianceConfirmed = false
	assert.False(t, canUseChainDeposit(common.RoleRootUser), "no payment method before the compliance terms")
}

func (s *chainDepositStub) setActivity(transfers []map[string]any, totals ...map[string]any) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.transfers, s.totals = transfers, totals
}

func chainTransfer(hash string, token string, decimals int, amount string, confirmed bool) map[string]any {
	network := "bsc"
	if token == "USDT0" {
		network = "arbitrum"
	}
	return map[string]any{"network": network, "token": token, "decimals": decimals, "amount": amount,
		"tx_hash": hash, "seen_at": 1, "confirmed": confirmed}
}

func chainDepositStagesOf(t *testing.T, user *model.User) []map[string]any {
	t.Helper()
	body := callChainDeposit(RequestChainDepositActivity, user, "/api/user/chain-deposit/activity")
	require.Equal(t, true, body["success"], "%v", body)
	var out []map[string]any
	for _, item := range body["data"].(map[string]any)["transfers"].([]any) {
		out = append(out, item.(map[string]any))
	}
	return out
}

func TestChainDepositActivityFollowsATransferToItsCredit(t *testing.T) {
	stub, _, db := setupChainDeposit(t)
	user := chainDepositTestUser(t, db, "chain_activity", common.RoleAdminUser)
	first := "0x" + strings.Repeat("ab", 32)
	second := "0x" + strings.Repeat("cd", 32)

	// Seen, not yet read at its block.
	stub.setActivity([]map[string]any{chainTransfer(first, "USDT", 18, "12500000000000000000", false)})
	stages := chainDepositStagesOf(t, user)
	require.Len(t, stages, 1)
	assert.Equal(t, "confirming", stages[0]["stage"])
	assert.Equal(t, "12.5", stages[0]["amount"])
	assert.Equal(t, "BNB Smart Chain", stages[0]["network_name"])

	// Confirmed: asking for the activity credits it without waiting for the
	// scheduled pass, and answers the credit.
	total := chainTotal(1, user.Id, "bsc", "USDT", 18, "12500000000000000000")
	stub.setItems(total)
	stub.setActivity([]map[string]any{chainTransfer(first, "USDT", 18, "12500000000000000000", true)}, total["total"].(map[string]any))
	stages = chainDepositStagesOf(t, user)
	require.Len(t, stages, 1)
	assert.Equal(t, "credited", stages[0]["stage"])
	assert.InDelta(t, 12.5, stages[0]["credited_usd"], 0.001)

	// Half a dollar more waits for more; the first transfer stays credited.
	stub.setActivity([]map[string]any{
		chainTransfer(second, "USDT", 18, "500000000000000000", true),
		chainTransfer(first, "USDT", 18, "12500000000000000000", true),
	}, chainTotal(2, user.Id, "bsc", "USDT", 18, "13000000000000000000")["total"].(map[string]any))
	stages = chainDepositStagesOf(t, user)
	require.Len(t, stages, 2)
	assert.Equal(t, "waiting", stages[0]["stage"])
	assert.Equal(t, "credited", stages[1]["stage"])
	assert.InDelta(t, 12.5, stages[1]["credited_usd"], 0.001)

	// A confirmed transfer the pass cannot credit yet shows crediting.
	pass := chainDepositActivityPass
	chainDepositActivityPass = func(context.Context) error { return nil }
	t.Cleanup(func() { chainDepositActivityPass = pass })
	stub.setActivity([]map[string]any{chainTransfer(second, "USDT0", 6, "3250000", true)},
		chainTotal(3, user.Id, "arbitrum", "USDT0", 6, "3250000")["total"].(map[string]any))
	stages = chainDepositStagesOf(t, user)
	require.Len(t, stages, 1)
	assert.Equal(t, "crediting", stages[0]["stage"])
	assert.Equal(t, "USDT", stages[0]["token"])
}
