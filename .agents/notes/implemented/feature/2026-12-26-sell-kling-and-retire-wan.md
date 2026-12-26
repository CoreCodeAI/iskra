# Agent Note: Sell Kling at the survey's floor, and retire WAN with CoreCode

Status: implemented

## Problem

On 2026-12-25 CoreCode opened a `Kling` group and retired `WAN3.0`. Iskra's groups follow
CoreCode's, but it had no Kling group, channel, plugin or price, so no Kling request could
work, and it still sold WAN from channels CoreCode had disabled.

## Decision

- **Kling costs its CNY list price × 12.3702 × 1.15**, the floor in
  [the survey](../../../../docs/pricing/2026-12-19-russian-anchors.md). The survey takes the
  higher of that and half the best-known reseller's price. AITUNNEL sells Kling 3.0 from
  14.28 ₽ a second, and half of that is below the floor. No reseller price was found for
  Kling 4.0 or 4.5.

  | Model | Condition | ₽ per second at 720p / 1080p / 4k |
  |---|---|---|
  | `kling-3.0` | no sound; sound | 8.54 / 11.38 / 42.68; 12.80 / 17.07 / 42.68 |
  | `kling-3.0-omni` | no sound; sound | 8.54 / 11.38 / 42.68; 11.38 / 14.23 / 42.68 |
  | | reference video | 12.80 / 17.07 / 42.68 |
  | `kling-3.0-turbo` | | 11.38 / 14.23 / not sold |
  | `kling-4.0` | no reference video; with one | 14.23 / 21.34 / 49.79; 8.54 / 12.80 / 29.87 |
  | `kling-4.5-preview` | 480p / 1080p | 5.69 / 21.34 |

- **The prices are written in `pricing.json`.** An anchor holds one price per second.
- **The built-in `kling` plugin is off.** It also claims `kling-4.0` and declares no
  resolution, so New API refused the whole price batch. CoreCode has it off too, and no Iskra
  channel used it.
- **`WAN3.0` left the three group options.** Its anchors are removed; its prices stay unused.

## Alternatives considered

- **Price by CoreCode's ratio to a sibling** — Seedance 2.5 and 2.0 fast give 17.5 and 10.8 ₽
  for the same Kling second, and nothing says which is the sibling.
- **Copy CoreCode's base** — its unit is one yuan and Iskra's is 82 rubles, so
  `kling-3.0` would cost 38 ₽ a second.
- **Keep WAN on Iskra** — the next channel sync disables its channels again.

## Consequences

- One supplier serves Kling, with no fallback.
- The group's Russian description has no translation in `corecode-app` yet, so other
  languages show it in Russian.
- A key on `auto` no longer reaches a WAN model.

## Verification

- On iskraapi.com, `kling-3.0` at 720p without sound for 3 seconds returned a 1280×720 mp4 of
  3.04 s and charged 25.62 ₽, which is 8.54 × 3. It took between five and six minutes; the
  other models and tiers were not run.
- `/api/pricing` lists the five models under `Kling`, and New API reports no pricing issues.
- The script test suites, `anchor-prices.mjs --check`, and `lint` and `build` in `web/`.
