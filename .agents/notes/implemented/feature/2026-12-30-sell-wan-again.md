# Agent Note: Sell WAN again, through CoreCode's `WAN` group

Status: implemented

## Problem

CoreCode sells Wan through a group named `WAN`, served by one channel with twelve models. Iskra
retired `WAN3.0` with CoreCode on 2026-12-26
([note](2026-12-26-sell-kling-and-retire-wan.md)), so it had no `WAN` group, and the channel
sync held the new channel because four of its models had no ruble price.

## Decision

- **`WAN` is offered at ratio 1**, CoreCode's name and ratio, with a Russian description.
- **The eight models the survey prices keep its figures**
  ([part 1](../../../../docs/pricing/2026-12-19-russian-anchors.md),
  [part 2](../../../../docs/pricing/2026-12-19-russian-anchors-part-2.md)).
- **The four it has no row for take the ratio rule**
  ([note](../process/2026-12-24-price-uncovered-models-by-corecodes-ratio.md)), from the
  `wan-3.0` model of the same family and supplier, with CoreCode's prices of 2026-12-30:

  | Model | Sibling | CoreCode ratio | ₽ per second |
  |---|---|---:|---:|
  | `wan-3.0-1080p` | `wan-3.0-720p` | 0.52/0.26 | 17.08 |
  | `wan-3.0-prime-480p` | `wan-3.0-480p` | 0.25/0.13 | 8.21 |
  | `wan-3.0-prime-720p` | `wan-3.0-720p` | 0.50/0.26 | 16.42 |
  | `wan-3.0-prime-1080p` | `wan-3.0-1080p` | 0.99/0.52 | 32.52 |

## Alternatives considered

- **Price `wan-3.0-prime` as the survey's "Wan 3.0 Prime" rows** — those rows are named
  `wan-happy-prime-*` and give 6.41 / 12.81 / 25.61, Alibaba's list price of that tier plus 15%.
  It is the cheaper reading, and the one to take if the operator treats both names as one product.
- **Take `wan-happy-prime` as the sibling by CoreCode's ratio** — it gives 4.33 / 8.77 / 17.37,
  below Alibaba's list price for the prime tier.

## Consequences

- `wan-3.0-prime` costs about 1.9 times `wan-3.0`, and 28% more than `wan-happy-prime`.
- The group's Russian description has no translation in `corecode-app`, so other languages show
  it in Russian.
- A key on `auto` reaches the Wan models.

## Verification

- `anchor-prices.mjs --check` on 71 models and the script test suites.
- `lint` and `build` in `web/`.
