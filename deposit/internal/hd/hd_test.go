package hd

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/CoreCodeAI/iskra/deposit/internal/tron"
)

func mustHex(t *testing.T, s string) []byte {
	t.Helper()
	b, err := hex.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// The SHA-256 of bitcoin/bips bip-0039/english.txt.
func TestWordlist(t *testing.T) {
	sum := sha256.Sum256([]byte(englishList))
	if got := hex.EncodeToString(sum[:]); got != "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda" {
		t.Fatalf("english.txt sha256 %s", got)
	}
	if len(english) != 2048 {
		t.Fatalf("wordlist has %d words", len(english))
	}
}

// testdata/cast.tsv holds addresses Foundry's cast derived from mnemonics of
// every allowed length, at indexes up to 2^31-1.
func TestAgainstCast(t *testing.T) {
	f, err := os.Open("testdata/cast.tsv")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	lengths := map[int]bool{}
	n := 0
	for s := bufio.NewScanner(f); s.Scan(); {
		line := s.Text()
		if strings.HasPrefix(line, "#") {
			continue
		}
		p := strings.Split(line, "\t")
		d, err := NewDeriver([]byte(p[0]))
		if err != nil {
			t.Fatalf("%d words: %v", len(strings.Fields(p[0])), err)
		}
		i, err := strconv.ParseUint(p[1], 10, 32)
		if err != nil {
			t.Fatal(err)
		}
		a, err := d.Address(uint32(i))
		if err != nil {
			t.Fatal(err)
		}
		if a.Hex() != p[2] {
			t.Errorf("%d words, index %d: %s, cast %s", len(strings.Fields(p[0])), i, a.Hex(), p[2])
		}
		lengths[len(strings.Fields(p[0]))] = true
		n++
	}
	for _, w := range []int{12, 15, 18, 21, 24} {
		if !lengths[w] {
			t.Errorf("no %d-word mnemonic in the fixture", w)
		}
	}
	if n < 20 {
		t.Errorf("only %d fixture rows", n)
	}
}

func TestValidateMnemonic(t *testing.T) {
	valid := []string{
		"abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
		"zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong",
		strings.Repeat("zoo ", 23) + "vote",
		"test test test test test test test test test test test junk",
	}
	for _, m := range valid {
		if err := ValidateMnemonic([]byte(m)); err != nil {
			t.Errorf("%q: %v", m, err)
		}
	}
	invalid := map[string]string{
		"checksum":   strings.TrimSpace(strings.Repeat("abandon ", 12)),
		"checksum24": strings.Repeat("zoo ", 23) + "zoo",
		"unknown":    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abuot",
		"length":     "abandon abandon abandon about",
		"case":       "Abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
	}
	for name, m := range invalid {
		if err := ValidateMnemonic([]byte(m)); err == nil {
			t.Errorf("%s: %q accepted", name, m)
		}
	}
}

// BIP-39's published vector with passphrase "TREZOR".
func TestSeed(t *testing.T) {
	s, err := seed([]byte("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"), "TREZOR")
	if err != nil {
		t.Fatal(err)
	}
	want := "c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04"
	if got := hex.EncodeToString(s); got != want {
		t.Fatalf("seed %s, want %s", got, want)
	}
}

// BIP-32 test vector 1, covering a hardened and a normal child.
func TestBIP32Vector1(t *testing.T) {
	m, err := master(mustHex(t, "000102030405060708090a0b0c0d0e0f"))
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		path       []uint32
		key, chain string
	}{
		{nil, "e8f32e723decf4051aefac8e2c93c9c5b214313817cdb01a1494b917c8436b35", "873dff81c02f525623fd1fe5167eac3a55a049de3d314bb42ee227ffed37d508"},
		{[]uint32{0 + Hardened}, "edb2e14f9ee77d26dd93b4ecede8d16ed408ce149b6cd80b0715a2d911a0afea", "47fdacbd0f1097043b78c63c20c34ef4ed9a111d980047ad16282c7ae6236141"},
		{[]uint32{0 + Hardened, 1}, "3c6cb8d0f6a264c91ea8b5030fadaa8e538b020f0a387421a12de9319dc93368", "2a7857631386ba23dacac34180dd1983734e444fdbf774041578e9b6adb37c19"},
	}
	for _, c := range cases {
		k := m
		if len(c.path) > 0 {
			// path() wipes intermediates but never its receiver.
			if k, err = m.path(c.path...); err != nil {
				t.Fatal(err)
			}
		}
		if got := hex.EncodeToString(k.k); got != c.key {
			t.Errorf("%v key %s, want %s", c.path, got, c.key)
		}
		if got := hex.EncodeToString(k.chain); got != c.chain {
			t.Errorf("%v chain %s, want %s", c.path, got, c.chain)
		}
	}
}

// The development mnemonic Hardhat and Foundry ship; its first accounts are
// printed by every local node.
func TestAddresses(t *testing.T) {
	d, err := NewDeriver([]byte("test test test test test test test test test test test junk"))
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
		"0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
	}
	for i, w := range want {
		a, err := d.Address(uint32(i))
		if err != nil {
			t.Fatal(err)
		}
		if a.Hex() != w {
			t.Errorf("index %d: %s, want %s", i, a.Hex(), w)
		}
	}
	if _, err := d.Address(Hardened); err == nil {
		t.Error("a hardened index was accepted")
	}
	d.Close()
	if _, err := d.Address(0); err == nil {
		t.Error("a closed deriver derived")
	}
}

// TRON accounts at m/44'/195'/0'/0/<index>, as TronWeb 6
// (TronWeb.fromMnemonic) derives them.
func TestTronAccounts(t *testing.T) {
	for _, c := range []struct {
		mnemonic string
		want     map[uint32]string
	}{
		{"test test test test test test test test test test test junk", map[uint32]string{
			0: "TWer2Ygk5TEheHp3TPuYeqxmB6SsGZmaL6", 1: "TPjjvMwjPoDC32V2dGDYTkLH4E5LAtBZ6C", 42: "TNEFJVzpMyfh7nNwFWpc25U46DDUSjPcb9"}},
		{"abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", map[uint32]string{
			0: "TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH", 1: "TSeJkUh4Qv67VNFwY8LaAxERygNdy6NQZK", 42: "TEnzFm6jmsVnizS7RSuBr7H6zzn4e7H7Pb"}},
	} {
		d, err := NewDeriver([]byte(c.mnemonic))
		if err != nil {
			t.Fatal(err)
		}
		for i, w := range c.want {
			a, err := d.TronAccount(i)
			if err != nil {
				t.Fatal(err)
			}
			if got := tron.Encode(a); got != w {
				t.Errorf("index %d: %s, want %s", i, got, w)
			}
		}
		if _, err := d.TronAccount(Hardened); err == nil {
			t.Error("a hardened index was accepted")
		}
		d.Close()
		if _, err := d.TronAccount(0); err == nil {
			t.Error("a closed deriver derived")
		}
	}
}

func TestNewDeriverRejectsBadMnemonic(t *testing.T) {
	if _, err := NewDeriver([]byte(strings.TrimSpace(strings.Repeat("abandon ", 12)))); err == nil {
		t.Fatal("accepted a mnemonic with a bad checksum")
	}
}
