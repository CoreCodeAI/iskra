package chain

import (
	"encoding/hex"
	"math/big"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/rlp"
)

// The example transaction in EIP-155 itself.
func TestSignEIP155Vector(t *testing.T) {
	key, err := crypto.HexToECDSA("4646464646464646464646464646464646464646464646464646464646464646")
	if err != nil {
		t.Fatal(err)
	}
	tx := LegacyTx{
		Nonce:    9,
		GasPrice: big.NewInt(20e9),
		Gas:      21000,
		To:       common.HexToAddress("0x3535353535353535353535353535353535353535"),
		Value:    big.NewInt(1e18),
	}
	raw, hash, err := tx.Sign(1, key)
	if err != nil {
		t.Fatal(err)
	}
	want := "f86c098504a817c800825208943535353535353535353535353535353535353535880de0b6b3a76400008025a028ef61340bd939bc2195fe537567866003e1a15d3c71ff63e1590620aa636276a067cbe9d8997f761aecb703304b3800ccf555c9f3dc64214b297fb1966a3b6d83"
	if got := hex.EncodeToString(raw); got != want {
		t.Fatalf("raw\n got %s\nwant %s", got, want)
	}
	if hash != crypto.Keccak256Hash(raw) {
		t.Fatal("hash is not keccak of the raw transaction")
	}
}

// A high chain id puts v past one byte; the signature must still recover
// the signer.
func TestSignRecoversOnArbitrum(t *testing.T) {
	key, _ := crypto.GenerateKey()
	tx := LegacyTx{Nonce: 3, GasPrice: big.NewInt(10_000_000), Gas: 60000,
		To:   common.HexToAddress("0xaf88d065e77c8cC2239327C5EDb3A432268e5831"),
		Data: TransferData(Treasury, big.NewInt(5_000_000))}
	raw, _, err := tx.Sign(42161, key)
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Nonce    uint64
		GasPrice *big.Int
		Gas      uint64
		To       common.Address
		Value    *big.Int
		Data     []byte
		V, R, S  *big.Int
	}
	if err := rlp.DecodeBytes(raw, &f); err != nil {
		t.Fatal(err)
	}
	unsigned, _ := rlp.EncodeToBytes([]any{f.Nonce, f.GasPrice, f.Gas, f.To, f.Value, f.Data, big.NewInt(42161), uint(0), uint(0)})
	recid := new(big.Int).Sub(f.V, big.NewInt(42161*2+35)).Uint64()
	sig := append(append(common.LeftPadBytes(f.R.Bytes(), 32), common.LeftPadBytes(f.S.Bytes(), 32)...), byte(recid))
	pub, err := crypto.SigToPub(crypto.Keccak256(unsigned), sig)
	if err != nil {
		t.Fatal(err)
	}
	if crypto.PubkeyToAddress(*pub) != crypto.PubkeyToAddress(key.PublicKey) {
		t.Fatal("signature does not recover the signer")
	}
}

func TestTransferData(t *testing.T) {
	got := hex.EncodeToString(TransferData(Treasury, big.NewInt(1)))
	want := "a9059cbb" + "000000000000000000000000b1b68e8a03950fb22205cc9fcc7b08ce29253739" +
		"0000000000000000000000000000000000000000000000000000000000000001"
	if got != want {
		t.Fatalf("got %s", got)
	}
}

func TestTreasuryIsCommitted(t *testing.T) {
	if Treasury.Hex() != "0xB1b68E8a03950Fb22205CC9Fcc7B08cE29253739" {
		t.Fatalf("treasury changed to %s", Treasury.Hex())
	}
}
