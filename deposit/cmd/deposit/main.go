// Command deposit is the deposit-address service: it watches the issued
// addresses, keeps the totals the app credits from, and sweeps into the
// treasury. Its other commands derive addresses and read confirmed balances
// by hand. address prints each index's EVM address, then its TRON one.
//
//	deposit serve
//	deposit address <index>...
//	deposit balances [-rpc URL] <network> <address>...
//	deposit version
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/hd"
	"github.com/CoreCodeAI/iskra/deposit/internal/secret"
	"github.com/CoreCodeAI/iskra/deposit/internal/tron"
	"github.com/ethereum/go-ethereum/common"
)

// Version is set at build time.
var Version = "dev"

func main() {
	hardenProcess()
	if err := run(context.Background(), os.Args[1:], os.Getenv, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "deposit:", err)
		os.Exit(1)
	}
}

const usage = `usage:
  deposit serve
  deposit address <index>...
  deposit balances [-rpc URL] <network> <address>...
  deposit version`

func run(ctx context.Context, args []string, getenv func(string) string, out io.Writer) error {
	if len(args) == 0 {
		return errors.New(usage)
	}
	if args[0] == "serve" {
		return serve(ctx, getenv)
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	switch args[0] {
	case "address":
		return addresses(ctx, args[1:], getenv, out)
	case "balances":
		return balances(ctx, args[1:], getenv, out)
	case "version":
		fmt.Fprintln(out, Version)
		return nil
	default:
		return errors.New(usage)
	}
}

// loadDeriver reads the mnemonic from Secret Manager, or from a file for
// local work, and refuses it unless index 0 derives DEPOSIT_ADDRESS0: every
// issued address depends on the seed never changing.
func loadDeriver(ctx context.Context, getenv func(string) string) (*hd.Deriver, error) {
	var mnemonic []byte
	var err error
	switch name, file := getenv("DEPOSIT_SEED_SECRET"), getenv("DEPOSIT_SEED_FILE"); {
	case name != "" && file != "":
		return nil, errors.New("set DEPOSIT_SEED_SECRET or DEPOSIT_SEED_FILE, not both")
	case name != "":
		mnemonic, err = secret.Access(ctx, name)
	case file != "":
		var info os.FileInfo
		if info, err = os.Stat(file); err == nil && info.Mode().Perm()&0o077 != 0 {
			return nil, fmt.Errorf("DEPOSIT_SEED_FILE is readable by others (%v); chmod 600 it", info.Mode().Perm())
		}
		if err == nil {
			mnemonic, err = os.ReadFile(file)
		}
	default:
		return nil, errors.New("DEPOSIT_SEED_SECRET or DEPOSIT_SEED_FILE is required")
	}
	if err != nil {
		return nil, err
	}
	d, err := hd.NewDeriver(mnemonic)
	clear(mnemonic)
	if err != nil {
		return nil, err
	}
	want := getenv("DEPOSIT_ADDRESS0")
	if !common.IsHexAddress(want) {
		return nil, errors.New("DEPOSIT_ADDRESS0 must be the address the seed derives at index 0")
	}
	got, err := d.Address(0)
	if err != nil {
		d.Close()
		return nil, err
	}
	if got != common.HexToAddress(want) {
		d.Close()
		return nil, fmt.Errorf("the seed derives %s at index 0, not DEPOSIT_ADDRESS0 %s; refusing a different seed", got.Hex(), want)
	}
	return d, nil
}

func addresses(ctx context.Context, args []string, getenv func(string) string, out io.Writer) error {
	if len(args) == 0 {
		return errors.New("usage: deposit address <index>...")
	}
	indexes := make([]uint32, len(args))
	for i, a := range args {
		n, err := strconv.ParseUint(a, 10, 31)
		if err != nil {
			return fmt.Errorf("index %q is not a number below 2^31", a)
		}
		indexes[i] = uint32(n)
	}
	d, err := loadDeriver(ctx, getenv)
	if err != nil {
		return err
	}
	defer d.Close()
	for _, i := range indexes {
		a, err := d.Address(i)
		if err != nil {
			return err
		}
		t, err := d.TronAccount(i)
		if err != nil {
			return err
		}
		fmt.Fprintf(out, "%d\t%s\t%s\n", i, a.Hex(), tron.Encode(t))
	}
	return nil
}

func balances(ctx context.Context, args []string, getenv func(string) string, out io.Writer) error {
	fs := flag.NewFlagSet("balances", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	// A URL on the command line is visible in ps and shell history: pass
	// only public nodes here, never one that carries a key.
	endpoint := fs.String("rpc", "", "a keyless JSON-RPC URL; without it, Alchemy with the key in DEPOSIT_ALCHEMY_KEY_SECRET")
	if err := fs.Parse(args); err != nil || fs.NArg() < 2 {
		return errors.New("usage: deposit balances [-rpc URL] <network> <address>...")
	}
	network, err := chain.Lookup(fs.Arg(0))
	if err != nil {
		return err
	}
	var addrs []common.Address
	for _, a := range fs.Args()[1:] {
		if !common.IsHexAddress(a) {
			return fmt.Errorf("%q is not an address", a)
		}
		addrs = append(addrs, common.HexToAddress(a))
	}
	url := *endpoint
	if url == "" {
		name := getenv("DEPOSIT_ALCHEMY_KEY_SECRET")
		if name == "" {
			return errors.New("pass -rpc or set DEPOSIT_ALCHEMY_KEY_SECRET")
		}
		key, err := secret.Access(ctx, name)
		if err != nil {
			return err
		}
		url = network.AlchemyURL(strings.TrimSpace(string(key)))
	}
	client, err := chain.NewClient(url)
	if err != nil {
		return err
	}
	reader, err := chain.NewReader(ctx, client, network)
	if err != nil {
		return err
	}
	block, err := reader.ConfirmedBlock(ctx)
	if err != nil {
		return err
	}
	got, err := reader.Balances(ctx, block, addrs)
	if err != nil {
		return err
	}
	tag := network.Confirmed
	if network.Behind > 0 {
		tag = fmt.Sprintf("%s-%d", tag, network.Behind)
	}
	fmt.Fprintf(out, "%s %s block %d %s\n", network.Name, tag, block.Number, block.Hash.Hex())
	for _, b := range got {
		fmt.Fprintf(out, "%s\t%s\t%s\n", b.Address.Hex(), b.Token.Symbol, chain.FormatUnits(b.Amount, b.Token.Decimals))
	}
	return nil
}
