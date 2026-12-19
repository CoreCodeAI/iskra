# Agent Note: Anchor the models the first survey left out

Status: implemented

## Problem

`deploy/new-api/anchor-prices.json` covered 34 of the 55 models Iskra serves. The other 21 —
Gemini, Grok, GLM, MiniMax, gpt-image, `wan-3.0-*` and `seedance-2.5-720p-fixed` — kept the
placeholder prices the channel sync brought over from CoreCode. They had never been compared
with what a Russian customer pays elsewhere, and because they were outside the generated set,
nothing stopped them drifting from the rubles anyone had agreed to.

## Decision

**Apply the first survey's method to the remaining 21, and anchor 16 of them.**
`docs/pricing/2026-12-19-russian-anchors-part-2.md` records the comparison; the prices land in
the same `anchor-prices.json` and are generated the same way.

The method is the survey's, with one change and one addition:

- **The anchor is the dearest of ProxyAPI, AITUNNEL and RouterAI on a 1:3 input:output mix,
  not on input alone.** The three price the same model in very different shapes — AITUNNEL
  lists `glm-5.3` at 13.98 in / 280 out against ProxyAPI's 210 / 725 — so input alone picks a
  name that is not actually the dearest place to buy. Re-running the first survey's 39 models
  under the mixed rule changes none of its anchors.
- **A `-fixed` model is anchored per call, not per second.** Its upstream charges per request
  too, so the price must not be divided by a duration.

Three models move: `MiniMax-M3.1-Flash` to 10.5 / 40.5 ₽, and `wan-3.0-480p` and
`wan-3.0-720p` to 4.27 and 8.54 ₽ a second. The other thirteen are already at or under half
their anchor and are pinned where they are, which is the point of pinning them: from here the
generator owns the arithmetic.

**The five gpt-image models were held back at first and are anchored now.** They were left out
over a suspected loss, which rested on a miscomputed comparison with CoreCode — see the
correction below. On the right basis they sell at about 259% of CoreCode's price, and at
410 / 2,460 ₽ they are already under half their ProxyAPI anchor, so anchoring them changes no
price. What survives is a difference of shape, not of price: they bill per token with no size
multiplier, where CoreCode bills per image and charges 3x as much for 4K as for 1K.

A test now requires every model in `pricing.json` to be anchored or to appear on a short list
of exceptions with a reason, so the next model added cannot quietly skip pricing.

## Alternatives considered

- **Anchor all 21, gpt-image included, at today's prices.** It would have made the coverage
  claim tidy and locked in a price that looks like it sells under cost. A number being
  generated does not make it right.
- **Change gpt-image to CoreCode's per-image billing in this change.** The comparison supports
  it, but it alters how customers are charged, not merely how much, and the real upstream cost
  is a Chinese reseller's rate rather than OpenAI's list, which was not read. Recommending it
  with the arithmetic shown is the honest stopping point.
- **Leave the thirteen unchanged models out of the file.** They would stay hand-edited and
  able to drift, which is the problem the file exists to solve. Pinning a price that does not
  move still buys the guarantee that it only moves on purpose.
- **Raise the ten prices that sit under every Russian reseller.** The survey's method only ever
  cuts, and raising needs the upstream cost, which is open for the Chinese models. Recorded as
  an open item with the headroom measured instead.

## Consequences

- 55 of the 60 models in `pricing.json` are now generated from a ruble figure. The five that
  are not have no Iskra channel, so no group to be priced against.
- Seven models change in the eighth decimal only: they are now the exact quotient of their
  ruble price rather than a hand-rounded one. No figure moves by as much as a kopeck.
- Ten models sell below the cheapest of the three well-known resellers. That is where the
  Russian market sits, and against CoreCode they are not cheap at all: see the correction
  below.

## Verification

- `node --test scripts/anchor-prices.test.mjs`: 17 tests, two of them new — that a per-call
  price is stored whole, and that every priced model is anchored or a listed exception. The
  coverage test was checked by adding an unanchored model, which failed it with the model's
  name, then removing it.
- `node scripts/anchor-prices.mjs --check` twice over, so the rebuild is still a fixed point.
- The parse of each price source was checked against figures the first survey had already
  published: ProxyAPI's `claude-opus-5-5` at 840 / 4,200 ₽ and `wan-3.0` at 6.74 / 13.68 /
  27.37 ₽ a second, and AITUNNEL's `seedance-2.5` at 17.48 / 39.29. All three matched.
- The upstream costs quoted for video come from the plugin sources in `corecode-infra`
  (`seedance-aotian`: 3.5 CNY a request; `wan-aotian`: 1 and 1.5 units a second at 10 units
  per yuan), which also settles an open question the first survey left: a fixed-price request
  costs the same whatever its length, so 240 ₽ for a clip of up to 30 seconds keeps a margin
  of 4.8x through the dearest of the three suppliers and 5.5x through the cheapest.
- Applied to iskraapi.com and read back from the unauthenticated `/api/pricing`.

## Correction, 2026-12-19

This note first claimed that seven GLM and MiniMax models sold at 18–19% of CoreCode's price,
that `glm-5.3-prime` was the only model dearer than CoreCode, and that gpt-image probably sold
below cost. **All three were wrong, in the same way.**

The comparison converted CoreCode's prices with its `USDExchangeRate` of 6.8. That option is a
reference rate shown in the console; it is not what a customer pays. The rate that settles a
top-up is `Price` — `topUp.Money / Price` is the credit granted
(`controller/topup_chain_deposit_activity.go`). CoreCode's `Price` is **1**: one yuan buys one
unit of credit. Iskra's is **82**: eighty-two rubles buy one. So a model's stored USD base is
not a price in dollars that the two sites share — it is a count of credit units worth 1 CNY on
one site and about 6.63 CNY on the other.

Corrected, Iskra is dearer than CoreCode almost everywhere, median 428%. Models whose stored
base is identical on both sites — GPT, Gemini, Grok — land at exactly 663%, which is
82 ÷ 12.3702 and nothing else. The Russian resellers the survey anchors to are simply more
expensive than the Chinese ones, so this is the expected shape.

What the corrected figures do show is the opposite end: **three DeepSeek models sell at 65% of
CoreCode's price**, the only group below it, with `wan-happy` next at 89–96%. Both came from
the first survey rather than this one. The upstream cost is the same for both sites, so if
CoreCode's margin on DeepSeek is thin, 65% may be at or under it. Resolving that needs the
`DeepSeek（官Key）` channel's actual cost, which was not read; it is recorded as an open item.

No price changed as a result of this correction: the prices come from the Russian anchors,
which never involved CoreCode. What changed is the margin reading, and the gpt-image models
moving from unanchored to anchored at the price they already had.
