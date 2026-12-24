# Agent Note: Price a model the survey misses by CoreCode's ratio to its sibling

Status: implemented

## Problem

Rubles are decided against a survey of Russian resellers. CoreCode sells twelve models the
survey has no row for. The channel sync brings them to Iskra, and a model with no price bills
at New API's default ratio of 37.5.

## Decision

Such a model costs its sibling's ruble price times the ratio of the two models' prices on
corecode.live. The operator chose this rule on 2026-12-24.

| Model | Sibling | CoreCode ratio | ₽ per 1M in / out, or ₽ per second |
|---|---|---:|---:|
| `claude-opus-5-6` | `claude-opus-5-5` | 1 | 434 / 2170 |
| `claude-sonnet-5-6` | `claude-sonnet-5-5` | 1 | 250 / 1250 |
| `glm-5.4` | `glm-5.3` | 9/7 | 112.5 / 396 |
| `gemini-4-helium` | `gemini-4-hydrogen` | 1 | 159.9 / 799.5 |
| `minimax-m3` | `MiniMax-M3` | 1 | 23.1 / 92.4, doubled past 512K tokens |
| `MiniMax-M4-海外渠道` | `MiniMax-M4` | 14/19 | 40.2 / 159.9 |
| `seedance-2.6-720p` | `seedance-2.5-720p` | 1.35/0.64 | 50.6 |
| `seedance-2.6-1080p` | `seedance-2.5-720p` | 3.34/0.64 | 125 |
| `seedance-2.6-4k` | `seedance-2.5-720p` | 5.38/0.64 | 202 |
| `seedance-2.6-flash-480p` | `seedance-2.0-fast-480p` | 1 | 5.76 |
| `seedance-2.6-flash-720p` | `seedance-2.0-fast-720p` | 0.54/0.5 | 12.4 |
| `seedance-2.6-flash-1080p` | `seedance-2.0-fast-720p` | 1.09/0.5 | 25.1 |

The two per-request Gemini models have no sibling and stay off Iskra for now.

In each pair priced by the token, input, output and cache reads have the same ratio, so the
sibling's cache multiples carry over. The rubles are entered in `anchor-prices.json` like any other anchor,
and its comment names the sibling and the ratio.

## Alternatives considered

- **Survey the resellers first** — it keeps one method, but holds the models back until the
  resellers list them.
- **Copy CoreCode's base price** — Iskra's Claude bases differ from CoreCode's, so a new model
  would be out of line with its own siblings.
- **Compute the ratio in the script** — CoreCode's next price change would then move Iskra's
  without anyone deciding it.

## Consequences

- `glm-5.4` costs 117% of Zhipu's list, where `glm-5.3` costs 91%. Zhipu lists both at the
  same price; CoreCode sells one at 90% of the list and the other at 70%.
- A later price change at CoreCode does not reach these models. The survey's two-week review
  replaces them once it covers the models.
- The prices take effect when `newapi-apply-pricing.mjs` runs, which must be before the channel
  sync.
- New API refuses a per-second price while no uploaded plugin declares seconds for the model, and
  refuses the whole batch with it. The plugin is uploaded first.

## Verification

- For the first three, the ratios of input, output and cache read were computed from corecode.live's `/api/pricing`
  and from the generated `pricing.json`, and are equal.
- `anchor-prices.mjs --check` on 67 models, and the script test suites.
