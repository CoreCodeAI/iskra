package main

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const devMnemonic = "test test test test test test test test test test test junk"

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func seedFile(t *testing.T) string {
	p := filepath.Join(t.TempDir(), "seed")
	if err := os.WriteFile(p, []byte(devMnemonic+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestAddressCommand(t *testing.T) {
	var out bytes.Buffer
	err := run(context.Background(), []string{"address", "0", "1"}, env(map[string]string{
		"DEPOSIT_SEED_FILE": seedFile(t),
		"DEPOSIT_ADDRESS0":  "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
	}), &out)
	if err != nil {
		t.Fatal(err)
	}
	want := "0\t0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266\tTWer2Ygk5TEheHp3TPuYeqxmB6SsGZmaL6\n" +
		"1\t0x70997970C51812dc3A010C7d01b50e0d17dc79C8\tTPjjvMwjPoDC32V2dGDYTkLH4E5LAtBZ6C\n"
	if out.String() != want {
		t.Fatalf("got %q", out.String())
	}
}

func TestTronNodes(t *testing.T) {
	if n, err := tronNodes("", false); n != nil || err != nil {
		t.Fatalf("unset: %v %v", n, err)
	}
	if n, err := tronNodes("https://api.trongrid.io, https://tron-rpc.publicnode.com", false); n == nil || err != nil {
		t.Fatalf("two nodes: %v", err)
	}
	for _, bad := range []string{"https://api.trongrid.io", "https://a.io,https://a.io", "http://a.io,https://b.io", "https://a.io,https://b.io,https://c.io"} {
		if _, err := tronNodes(bad, false); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
	if _, err := tronNodes("https://a.io,https://b.io", true); err == nil {
		t.Error("TRON accepted beside testnets")
	}
}

func TestAddressRefusesAnotherSeed(t *testing.T) {
	for name, vars := range map[string]map[string]string{
		"wrong address0": {"DEPOSIT_SEED_FILE": seedFile(t), "DEPOSIT_ADDRESS0": "0x785E935FE3b71847160C2f8a7fac5E4d542AEeA3"},
		"no address0":    {"DEPOSIT_SEED_FILE": seedFile(t)},
		"no seed":        {"DEPOSIT_ADDRESS0": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"},
		"both sources":   {"DEPOSIT_SEED_FILE": seedFile(t), "DEPOSIT_SEED_SECRET": "projects/p/secrets/s", "DEPOSIT_ADDRESS0": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"},
	} {
		var out bytes.Buffer
		if err := run(context.Background(), []string{"address", "0"}, env(vars), &out); err == nil {
			t.Errorf("%s: accepted", name)
		}
		if strings.Contains(out.String(), "0x") {
			t.Errorf("%s: printed %q", name, out.String())
		}
	}
}

func TestAddressRefusesAnOpenSeedFile(t *testing.T) {
	p := seedFile(t)
	if err := os.Chmod(p, 0o644); err != nil {
		t.Fatal(err)
	}
	err := run(context.Background(), []string{"address", "0"}, env(map[string]string{
		"DEPOSIT_SEED_FILE": p, "DEPOSIT_ADDRESS0": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
	}), &bytes.Buffer{})
	if err == nil || !strings.Contains(err.Error(), "chmod 600") {
		t.Fatalf("err = %v", err)
	}
}

// The mnemonic must never reach an error, whatever goes wrong with it.
func TestSeedErrorsNeverQuoteTheMnemonic(t *testing.T) {
	bad := "test test test test test test test test test test test test" // bad checksum
	p := filepath.Join(t.TempDir(), "seed")
	os.WriteFile(p, []byte(bad), 0o600)
	for _, vars := range []map[string]string{
		{"DEPOSIT_SEED_FILE": p, "DEPOSIT_ADDRESS0": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"},
		{"DEPOSIT_SEED_FILE": seedFile(t), "DEPOSIT_ADDRESS0": "0x785E935FE3b71847160C2f8a7fac5E4d542AEeA3"},
	} {
		err := run(context.Background(), []string{"address", "0"}, env(vars), &bytes.Buffer{})
		if err == nil || strings.Contains(err.Error(), "test test") || strings.Contains(err.Error(), "junk") {
			t.Errorf("err = %v", err)
		}
	}
}

func TestAddressRejectsHardenedIndex(t *testing.T) {
	err := run(context.Background(), []string{"address", "2147483648"}, env(map[string]string{
		"DEPOSIT_SEED_FILE": seedFile(t), "DEPOSIT_ADDRESS0": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
	}), &bytes.Buffer{})
	if err == nil {
		t.Fatal("index 2^31 accepted")
	}
}
