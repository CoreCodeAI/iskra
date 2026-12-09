package service

import (
	"context"
	"errors"
	"fmt"
	"math/big"

	"github.com/CoreCodeAI/iskra/deposit/internal/chain"
	"github.com/CoreCodeAI/iskra/deposit/internal/store"
	"github.com/ethereum/go-ethereum/common"
)

// errHeld means a read was not recorded for a user; the next read retries.
var errHeld = errors.New("held")

// readUsers reads users' addresses on one network at its confirmed block,
// has the second provider confirm every balance, records the totals, and
// returns the number of the block it read:
//
//	received(B) = balanceOf at B + the user's sweeps mined at or before B
//
// The block is fetched before the sweep records are loaded. A sweep is
// recorded before it is broadcast, so every sweep mined by B is already in
// the records.
func (s *Service) readUsers(ctx context.Context, n *Net, users []store.Address) (uint64, error) {
	if len(users) == 0 {
		return 0, nil
	}
	b, err := s.confirmedByBoth(ctx, n)
	if err != nil {
		return 0, err
	}
	addrs := make([]common.Address, len(users))
	for i, u := range users {
		addrs[i] = common.HexToAddress(u.Address)
	}
	main, err := n.Main.Balances(ctx, b, addrs)
	if err != nil {
		return 0, err
	}
	check, err := n.Check.Balances(ctx, b, addrs)
	if err != nil {
		return 0, fmt.Errorf("second provider: %w", err)
	}
	k := len(n.N.Tokens)
	if len(main) != len(users)*k || len(check) != len(main) {
		return 0, fmt.Errorf("got %d and %d balances for %d addresses", len(main), len(check), len(users))
	}
	var held int
	for i, u := range users {
		agree := true
		for j := range k {
			m, c := main[i*k+j], check[i*k+j]
			if m.Address != addrs[i] || c.Address != addrs[i] || m.Token != c.Token || m.Amount.Cmp(c.Amount) != 0 {
				agree = false
			}
		}
		if !agree {
			held++
			s.alert(ctx, Critical, fmt.Sprintf("disagree:%s:%d", n.N.Name, u.UserID),
				fmt.Sprintf("链上充值：%s 两个节点在区块 %d 读到的用户 %d（%s）余额不一致，暂停入账", n.N.Display, b.Number, u.UserID, u.Address))
			continue
		}
		swept, err := s.sweptAt(ctx, n, b, u, addrs[i])
		if err != nil {
			held++
			s.Log.Warn("totals held", "network", n.N.Name, "user", u.UserID, "err", err)
			continue
		}
		for j, t := range n.N.Tokens {
			bal := main[i*k+j].Amount
			received := new(big.Int).Add(bal, swept[t.Symbol])
			out, prev, err := s.Store.ApplyTotal(ctx, store.Total{
				UserID: u.UserID, Network: n.N.Name, Token: t.Symbol,
				Received: received, Balance: bal, Block: b.Number, BlockHash: b.Hash.Hex(),
			})
			if err != nil {
				return 0, err
			}
			switch out {
			case store.Raised:
				s.Log.Info("received", "network", n.N.Name, "user", u.UserID, "address", u.Address, "token", t.Symbol,
					"total", chain.FormatUnits(received, t.Decimals), "was", chain.FormatUnits(prev, t.Decimals), "block", b.Number)
			case store.Lowered:
				s.alert(ctx, Critical, fmt.Sprintf("lowered:%s:%d:%s", n.N.Name, u.UserID, t.Symbol),
					fmt.Sprintf("链上充值：用户 %d 在 %s 的 %s 累计到账从 %s 降到 %s（区块 %d），未入账，需人工核对",
						u.UserID, n.N.Display, t.Symbol, chain.FormatUnits(prev, t.Decimals), chain.FormatUnits(received, t.Decimals), b.Number))
			}
		}
	}
	if held > 0 {
		return b.Number, fmt.Errorf("%d of %d addresses %w", held, len(users), errHeld)
	}
	return b.Number, nil
}

// confirmedByBoth is the newest block both providers call confirmed: the
// lower of their two confirmed heights, with the same hash from each. A
// provider whose tag is wrong cannot make the other read a block that may
// still be reorganized.
func (s *Service) confirmedByBoth(ctx context.Context, n *Net) (chain.Block, error) {
	m, err := n.Main.ConfirmedBlock(ctx)
	if err != nil {
		return chain.Block{}, err
	}
	c, err := n.Check.ConfirmedBlock(ctx)
	if err != nil {
		return chain.Block{}, fmt.Errorf("second provider: %w", err)
	}
	if c.Number < m.Number {
		if m, err = n.Main.BlockAt(ctx, c.Number); err != nil {
			return chain.Block{}, err
		}
	} else if c.Number > m.Number {
		if c, err = n.Check.BlockAt(ctx, m.Number); err != nil {
			return chain.Block{}, fmt.Errorf("second provider: %w", err)
		}
	}
	if m != c {
		return chain.Block{}, fmt.Errorf("providers disagree on block %d: %s and %s", m.Number, m.Hash.Hex(), c.Hash.Hex())
	}
	return m, nil
}

// sweptAt sums, per token, the user's sweeps mined at or before b. It first
// settles each recorded sweep whose nonce the chain has used by b, with both
// providers agreeing on its receipt. Every nonce used by b must belong to a
// sweep this service recorded; anything else means another key spent from
// the address.
func (s *Service) sweptAt(ctx context.Context, n *Net, b chain.Block, u store.Address, addr common.Address) (map[string]*big.Int, error) {
	sum := map[string]*big.Int{}
	for _, t := range n.N.Tokens {
		sum[t.Symbol] = new(big.Int)
	}
	has, err := s.Store.HasSweeps(ctx, n.N.Name, u.UserID)
	if err != nil || !has {
		return sum, err
	}
	used, err := n.Main.NonceAt(ctx, b, addr)
	if err != nil {
		return nil, err
	}
	used2, err := n.Check.NonceAt(ctx, b, addr)
	if err != nil {
		return nil, fmt.Errorf("second provider: %w", err)
	}
	if used != used2 {
		return nil, fmt.Errorf("providers disagree on the nonce at %d: %d and %d", b.Number, used, used2)
	}
	sweeps, err := s.Store.Sweeps(ctx, n.N.Name, u.UserID)
	if err != nil {
		return nil, err
	}
	if err := s.settle(ctx, n, b, u, sweeps, used); err != nil {
		return nil, err
	}
	if sweeps, err = s.Store.Sweeps(ctx, n.N.Name, u.UserID); err != nil {
		return nil, err
	}
	ours := map[uint64]bool{}
	for _, w := range sweeps {
		if w.Nonce < used && (w.State == store.Mined || w.State == store.Reverted) {
			ours[w.Nonce] = true
		}
		if w.State == store.Mined && w.Block <= b.Number {
			if _, ok := sum[w.Token]; !ok {
				return nil, fmt.Errorf("sweep %d is of unknown token %s", w.ID, w.Token)
			}
			sum[w.Token].Add(sum[w.Token], w.Amount)
		}
	}
	key := fmt.Sprintf("foreign:%s:%d", n.N.Name, u.UserID)
	if uint64(len(ours)) != used {
		if s.strike(key) >= 3 {
			s.alert(ctx, Critical, key, fmt.Sprintf("链上充值：用户 %d 的地址 %s 在 %s 发出过 %d 笔交易，服务只记录了 %d 笔：可能有别的密钥在动这个地址，已暂停它的入账",
				u.UserID, u.Address, n.N.Display, used, len(ours)))
		}
		return nil, fmt.Errorf("address sent %d transactions, %d are recorded sweeps", used, len(ours))
	}
	s.clear(key)
	return sum, nil
}

// settle decides each sent sweep whose nonce is below used: the one with a
// receipt both providers agree on is mined or reverted, the others at that
// nonce are dropped.
func (s *Service) settle(ctx context.Context, n *Net, b chain.Block, u store.Address, sweeps []store.Sweep, used uint64) error {
	byNonce := map[uint64][]store.Sweep{}
	decided := map[uint64]bool{}
	for _, w := range sweeps {
		if w.Nonce >= used {
			continue
		}
		if w.State == store.Sent {
			byNonce[w.Nonce] = append(byNonce[w.Nonce], w)
		} else if w.State == store.Mined || w.State == store.Reverted {
			decided[w.Nonce] = true
		}
	}
	for nonce, group := range byNonce {
		var winner *store.Sweep
		var rc *chain.Receipt
		if !decided[nonce] {
			for i := range group {
				r, err := n.Main.Receipt(ctx, common.HexToHash(group[i].TxHash))
				if err != nil {
					return err
				}
				if r != nil {
					winner, rc = &group[i], r
					break
				}
			}
			if winner == nil {
				// Counted as foreign by the caller if it persists.
				continue
			}
			if rc.BlockNumber > b.Number {
				return fmt.Errorf("sweep %s mined at %d, after block %d whose nonce already counts it", winner.TxHash, rc.BlockNumber, b.Number)
			}
			rc2, err := n.Check.Receipt(ctx, common.HexToHash(winner.TxHash))
			if err != nil {
				return fmt.Errorf("second provider: %w", err)
			}
			if rc2 == nil || *rc2 != *rc {
				return fmt.Errorf("providers disagree on the receipt of %s", winner.TxHash)
			}
			state := store.Mined
			if rc.Status != 1 {
				state = store.Reverted
				s.alert(ctx, Warning, "reverted:"+winner.TxHash, fmt.Sprintf("链上充值：%s 上用户 %d 的归集交易 %s 失败（reverted）", n.N.Display, u.UserID, winner.TxHash))
			}
			if err := s.Store.SettleSweep(ctx, winner.ID, state, rc.BlockNumber); err != nil {
				return err
			}
			s.Log.Info("sweep settled", "network", n.N.Name, "user", u.UserID, "tx", winner.TxHash, "state", state, "block", rc.BlockNumber)
		}
		for _, w := range group {
			if winner == nil && !decided[nonce] {
				break
			}
			if winner != nil && w.ID == winner.ID {
				continue
			}
			if err := s.Store.SettleSweep(ctx, w.ID, store.Dropped, 0); err != nil {
				return err
			}
		}
	}
	return nil
}
