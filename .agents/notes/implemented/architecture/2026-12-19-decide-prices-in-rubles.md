# Agent Note: Decide prices in rubles, store them in dollars

Status: implemented

## Problem

Iskra's model prices were placeholders. Most were CoreCode's figures, carried over when the
channel sync brought CoreCode's models in; the rest were a first pass at Russian anchors.
Neither was priced against what a Russian customer can buy the same model for elsewhere.

A price survey fixed that — `docs/pricing/2026-12-19-russian-anchors.md`, which anchors each
model to the dearest of three Russian resellers it judged well known enough to name on the
page (ProxyAPI, AITUNNEL, RouterAI), halves it, and floors video at the upstream's own price
plus 15%. It arrives as rubles per million tokens, or per second.

New API does not store rubles. It stores a base price in dollars, charges base × the group's
ratio, and shows the result at `custom_currency_exchange_rate`. So every figure in the survey
has to be divided by the group's ratio and by the rate before it can be stored, and the
survey prices against five different groups.

That division had already gone wrong once. On 2026-12-19 the price board shipped against an
exchange rate of 7.3 — New API's yuan-era default — while the site displayed 82, so every
price on the page read a ninth of its real value and claimed a discount no group gave. Doing
the same arithmetic by hand for 34 models, fortnightly, is the same bet taken repeatedly.

## Decision

**The ruble price is the decision and is stored as one; the dollar base is derived.**

`deploy/new-api/anchor-prices.json` holds, per model, the ruble price and the name of the
group it was priced against. `scripts/anchor-prices.mjs` reads it together with the group
ratios in `deploy/new-api/options.json`, divides, and writes `deploy/new-api/pricing.json`.
`--check` recomputes and fails if the two have parted, and CI runs it.

- **A price names its group.** The survey prices one group per section and says which in the
  heading: Claude 可外接, GPT 普通组, GPT UltraFast, DeepSeek 官Key, and the two video groups.
  Every other group that serves the model follows from its own ratio, which is how CoreCode
  already relates its groups and is the only behaviour an operator has to reason about.
- **The ratios are not copied here.** They live in `options.json` and are read from it, so a
  ratio cannot be changed in one file and stale in the other.
- **Cache terms are not priced.** A cache read is 0.05 of the input price, a five-minute
  write 1.25, an hour write 2 — Anthropic's own structure. They are rebuilt from that
  multiple, so a repricing cannot quietly change the shape of a vendor's price list.
- **Rebuilding is a fixed point.** Coefficients are derived from a rounded multiple rather
  than scaled by a factor, so running the generator twice produces the same bytes. Scaling
  drifted in the last digit on every run, which would have left `--check` red forever.

## Alternatives considered

- **Hand-edit `pricing.json`, as before.** It is the arithmetic that already failed once, and
  nothing would have caught it: the file looks equally plausible wrong. A reviewer cannot
  check 34 models' division in their head either.
- **Teach `newapi-apply-pricing.mjs` to read rubles directly.** It would put the conversion
  on the path that talks to production, where a mistake is live before it is seen. Keeping
  generation separate means the diff is reviewed before anything is sent.
- **Store rubles in New API and let it convert.** New API has no such field. `Price` and
  `USDExchangeRate` are one rate for the whole deployment, not a per-model currency.
- **Anchor to the dearest group that serves a model rather than the one the survey names.**
  For Claude that is 满血自建号池 at 2.1 against 可外接's 2.05, so every Claude price would land
  2.4% under the survey's figure. The survey named its group deliberately, in the heading of
  the section; honouring that keeps the page and the table saying the same number.

## Consequences

- 21 models move, as the survey intends: ten Claude and eleven video. Claude falls between
  9.8% and 35.5%; video falls between 8.3% and 86.5%. Everything else the survey covers is
  already at or below its anchor and is unchanged.
- 自建号池（仅限 CC）, at ratio 2.1, now sits 2.4% above the survey's Claude figure, because the
  survey priced 可外接 at 2.05. That is the ratio ladder working, not a mistake, but it means
  the dearest Claude group is not the one the page's comparison is written against.
- `claude-fable-5-2` carried both a `ModelRatio` of 6 ($12 per 1M) and an expression charging
  $8. The expression was what billed. Both are now written together and agree.
- Four models the survey holds at their current price still change in the file, in the eighth
  decimal: they are now the exact quotient rather than a hand-rounded one. No ruble figure
  moves by as much as a kopeck.
- 21 of the 60 models we serve have no entry in the survey — Gemini, Grok, GLM, MiniMax,
  gpt-image, `wan-3.0-*` and `seedance-2.5-720p-fixed`. They keep the prices they had, which
  for most is still CoreCode's figure rather than a Russian one.
- The survey expires. It says to re-check every two weeks, and ProxyAPI's Seedance promotion
  ends 2026-12-31. Nothing enforces that; `checked` in the anchor file is the date to read.

## Verification

- `node --test scripts/anchor-prices.test.mjs`: 15 tests. They cover reading a coefficient by
  its own name rather than a prefix of it, output moving independently of input, the cache
  multiples surviving a repricing, a second tier keeping its multiple of the first, the
  refusal to reprice a multi-tier model whose input and output move apart, a model carrying
  both a ratio and an expression, and — against the shipped files — that every one of the 34
  anchors lands within a kopeck of its ruble price in the group it names.
- `node scripts/anchor-prices.mjs --check` twice over, proving the rebuild is a fixed point.
- `node scripts/verify-agent-notes.mjs`.
- Applied to iskraapi.com and read back from the unauthenticated `/api/pricing`.
