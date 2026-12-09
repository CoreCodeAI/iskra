// Package chain lists the networks and tokens the service accepts, and reads
// token balances at a confirmed block.
package chain

import (
	"fmt"
	"math/big"
	"sort"

	"github.com/ethereum/go-ethereum/common"
)

// Treasury receives every sweep. It is committed here, not configured, so
// nothing on the machine can redirect swept coins; changing it is a release.
var Treasury = common.HexToAddress("0xB1b68E8a03950Fb22205CC9Fcc7B08cE29253739")

// Multicall3 is deployed at the same address on every chain listed here.
var Multicall3 = common.HexToAddress("0xcA11bde05977b3631167028862bE2a173976CA11")

// Token is one accepted coin, identified by its contract, never its symbol.
type Token struct {
	Symbol   string
	Contract common.Address
	Decimals uint8
	// Shown tokens are offered in the console; a hidden one is credited
	// only so a customer who sends it by mistake is not stranded.
	Shown bool
}

// Network is one chain and the tokens accepted on it.
type Network struct {
	Name    string
	ChainID uint64
	// Confirmed is the block tag balances are read at: a deposit counts
	// only once this tag has passed its block.
	Confirmed string
	// Behind steps the read that many blocks back from the Confirmed tag.
	// Arbitrum reads near its head rather than at "safe", which trails it
	// by 10 to 15 minutes; the step leaves a node behind its peers seconds
	// to serve the same block.
	Behind uint64
	// Alchemy is the network's subdomain in https://<it>.g.alchemy.com/v2/<key>.
	Alchemy string
	// Notify is the network's name in Alchemy's webhook API.
	Notify string
	// Public is a keyless node run by the chain's own team. It confirms
	// every balance, nonce and receipt Alchemy returns before anything is
	// credited, so one provider that lies cannot credit.
	Public string
	// Display is the chain's name shown to customers.
	Display string
	// GasFloor is the gas wallet balance, in wei, below which the service
	// alerts.
	GasFloor *big.Int
	// MaxTopup caps one gas top-up, in wei, about 50 times a normal sweep's
	// gas: a wrong price or estimate is refused rather than sent to an
	// address nothing sweeps native coin from.
	MaxTopup *big.Int
	// PricePad is the percentage a sweep's fee cap sits above eth_gasPrice.
	// Arbitrum charges the base fee, not the cap, and refuses a legacy price
	// below a base fee that has just risen; BSC charges the price itself.
	PricePad int64
	Testnet  bool
	Tokens   []Token
}

var networks = map[string]Network{
	"bsc": {
		Name: "bsc", ChainID: 56, Confirmed: "finalized", Alchemy: "bnb-mainnet", Notify: "BNB_MAINNET",
		Public: "https://bsc-dataseed.bnbchain.org", Display: "BNB Smart Chain", GasFloor: milli(5), MaxTopup: micro(200), PricePad: 100,
		Tokens: []Token{
			// Binance-Peg coins, issued by Binance.
			{"USDT", common.HexToAddress("0x55d398326f99059fF775485246999027B3197955"), 18, true},
			{"USDC", common.HexToAddress("0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d"), 18, true},
		},
	},
	"arbitrum": {
		Name: "arbitrum", ChainID: 42161, Confirmed: "latest", Behind: 20, Alchemy: "arb-mainnet", Notify: "ARB_MAINNET",
		Public: "https://arb1.arbitrum.io/rpc", Display: "Arbitrum One", GasFloor: milli(2), MaxTopup: micro(100), PricePad: 125,
		Tokens: []Token{
			{"USDT0", common.HexToAddress("0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9"), 6, true},
			{"USDC", common.HexToAddress("0xaf88d065e77c8cC2239327C5EDb3A432268e5831"), 6, true},
			{"USDC.e", common.HexToAddress("0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8"), 6, false},
		},
	},
	// Testnet tokens are the ones their faucets hand out: Binance's test
	// USDT and USDC, and Circle's test USDC.
	"bsc-testnet": {
		Name: "bsc-testnet", ChainID: 97, Confirmed: "finalized", Alchemy: "bnb-testnet", Notify: "BNB_TESTNET",
		Public: "https://data-seed-prebsc-1-s1.bnbchain.org:8545", Display: "BNB Smart Chain Testnet", GasFloor: milli(5), MaxTopup: micro(200), PricePad: 100, Testnet: true,
		Tokens: []Token{
			{"USDT", common.HexToAddress("0x337610d27c682E347C9cD60BD4b3b107C9d34dDd"), 18, true},
			{"USDC", common.HexToAddress("0x64544969ed7EBf5f083679233325356EbE738930"), 18, true},
		},
	},
	"arbitrum-sepolia": {
		Name: "arbitrum-sepolia", ChainID: 421614, Confirmed: "latest", Behind: 20, Alchemy: "arb-sepolia", Notify: "ARB_SEPOLIA",
		Public: "https://sepolia-rollup.arbitrum.io/rpc", Display: "Arbitrum Sepolia", GasFloor: milli(2), MaxTopup: micro(100), PricePad: 125, Testnet: true,
		Tokens: []Token{
			{"USDC", common.HexToAddress("0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d"), 6, true},
		},
	},
}

// Lookup returns the named network.
func Lookup(name string) (Network, error) {
	n, ok := networks[name]
	if !ok {
		return Network{}, fmt.Errorf("unknown network %q; known: %v", name, Names())
	}
	return n, nil
}

// Names lists the known networks.
func Names() []string {
	names := make([]string, 0, len(networks))
	for n := range networks {
		names = append(names, n)
	}
	sort.Strings(names)
	return names
}

// AlchemyURL is the network's Alchemy JSON-RPC endpoint for an API key.
func (n Network) AlchemyURL(apiKey string) string {
	return "https://" + n.Alchemy + ".g.alchemy.com/v2/" + apiKey
}

// micro is n millionths of the native coin, in wei.
func micro(n int64) *big.Int { return new(big.Int).Mul(big.NewInt(n), big.NewInt(1e12)) }

// milli is n thousandths of the native coin, in wei.
func milli(n int64) *big.Int { return new(big.Int).Mul(big.NewInt(n), big.NewInt(1e15)) }

// Unit is one whole token in base units: 10^decimals.
func (t Token) Unit() *big.Int {
	return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(t.Decimals)), nil)
}

// TokenBySymbol returns the network's token with that symbol.
func (n Network) TokenBySymbol(symbol string) (Token, bool) {
	for _, t := range n.Tokens {
		if t.Symbol == symbol {
			return t, true
		}
	}
	return Token{}, false
}

// TokenByContract returns the network's token at that contract.
func (n Network) TokenByContract(contract common.Address) (Token, bool) {
	for _, t := range n.Tokens {
		if t.Contract == contract {
			return t, true
		}
	}
	return Token{}, false
}
