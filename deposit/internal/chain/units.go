package chain

import (
	"math/big"
	"strings"
)

// FormatUnits writes base units as a decimal with the token's decimals,
// trailing zeros removed: 1500000 with 6 decimals is "1.5".
func FormatUnits(amount *big.Int, decimals uint8) string {
	neg := amount.Sign() < 0
	s := new(big.Int).Abs(amount).String()
	d := int(decimals)
	if len(s) <= d {
		s = strings.Repeat("0", d-len(s)+1) + s
	}
	whole, frac := s[:len(s)-d], strings.TrimRight(s[len(s)-d:], "0")
	if frac != "" {
		whole += "." + frac
	}
	if neg {
		return "-" + whole
	}
	return whole
}
