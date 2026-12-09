package setting

import (
	"fmt"
	"math"
	"strconv"

	"github.com/QuantumNous/new-api/common"
)

// Iskra addition: top-ups through a per-user on-chain deposit address, served
// by the deposit service (deposit/ in the Iskra repository).

// ChainDepositEnabled offers the wallet method and issues new addresses.
// Turning it off leaves crediting running, because addresses already issued
// keep receiving.
var ChainDepositEnabled = false

// ChainDepositAdminOnly shows the method to administrators only and refuses
// anyone else's address request, so it can be tried before customers see it.
var ChainDepositAdminOnly = true

// ChainDepositApiUrl is the deposit service's base URL, such as
// "http://10.240.15.4:8081".
var ChainDepositApiUrl = ""

// ChainDepositHmacSecret signs every request to the deposit service and
// verifies every response. It is never returned to the console.
var ChainDepositHmacSecret = ""

// ChainDepositAmountOptions are the wallet's preset amounts, in the display
// currency (rubles on Iskra). The deposit itself takes any amount; a preset
// only tells the customer how many coins to send.
var ChainDepositAmountOptions = []int{500, 1000, 3000, 10000, 50000, 100000}

// ChainDepositBonusTiers add a bonus to a credit: a credit worth at least a
// key, in the display currency, gets that key's fraction of its quota on
// top. The highest key at or below the credit applies. Each credit is read
// on its own: two transfers credited apart are two credits.
var ChainDepositBonusTiers = map[int]float64{10000: 0.02, 50000: 0.03, 100000: 0.05}

// ChainDepositBonusRate is the fraction a credit of amount, in the display
// currency, earns on top: the rate of the highest tier at or below it, or 0.
func ChainDepositBonusRate(amount int64) float64 {
	best, rate := 0, 0.0
	for tierMin, tierRate := range ChainDepositBonusTiers {
		if int64(tierMin) <= amount && tierMin > best && tierRate > 0 {
			best, rate = tierMin, tierRate
		}
	}
	return rate
}

// ParseChainDepositAmountOptions reads a ChainDepositAmountOptions value: a
// JSON array of positive whole amounts.
func ParseChainDepositAmountOptions(value string) ([]int, error) {
	var options []int
	if err := common.UnmarshalJsonStr(value, &options); err != nil {
		return nil, fmt.Errorf("Deposit amount options must be a JSON array of whole amounts")
	}
	for _, amount := range options {
		if amount <= 0 {
			return nil, fmt.Errorf("Deposit amount %d must be positive", amount)
		}
	}
	return options, nil
}

// ParseChainDepositBonusTiers reads a ChainDepositBonusTiers value: a JSON
// object of positive whole amounts to a fraction above 0 and at most 1. No
// tiers is "{}".
func ParseChainDepositBonusTiers(value string) (map[int]float64, error) {
	var raw map[string]float64
	if err := common.UnmarshalJsonStr(value, &raw); err != nil || raw == nil {
		return nil, fmt.Errorf("Deposit bonus tiers must be a JSON object of amount to fraction")
	}
	tiers := make(map[int]float64, len(raw))
	for key, rate := range raw {
		amount, err := strconv.Atoi(key)
		if err != nil || amount <= 0 {
			return nil, fmt.Errorf("Deposit bonus amount %q must be a positive whole number", key)
		}
		if math.IsNaN(rate) || rate <= 0 || rate > 1 {
			return nil, fmt.Errorf("Deposit bonus for %s must be above 0 and at most 1", key)
		}
		tiers[amount] = rate
	}
	return tiers, nil
}
