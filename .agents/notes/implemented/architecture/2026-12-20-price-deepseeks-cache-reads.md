# Agent Note: Price DeepSeek's cache reads against the anchor

Status: implemented

## Problem

`DeepSeek（官Key）` sold three models whose input and output rates sat at the standing
half-of-ProxyAPI anchor while their cache-read rate sat at a fifth of it. `deepseek-v4-pro`
charged 1.68 ₽ per 1M cache-read tokens against ProxyAPI's 18, and `deepseek-flash` 0.224
against 1.3.

The rate mattered far more than its size suggests. Over 30 days of production traffic,
**94–97.5% of DeepSeek's input tokens were cache reads**, and the input:output ratio ran
171:1 — not the 1:3 mix the anchors were chosen on. Nearly all the money was in the one
rate nobody had priced.

It was unpriced by construction: `anchor-prices.json` carried only `in` and `out`, and
`scaleExpr` rebuilt every other coefficient as a fixed multiple of the input price. That is
right for most lists, where a cache read is a published fraction of input. It is wrong when
the resellers disagree about the fraction — ProxyAPI charges 5% of input, RouterAI 13%,
AITUNNEL 51–77%, and we charged 2% — because then the multiple no longer tracks the anchor
the model was priced against.

`deepseek-v4.1-flash` and `deepseek-v4-pro` each ran at an 11.6% gross margin as a result.

## Decision

Give `anchor-prices.json` a `cache` field, in rubles per 1M cache-read tokens, and set it
for the three DeepSeek models at the same half-of-ProxyAPI rule the other two rates already
follow. `deepseek-v4-pro` also moves input and output, which were further from the anchor
than the flash models':

| model | before (in / cache / out) | after |
|---|---|---|
| `deepseek-flash`, `deepseek-v4.1-flash` | 11.2 / 0.224 / 44.8 | **13 / 0.65 / 50** |
| `deepseek-v4-pro` | 50.4 / 1.68 / 151.2 | **110 / 9 / 220** |

`cache` is optional and absent everywhere else, so every other model keeps the fixed
multiple it had. Cache *writes* still follow the input price, which is what the lists do.

`deepseek-flash` keeps one flat price all day rather than copying the supplier's peak and
off-peak split. All three Russian resellers quote one rate, and 65% of the traffic falls
off-peak, so a flat rate collects more than the split would on this workload.

## Alternatives considered

**Price only the cache rate and leave `v4-pro`'s input and output.** It would have taken
the margin to 72.2% on its own. Rejected because `v4-pro`'s input was at 46% of the anchor
and output at 69% while every other model on the board is at 100% of the half-anchor; the
inconsistency was its own defect, not a discount anyone had chosen.

**Keep the fixed multiple and raise the input price until the cache rate lands right.** It
reaches the same cache rate only by overcharging for fresh input, which is the rate a
customer comparing boards actually reads.

**Copy the supplier's peak/off-peak split onto `deepseek-flash`.** It matches our cost
curve exactly and would hold margin steady across the day. Rejected: no Russian competitor
prices that way, it makes the board harder to read, and on the measured mix it collects
less.

**Leave it, since the blended margin was 34–43% and healthy.** The blend hid two models at
11.6%; it was only healthy because `deepseek-flash`'s off-peak traffic subsidised them.

## Consequences

On 30 days of the measured workload, revenue rises 65% (24,270 → 39,932 ₽) and the gross
margin goes from 34.3% to 60.1%, against CoreCode's 42.9% on the same traffic. Per model:
`deepseek-flash` 40.0% at peak and 70.5% off-peak, `deepseek-v4.1-flash` 36.3%,
`deepseek-v4-pro` 76.1%. `deepseek-v4-pro` is the large move — 269% more revenue — and also
the smallest by volume, at 3,035 requests a month.

The generator refuses a `cache` anchor on a model with no `CacheRatio` and no `cr` term,
rather than dropping it: a silently ignored cache anchor is exactly the failure this change
exists to fix. A test requires every `deepseek-` model to carry all three rates, so adding a
fourth one without a cache price fails rather than drifting.

Cost is unchanged — the upstream is 吱吱鼠's `DeepSeek官K` group at 0.4x — so the whole
revenue increase is margin. That ratio is a supplier's standing offer, not a contract; the
review that preceded this change recommended alerting when modelled cost and the supplier's
meter diverge, which is not built yet.

## Verification

`node scripts/anchor-prices.mjs --check` passes twice in a row. `node --test
scripts/anchor-prices.test.mjs` passes 29 tests, six of them new, and the three new guards
were mutation-tested: dropping `v4-pro`'s cache anchor fails the all-three-rates test;
making the generator ignore a cache anchor fails the round-trip; editing the anchor without
regenerating fails `--check`. The shipped board reads back at exactly 13 / 0.65 / 50 and
110 / 9 / 220 ₽.
