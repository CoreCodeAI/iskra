# Agent Note: Price the wallet's USDT top-up in rubles, with bonus tiers and a new-user pack

Status: implemented

## Problem

Iskra shows every balance in rubles (82 ₽ per USD), but the wallet asked for no amount: a
separate card opened the deposit address and said "1 USD of balance per coin", while the
add-funds form said online top-up was not enabled. A customer could not pick 10,000 ₽ and
learn how many USDT that takes. There was no top-up bonus, no starter offer and no list of
credits on the wallet page, all of which CoreCode's wallet has.

## Decision

- **Amounts are rubles; the deposit still takes any amount.** The add-funds form offers
  `ChainDepositAmountOptions` (500, 1,000, 3,000, 10,000, 50,000, 100,000 ₽) and a custom
  amount, and shows the least whole-cent USDT the server reads as at least that amount. The
  only payment method is USDT / USDC, which opens the deposit address with the amount named.
- **Bonus tiers follow CoreCode's 2% / 3% / 5% on the top three presets.**
  `ChainDepositBonusTiers` is `{"10000":0.02,"50000":0.03,"100000":0.05}`, in rubles. The
  credit reads its own amount at the display rate, rounded down, and adds the tier's share of
  its quota. A tier is per credit: two transfers credited apart do not add up.
- **The new-user pack is a subscription plan paid from balance**, as CoreCode's is: 299 ₽
  (`price_amount` 3.646341 USD) for 500 ₽ of quota (3,048,780), 7 days, one per user. It is
  configured in the console, not in code. Plan prices now show in rubles.
- **Credit history** is CoreCode's card: the last five top-up logs, linking to all of them.

## Alternatives considered

- **Reuse upstream `amount_options` / `amount_discount`** — those are in USD units and feed
  the epay order form; a discount lowers the price, not the credit. Separate Iskra options
  keep the meaning plain and leave upstream untouched.
- **A first-deposit bonus instead of a pack** — every first deposit of any size would get
  201 ₽, and it would not show as an offer. The plan uses limits the server already enforces.
- **Charge the 1% on-chain bonus CoreCode adds** — CoreCode pays it to steer customers away
  from card payments; on Iskra USDT is the only method, so it would only lower every price.

## Consequences

- The tier is read in the display currency, so changing the exchange rate moves the USDT a
  tier takes. A transfer short by an exchange fee may miss a tier; the dialog says to add it.
- A pack buyer needs 299 ₽ of balance first; the purchase dialog says to top up.
- The pack's quota expires after 7 days, like CoreCode's.

## Verification

- `go test ./controller/ ./model/ ./setting/...` passed; the chain-deposit tests also passed
  on PostgreSQL 18.6 with `CHAIN_DEPOSIT_TEST_DSN`. MySQL was not run: Docker was down. No
  schema changed.
- `bun run typecheck` and `bun run test` (242 files, 2,951 tests) passed in `console/web`;
  lint and format report nothing in the files this change touches.
