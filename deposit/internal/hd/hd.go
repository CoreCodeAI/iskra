// Package hd derives deposit addresses from a BIP-39 mnemonic along BIP-32
// paths m/44'/60'/0'/0/<index>, the path every EVM wallet uses for its
// accounts, and m/44'/195'/0'/0/<index>, TRON's (SLIP-44 coin 195). Only private derivation is implemented: the service holds the
// mnemonic and never needs to derive from an extended public key.
package hd

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/hmac"
	"crypto/pbkdf2"
	"crypto/sha256"
	"crypto/sha512"
	_ "embed"
	"encoding/binary"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

// Hardened is added to an index to derive a hardened child.
const Hardened uint32 = 1 << 31

//go:embed english.txt
var englishList string

var (
	english   = strings.Fields(englishList)
	wordIndex = func() map[string]int {
		m := make(map[string]int, len(english))
		for i, w := range english {
			m[w] = i
		}
		return m
	}()
	curveN = crypto.S256().Params().N
)

// key is a BIP-32 extended private key.
type key struct {
	k     []byte // 32 bytes
	chain []byte // 32 bytes
}

func (x *key) wipe() {
	clear(x.k)
	clear(x.chain)
}

// ValidateMnemonic checks a BIP-39 English mnemonic: its length, that every
// word is in the list, and its checksum. A mnemonic that fails is never used:
// one wrong word derives a different, valid-looking set of addresses.
func ValidateMnemonic(mnemonic []byte) error {
	words := bytes.Fields(mnemonic)
	n := len(words)
	if n < 12 || n > 24 || n%3 != 0 {
		return fmt.Errorf("mnemonic has %d words; want 12, 15, 18, 21 or 24", n)
	}
	// 11 bits per word: entropy bits = n*32/3, checksum bits = n/3.
	bits := new(big.Int)
	for i, w := range words {
		idx, ok := wordIndex[string(w)]
		if !ok {
			return fmt.Errorf("mnemonic word %d is not in the BIP-39 English list", i+1)
		}
		bits.Lsh(bits, 11)
		bits.Or(bits, big.NewInt(int64(idx)))
	}
	csBits := uint(n / 3)
	entBytes := n * 4 / 3
	checksum := new(big.Int).And(bits, new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), csBits), big.NewInt(1)))
	entropy := new(big.Int).Rsh(bits, csBits).FillBytes(make([]byte, entBytes))
	sum := sha256.Sum256(entropy)
	clear(entropy)
	want := uint64(sum[0]) >> (8 - csBits)
	if checksum.Uint64() != want {
		return errors.New("mnemonic checksum does not match")
	}
	return nil
}

// seed is BIP-39's mnemonic-to-seed: PBKDF2-HMAC-SHA512, 2048 rounds, salted
// with "mnemonic" and the passphrase. Words are joined by single spaces. No
// NFKD is applied: valid words are lowercase ASCII, on which NFKD is the
// identity, but a non-ASCII passphrase would differ from other wallets, so
// the service always passes "".
func seed(mnemonic []byte, passphrase string) ([]byte, error) {
	normalized := bytes.Join(bytes.Fields(mnemonic), []byte(" "))
	defer clear(normalized)
	return pbkdf2.Key(sha512.New, string(normalized), []byte("mnemonic"+passphrase), 2048, 64)
}

func master(seed []byte) (*key, error) {
	mac := hmac.New(sha512.New, []byte("Bitcoin seed"))
	mac.Write(seed)
	sum := mac.Sum(nil)
	il := new(big.Int).SetBytes(sum[:32])
	if il.Sign() == 0 || il.Cmp(curveN) >= 0 {
		clear(sum)
		return nil, errors.New("seed yields an invalid master key")
	}
	return &key{k: sum[:32], chain: sum[32:]}, nil
}

func (x *key) child(i uint32) (*key, error) {
	data := make([]byte, 0, 37)
	if i >= Hardened {
		data = append(data, 0)
		data = append(data, x.k...)
	} else {
		priv, err := crypto.ToECDSA(x.k)
		if err != nil {
			return nil, err
		}
		data = append(data, crypto.CompressPubkey(&priv.PublicKey)...)
	}
	data = binary.BigEndian.AppendUint32(data, i)
	mac := hmac.New(sha512.New, x.chain)
	mac.Write(data)
	clear(data)
	sum := mac.Sum(nil)
	il := new(big.Int).SetBytes(sum[:32])
	if il.Cmp(curveN) >= 0 {
		clear(sum)
		return nil, fmt.Errorf("index %d yields an invalid child key", i)
	}
	k := il.Add(il, new(big.Int).SetBytes(x.k))
	k.Mod(k, curveN)
	if k.Sign() == 0 {
		clear(sum)
		return nil, fmt.Errorf("index %d yields an invalid child key", i)
	}
	child := &key{k: k.FillBytes(make([]byte, 32)), chain: append([]byte(nil), sum[32:]...)}
	clear(sum)
	return child, nil
}

func (x *key) path(indexes ...uint32) (*key, error) {
	cur := x
	for n, i := range indexes {
		next, err := cur.child(i)
		if n > 0 {
			cur.wipe()
		}
		if err != nil {
			return nil, err
		}
		cur = next
	}
	return cur, nil
}

// Deriver holds the extended keys at m/44'/60'/0'/0 and m/44'/195'/0'/0 and
// derives the account at /<index> below each. The mnemonic and seed are not
// kept.
//
// Clearing is best effort: the byte slices this package owns are zeroed, but
// Go copies key material into strings, big.Ints, hash states and
// ecdsa.PrivateKey values it cannot zero. Keeping secrets out of core dumps
// and swap is the process's and the machine's job.
type Deriver struct {
	account *key
	tron    *key
}

// NewDeriver validates the mnemonic and keeps only m/44'/60'/0'/0 and
// m/44'/195'/0'/0. The caller should clear the mnemonic afterwards.
func NewDeriver(mnemonic []byte) (*Deriver, error) {
	if err := ValidateMnemonic(mnemonic); err != nil {
		return nil, err
	}
	s, err := seed(mnemonic, "")
	if err != nil {
		return nil, err
	}
	defer clear(s)
	m, err := master(s)
	if err != nil {
		return nil, err
	}
	defer m.wipe()
	account, err := m.path(44+Hardened, 60+Hardened, 0+Hardened, 0)
	if err != nil {
		return nil, err
	}
	tron, err := m.path(44+Hardened, 195+Hardened, 0+Hardened, 0)
	if err != nil {
		account.wipe()
		return nil, err
	}
	return &Deriver{account: account, tron: tron}, nil
}

// Close zeroes the extended key; the Deriver derives nothing afterwards.
func (d *Deriver) Close() {
	if d.account != nil {
		d.account.wipe()
		d.account = nil
	}
	if d.tron != nil {
		d.tron.wipe()
		d.tron = nil
	}
}

// PrivateKey returns the key at m/44'/60'/0'/0/<index>. Indexes at or above
// 2^31 are refused: a hardened child is not an account any wallet derives.
func (d *Deriver) PrivateKey(index uint32) (*ecdsa.PrivateKey, error) {
	if index >= Hardened {
		return nil, fmt.Errorf("index %d is not below 2^31", index)
	}
	if d.account == nil {
		return nil, errors.New("deriver is closed")
	}
	c, err := d.account.child(index)
	if err != nil {
		return nil, err
	}
	defer c.wipe()
	return crypto.ToECDSA(c.k)
}

// Address returns the EVM address at m/44'/60'/0'/0/<index>.
func (d *Deriver) Address(index uint32) (common.Address, error) {
	priv, err := d.PrivateKey(index)
	if err != nil {
		return common.Address{}, err
	}
	return crypto.PubkeyToAddress(priv.PublicKey), nil
}

// TronAccount returns the 20-byte account hash at m/44'/195'/0'/0/<index>;
// tron.Encode makes it a TRON address. Only the address is derived: TRON
// deposits are never swept, so their keys are never needed.
func (d *Deriver) TronAccount(index uint32) (common.Address, error) {
	if index >= Hardened {
		return common.Address{}, fmt.Errorf("index %d is not below 2^31", index)
	}
	if d.tron == nil {
		return common.Address{}, errors.New("deriver is closed")
	}
	c, err := d.tron.child(index)
	if err != nil {
		return common.Address{}, err
	}
	defer c.wipe()
	priv, err := crypto.ToECDSA(c.k)
	if err != nil {
		return common.Address{}, err
	}
	return crypto.PubkeyToAddress(priv.PublicKey), nil
}
