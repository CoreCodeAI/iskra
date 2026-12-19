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

**The five gpt-image models are deliberately not anchored.** Iskra bills them per token while
CoreCode bills per image with size multipliers, and the per-token rate is below the list price
it derives from (`c * 30`, that is $30 per 1M image output tokens, against OpenAI's $40).
Anchoring them at today's price would pin a probable loss; changing how they bill is a
different decision from what to charge, so it is left to the owner with the evidence written
down.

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

- 50 of the 60 models in `pricing.json` are now generated from a ruble figure. Of the ten that
  are not, five are the gpt-image decision above and five have no Iskra channel, so no group to
  be priced against.
- Seven models change in the eighth decimal only: they are now the exact quotient of their
  ruble price rather than a hand-rounded one. No figure moves by as much as a kopeck.
- Ten models sell below the cheapest of the three well-known resellers. For Gemini and Grok
  that matches CoreCode's own margin almost exactly, so it is as safe as CoreCode is. For the
  seven GLM and MiniMax models it does not: they sell at 18–19% of CoreCode's price for the
  same upstream, and the survey's own rule is to check such a row against cost. That check
  needs Zhipu's and MiniMax's list prices and is not done.
- `glm-5.3-prime` is 26% dearer than CoreCode for the same upstream, the only one that way
  round, which suggests one of the two is set wrong.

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
