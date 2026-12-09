package chain

import (
	"math/big"
	"testing"
)

func TestFormatUnits(t *testing.T) {
	huge, _ := new(big.Int).SetString("360603221795148757369", 10)
	cases := []struct {
		amount   *big.Int
		decimals uint8
		want     string
	}{
		{big.NewInt(0), 6, "0"},
		{big.NewInt(1500000), 6, "1.5"},
		{big.NewInt(1), 18, "0.000000000000000001"},
		{big.NewInt(5000000), 6, "5"},
		{huge, 18, "360.603221795148757369"},
		{big.NewInt(-25), 1, "-2.5"},
		{big.NewInt(7), 0, "7"},
	}
	for _, c := range cases {
		if got := FormatUnits(c.amount, c.decimals); got != c.want {
			t.Errorf("FormatUnits(%s, %d) = %s, want %s", c.amount, c.decimals, got, c.want)
		}
	}
}
