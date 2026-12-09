package service

import (
	"context"
	"crypto/ecdsa"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

// SweepMin is the balance, in whole tokens, at which an address is swept:
// one token or more. A sweep's gas costs about $0.001 on BSC and a few cents
// on Arbitrum, so even one token is worth moving into the treasury.
const SweepMin = 1

// replaceAfter is how long a sent transaction the node no longer knows is
// waited on before a fresh one takes its nonce.
const replaceAfter = 10 * time.Minute

// errWait means a sweep waits for an earlier transaction.
var errWait = errors.New("waiting for an earlier transaction")

func addressOf(k *ecdsa.PrivateKey) common.Address { return crypto.PubkeyToAddress(k.PublicKey) }

// withMargin is the gas limit for an estimate: 30% above it, rounded up.
func withMargin(estimate uint64) uint64 { return (estimate*13 + 9) / 10 }

// sweepNetwork sweeps every address on a network that holds at least
// SweepMin of a token, one token at a time.
func (s *Service) sweepNetwork(ctx context.Context, n *Net) {
	s.checkGasWallet(ctx, n)
	totals, err := s.Store.Unswept(ctx, n.N.Name)
	if err != nil {
		s.Log.Error("sweep: listing balances failed", "network", n.N.Name, "err", err)
		return
	}
	for _, t := range totals {
		token, ok := n.N.TokenBySymbol(t.Token)
		if !ok || t.Balance.Cmp(new(big.Int).Mul(big.NewInt(SweepMin), token.Unit())) < 0 {
			continue
		}
		key := fmt.Sprintf("%s:%d:%s", n.N.Name, t.UserID, t.Token)
		err := s.sweepOne(ctx, n, t.UserID, token)
		switch {
		case err == nil, errors.Is(err, errWait):
			s.mu.Lock()
			delete(s.failures, key)
			s.mu.Unlock()
		default:
			s.Log.Warn("sweep failed", "network", n.N.Name, "user", t.UserID, "token", t.Token, "err", err)
			s.mu.Lock()
			s.failures[key]++
			fails := s.failures[key]
			s.mu.Unlock()
			if fails >= 2 {
				s.alert(ctx, Warning, "sweepfail:"+key, fmt.Sprintf("链上充值：%s 上用户 %d 的 %s 归集连续失败 %d 次：%v", n.N.Display, t.UserID, t.Token, fails, err))
			}
		}
		if ctx.Err() != nil {
			return
		}
	}
}

func (s *Service) checkGasWallet(ctx context.Context, n *Net) {
	bal, err := n.Main.NativeBalance(ctx, s.gasAddr)
	if err != nil {
		s.Log.Warn("gas wallet balance failed", "network", n.N.Name, "err", err)
		return
	}
	if bal.Cmp(n.N.GasFloor) < 0 {
		s.alert(ctx, Warning, "gasfloor:"+n.N.Name, fmt.Sprintf("链上充值：%s 上的 Gas 钱包 %s 只剩 %s，低于下限 %s，请补币；入账不受影响，归集会暂停",
			n.N.Display, s.gasAddr.Hex(), chain.FormatUnits(bal, 18), chain.FormatUnits(n.N.GasFloor, 18)))
	}
}

// sweepOne moves one token's whole balance from a user's address to the
// treasury. The address pays its own gas: it first gets only the gas it
// lacks, estimate × 1.3 at the current price less what it already holds.
func (s *Service) sweepOne(ctx context.Context, n *Net, user uint32, token chain.Token) error {
	addr, err := s.Keys.Address(user)
	if err != nil {
		return err
	}
	if issued, err := s.Store.AddressOf(ctx, user); err != nil || issued != addr.Hex() {
		return fmt.Errorf("user %d's issued address %q is not the derived %s", user, issued, addr.Hex())
	}
	if err := s.waitForSweeps(ctx, n, user, addr); err != nil {
		return err
	}
	amount, err := n.Main.TokenBalance(ctx, token, addr)
	if err != nil {
		return err
	}
	if amount.Cmp(new(big.Int).Mul(big.NewInt(SweepMin), token.Unit())) < 0 {
		return nil
	}
	data := chain.TransferData(chain.Treasury, amount)
	estimate, err := n.Main.EstimateGas(ctx, addr, token.Contract, nil, data)
	if err != nil {
		return fmt.Errorf("estimating the transfer: %w", err)
	}
	price, err := s.feeCap(ctx, n)
	if err != nil {
		return err
	}
	gas := withMargin(estimate)
	need := new(big.Int).Mul(new(big.Int).SetUint64(gas), price)
	have, err := n.Main.NativeBalance(ctx, addr)
	if err != nil {
		return err
	}
	if have.Cmp(need) < 0 {
		if short := new(big.Int).Sub(need, have); short.Cmp(n.N.MaxTopup) > 0 {
			s.alert(ctx, Critical, "topupcap:"+n.N.Name, fmt.Sprintf("链上充值：%s 上一次归集要补 %s 的 Gas（估算 %d × 1.3，价格 %s wei），超过上限 %s，没有发送；请核对 Gas 价格",
				n.N.Display, chain.FormatUnits(short, 18), estimate, price, chain.FormatUnits(n.N.MaxTopup, 18)))
			return fmt.Errorf("gas top-up %s is over the cap", short)
		}
		if err := s.topUpGas(ctx, n, user, addr, new(big.Int).Sub(need, have), price); err != nil {
			return err
		}
		if have, err = n.Main.NativeBalance(ctx, addr); err != nil {
			return err
		}
		if have.Cmp(need) < 0 {
			return fmt.Errorf("%w: gas top-up not visible yet", errWait)
		}
	}
	nonce, err := n.Main.Nonce(ctx, addr, "latest")
	if err != nil {
		return err
	}
	key, err := s.Keys.PrivateKey(user)
	if err != nil {
		return err
	}
	raw, hash, err := chain.LegacyTx{Nonce: nonce, GasPrice: price, Gas: gas, To: token.Contract, Data: data}.Sign(n.N.ChainID, key)
	if err != nil {
		return err
	}
	if err := s.Store.RecordSweep(ctx, store.Sweep{
		Network: n.N.Name, UserID: user, Token: token.Symbol, Amount: amount, Nonce: nonce,
		TxHash: hash.Hex(), Raw: hex.EncodeToString(raw),
	}); err != nil {
		return err
	}
	s.broadcast(ctx, n, raw)
	s.Log.Info("sweep sent", "network", n.N.Name, "user", user, "from", addr.Hex(), "token", token.Symbol,
		"amount", chain.FormatUnits(amount, token.Decimals), "to", chain.Treasury.Hex(), "tx", hash.Hex(),
		"nonce", nonce, "gas", gas, "estimate", estimate, "gas_price", price.String())
	s.markDirty(n.N.Name, user, 0)
	return nil
}

// feeCap is the gas price a sweep pays at most: eth_gasPrice with the
// network's padding. The second provider's price bounds it, so one provider
// cannot make the service overpay.
func (s *Service) feeCap(ctx context.Context, n *Net) (*big.Int, error) {
	price, err := n.Main.GasPrice(ctx)
	if err != nil {
		return nil, err
	}
	other, err := n.Check.GasPrice(ctx)
	if err != nil {
		return nil, fmt.Errorf("second provider's gas price: %w", err)
	}
	if price.Cmp(new(big.Int).Mul(other, big.NewInt(2))) > 0 {
		return nil, fmt.Errorf("gas price %s is over twice the second provider's %s", price, other)
	}
	pad := n.N.PricePad
	if pad < 100 {
		pad = 100
	}
	return new(big.Int).Div(new(big.Int).Mul(price, big.NewInt(pad)), big.NewInt(100)), nil
}

// broadcast sends a signed transaction through both providers. A failure
// is only logged: the transaction is recorded, and its nonce decides later
// whether it landed.
func (s *Service) broadcast(ctx context.Context, n *Net, raw []byte) {
	if err := n.Main.SendRaw(ctx, raw); err != nil {
		s.Log.Warn("broadcast failed", "network", n.N.Name, "err", err)
	}
	if err := n.Check.SendRaw(ctx, raw); err != nil {
		s.Log.Debug("broadcast through the second provider failed", "network", n.N.Name, "err", err)
	}
}

// waitForSweeps returns errWait while an earlier sweep of the address may
// still land. One the node has forgotten is rebroadcast, and after
// replaceAfter a new sweep may take its nonce: only one of them can land.
func (s *Service) waitForSweeps(ctx context.Context, n *Net, user uint32, addr common.Address) error {
	sweeps, err := s.Store.Sweeps(ctx, n.N.Name, user)
	if err != nil {
		return err
	}
	var open []store.Sweep
	for _, w := range sweeps {
		if w.State == store.Sent {
			open = append(open, w)
		}
	}
	if len(open) == 0 {
		return nil
	}
	used, err := n.Main.Nonce(ctx, addr, "latest")
	if err != nil {
		return err
	}
	for _, w := range open {
		if w.Nonce < used {
			// Mined or replaced; the next confirmed read settles it.
			s.markDirty(n.N.Name, user, 0)
			return errWait
		}
		known, err := n.Main.TxKnown(ctx, common.HexToHash(w.TxHash))
		if err != nil {
			return err
		}
		if known {
			if age := s.now().Sub(time.Unix(w.Created, 0)); age > 30*time.Minute {
				s.alert(ctx, Warning, "stuck:"+w.TxHash, fmt.Sprintf("链上充值：%s 上用户 %d 的归集交易 %s 已等待 %d 分钟未上链", n.N.Display, user, w.TxHash, int(age.Minutes())))
			}
			return errWait
		}
		if s.now().Sub(time.Unix(w.Created, 0)) < replaceAfter {
			if raw, err := hex.DecodeString(w.Raw); err == nil {
				s.broadcast(ctx, n, raw)
			}
			return errWait
		}
	}
	s.Log.Warn("replacing sweeps the node no longer knows", "network", n.N.Name, "user", user, "count", len(open))
	return nil
}

// topUpGas sends value from the gas wallet to addr and waits for it to be
// mined. An earlier top-up still on its way is waited for, never doubled.
func (s *Service) topUpGas(ctx context.Context, n *Net, user uint32, addr common.Address, value, price *big.Int) error {
	open, err := s.Store.OpenGasTopups(ctx, n.N.Name, user)
	if err != nil {
		return err
	}
	for _, g := range open {
		rc, err := n.Main.Receipt(ctx, common.HexToHash(g.TxHash))
		if err != nil {
			return err
		}
		if rc != nil {
			state := store.Mined
			if rc.Status != 1 {
				state = store.Reverted
			}
			if err := s.Store.SettleGasTopup(ctx, g.ID, state); err != nil {
				return err
			}
			// Its coins are on the address now; measure again next round.
			return errWait
		}
		known, err := n.Main.TxKnown(ctx, common.HexToHash(g.TxHash))
		if err != nil {
			return err
		}
		if known {
			// The gas wallet's later top-ups queue behind this nonce, so a
			// stuck one stops every sweep on the network.
			if age := s.now().Sub(time.Unix(g.Created, 0)); age > 30*time.Minute {
				s.alert(ctx, Warning, "stuck:"+g.TxHash, fmt.Sprintf("链上充值：%s 上给用户 %d 补 Gas 的交易 %s 已等待 %d 分钟未上链，该网络的归集都在等它；入账不受影响",
					n.N.Display, user, g.TxHash, int(age.Minutes())))
			}
			return errWait
		}
		if s.now().Sub(time.Unix(g.Created, 0)) < replaceAfter {
			if raw, err := hex.DecodeString(g.Raw); err == nil {
				s.broadcast(ctx, n, raw)
			}
			return errWait
		}
		if err := s.Store.SettleGasTopup(ctx, g.ID, store.Stale); err != nil {
			return err
		}
	}
	estimate, err := n.Main.EstimateGas(ctx, s.gasAddr, addr, value, nil)
	if err != nil {
		return fmt.Errorf("estimating the gas top-up: %w", err)
	}
	gas := withMargin(estimate)
	cost := new(big.Int).Add(value, new(big.Int).Mul(new(big.Int).SetUint64(gas), price))
	bal, err := n.Main.NativeBalance(ctx, s.gasAddr)
	if err != nil {
		return err
	}
	if bal.Cmp(cost) < 0 {
		s.alert(ctx, Critical, "gasempty:"+n.N.Name, fmt.Sprintf("链上充值：%s 上的 Gas 钱包 %s 余额 %s 不够一次归集，归集已暂停，入账不受影响；请补币",
			n.N.Display, s.gasAddr.Hex(), chain.FormatUnits(bal, 18)))
		return fmt.Errorf("%w: gas wallet empty", errWait)
	}
	nonce, err := n.Main.Nonce(ctx, s.gasAddr, "pending")
	if err != nil {
		return err
	}
	raw, hash, err := chain.LegacyTx{Nonce: nonce, GasPrice: price, Gas: gas, To: addr, Value: value}.Sign(n.N.ChainID, s.GasKey)
	if err != nil {
		return err
	}
	id, err := s.Store.RecordGasTopup(ctx, store.GasTopup{
		Network: n.N.Name, UserID: user, Value: value, Nonce: nonce, TxHash: hash.Hex(), Raw: hex.EncodeToString(raw),
	})
	if err != nil {
		return err
	}
	s.broadcast(ctx, n, raw)
	s.Log.Info("gas top-up sent", "network", n.N.Name, "user", user, "to", addr.Hex(), "value", value.String(), "tx", hash.Hex(), "nonce", nonce)
	for range 30 {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(s.poll):
		}
		rc, err := n.Main.Receipt(ctx, hash)
		if err != nil || rc == nil {
			continue
		}
		state := store.Mined
		if rc.Status != 1 {
			state = store.Reverted
		}
		if err := s.Store.SettleGasTopup(ctx, id, state); err != nil {
			return err
		}
		if state != store.Mined {
			return fmt.Errorf("gas top-up %s reverted", hash.Hex())
		}
		return nil
	}
	return fmt.Errorf("%w: gas top-up %s not mined yet", errWait, hash.Hex())
}
