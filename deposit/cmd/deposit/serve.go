package main

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/alchemy"
	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/secret"
	"github.com/CoreCodeAI/iskra/deposit/internal/service"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/CoreCodeAI/iskra/deposit/internal/tron"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

// serve runs the service. Every secret comes from Secret Manager by name:
//
//	DEPOSIT_SEED_SECRET, DEPOSIT_ADDRESS0     the seed, and the address it must derive at index 0
//	DEPOSIT_GAS_KEY_SECRET, DEPOSIT_GAS_ADDRESS  the gas wallet's key, and its address
//	DEPOSIT_ALCHEMY_KEY_SECRET                 Alchemy's API key
//	DEPOSIT_ALCHEMY_AUTH_SECRET                Alchemy's webhook auth token (unset: webhooks left alone)
//	DEPOSIT_HMAC_SECRET                        the key the app signs with
//	DEPOSIT_NETWORKS                           comma-separated, e.g. bsc,arbitrum
//	DEPOSIT_DB                                 the SQLite file
//	DEPOSIT_HOOK_URL                           the public webhook URL, to which the network's name is appended
//	DEPOSIT_API_ADDR, DEPOSIT_WEBHOOK_ADDR     listen addresses (default :8081 and :8080)
//	DEPOSIT_SWEEP                              "off" stops sweeping; anything else sweeps
//	DEPOSIT_TRON_NODES                         two https TRON nodes, main then check (unset: no TRON)
func serve(ctx context.Context, getenv func(string) string) error {
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	ctx, stop := signal.NotifyContext(ctx, syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	start, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	deriver, err := loadDeriver(start, getenv)
	if err != nil {
		return err
	}
	defer deriver.Close()
	gasKey, err := loadGasKey(start, getenv)
	if err != nil {
		return err
	}
	hmacKey, err := secretNamed(start, getenv, "DEPOSIT_HMAC_SECRET")
	if err != nil {
		return err
	}
	if len(hmacKey) < 32 {
		return errors.New("the HMAC key is shorter than 32 bytes")
	}
	apiKey, err := secretNamed(start, getenv, "DEPOSIT_ALCHEMY_KEY_SECRET")
	if err != nil {
		return err
	}
	var notify *alchemy.Notify
	hookURL := getenv("DEPOSIT_HOOK_URL")
	if getenv("DEPOSIT_ALCHEMY_AUTH_SECRET") != "" {
		token, err := secretNamed(start, getenv, "DEPOSIT_ALCHEMY_AUTH_SECRET")
		if err != nil {
			return err
		}
		if !strings.HasPrefix(hookURL, "https://") || !strings.HasSuffix(hookURL, "/") {
			return errors.New("DEPOSIT_HOOK_URL must be an https URL ending in /")
		}
		notify = alchemy.New(string(token))
	}

	var nets []*service.Net
	for _, name := range strings.Split(getenv("DEPOSIT_NETWORKS"), ",") {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		n, err := chain.Lookup(name)
		if err != nil {
			return err
		}
		main, err := reader(start, n.AlchemyURL(string(apiKey)), n)
		if err != nil {
			return fmt.Errorf("%s through Alchemy: %w", name, err)
		}
		check, err := reader(start, n.Public, n)
		if err != nil {
			return fmt.Errorf("%s through %s: %w", name, n.Public, err)
		}
		nets = append(nets, &service.Net{N: n, Main: main, Check: check})
	}
	if len(nets) == 0 {
		return errors.New("DEPOSIT_NETWORKS names no network")
	}
	testnet := nets[0].N.Testnet
	for _, n := range nets {
		if n.N.Testnet != testnet {
			return errors.New("DEPOSIT_NETWORKS mixes mainnets and testnets; one database holds one kind")
		}
	}

	tronNet, err := tronNodes(getenv("DEPOSIT_TRON_NODES"), testnet)
	if err != nil {
		return err
	}

	path := getenv("DEPOSIT_DB")
	if path == "" {
		return errors.New("DEPOSIT_DB is required")
	}
	db, err := store.Open(path)
	if err != nil {
		return err
	}
	defer db.Close()

	svc := service.New(service.Config{
		Store: db, Keys: deriver, GasKey: gasKey, Nets: nets, Tron: tronNet, HMACKey: hmacKey,
		Notify: notify, HookURL: hookURL, Sweep: getenv("DEPOSIT_SWEEP") != "off", Log: log,
		BackupDir: filepath.Join(filepath.Dir(path), "backups"),
	})
	servers := []*http.Server{
		{Addr: or(getenv("DEPOSIT_API_ADDR"), ":8081"), Handler: svc.APIHandler(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: time.Minute},
		{Addr: or(getenv("DEPOSIT_WEBHOOK_ADDR"), ":8080"), Handler: svc.WebhookHandler(), ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 30 * time.Second},
	}
	errs := make(chan error, len(servers))
	for _, srv := range servers {
		ln, err := net.Listen("tcp", srv.Addr)
		if err != nil {
			return err
		}
		go func() { errs <- srv.Serve(ln) }()
	}
	log.Info("serving", "version", Version, "networks", getenv("DEPOSIT_NETWORKS"), "treasury", chain.Treasury.Hex(),
		"gas_wallet", crypto.PubkeyToAddress(gasKey.PublicKey).Hex(), "sweep", getenv("DEPOSIT_SWEEP") != "off", "webhooks", notify != nil, "tron", tronNet != nil)
	done := make(chan struct{})
	go func() { svc.Run(ctx); close(done) }()
	select {
	case <-ctx.Done():
	case err := <-errs:
		log.Error("listener stopped", "err", err)
		stop()
	}
	shut, cancelShut := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancelShut()
	for _, srv := range servers {
		srv.Shutdown(shut)
	}
	<-done
	return nil
}

// tronNodes is TRON on the two node URLs in v, "main,check"; empty v is no
// TRON. TRON is read on mainnet only.
func tronNodes(v string, testnet bool) (*service.TronNet, error) {
	if strings.TrimSpace(v) == "" {
		return nil, nil
	}
	if testnet {
		return nil, errors.New("DEPOSIT_TRON_NODES is for mainnet; the networks are testnets")
	}
	urls := strings.Split(v, ",")
	if len(urls) != 2 {
		return nil, errors.New("DEPOSIT_TRON_NODES must name two nodes: main,check")
	}
	main, err := tron.NewClient(strings.TrimSpace(urls[0]))
	if err != nil {
		return nil, err
	}
	check, err := tron.NewClient(strings.TrimSpace(urls[1]))
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(urls[0]) == strings.TrimSpace(urls[1]) {
		return nil, errors.New("DEPOSIT_TRON_NODES names one node twice")
	}
	return &service.TronNet{Main: main, Check: check}, nil
}

func or(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

// reader connects to a node, retrying for a few minutes: a public node that
// is briefly down at start should delay the service, not crash-loop it.
func reader(ctx context.Context, url string, n chain.Network) (*chain.Reader, error) {
	c, err := chain.NewClient(url)
	if err != nil {
		return nil, err
	}
	for attempt := 1; ; attempt++ {
		r, err := chain.NewReader(ctx, c, n)
		if err == nil || attempt == 12 {
			return r, err
		}
		slog.Warn("node not ready; retrying", "network", n.Name, "attempt", attempt, "err", err)
		select {
		case <-ctx.Done():
			return nil, err
		case <-time.After(15 * time.Second):
		}
	}
}

func secretNamed(ctx context.Context, getenv func(string) string, env string) ([]byte, error) {
	name := getenv(env)
	if name == "" {
		return nil, fmt.Errorf("%s is required", env)
	}
	v, err := secret.Access(ctx, name)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", env, err)
	}
	return []byte(strings.TrimSpace(string(v))), nil
}

// loadGasKey reads the gas wallet's key and refuses it unless it is the
// key of DEPOSIT_GAS_ADDRESS.
func loadGasKey(ctx context.Context, getenv func(string) string) (*ecdsa.PrivateKey, error) {
	raw, err := secretNamed(ctx, getenv, "DEPOSIT_GAS_KEY_SECRET")
	if err != nil {
		return nil, err
	}
	key, err := crypto.HexToECDSA(strings.TrimPrefix(string(raw), "0x"))
	clear(raw)
	if err != nil {
		return nil, errors.New("the gas key is not a hex private key")
	}
	want := getenv("DEPOSIT_GAS_ADDRESS")
	if !common.IsHexAddress(want) || crypto.PubkeyToAddress(key.PublicKey) != common.HexToAddress(want) {
		return nil, errors.New("the gas key is not the key of DEPOSIT_GAS_ADDRESS")
	}
	return key, nil
}
