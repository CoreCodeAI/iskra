# Agent Note: Sell the mixed image and video groups

Status: implemented

## Problem

CoreCode opened `综合生图` (nine image models) and `综合视频` (seven video models) on 2027-01-02,
both served by ProjectHOLO through the `media-holo` task plugin. Iskra has the plugin, but the
channel sync holds both channels: the groups do not exist here and fifteen models have no ruble
price. An anchor could hold one price per second, and these models are charged per image, per
video or per second, most of them at a price per resolution.

## Decision

- **Both groups are offered at ratio 1**, CoreCode's names and ratios, with Russian descriptions.
- **An anchor can be `per` a second, an image or a video**, with one price or one per tier. A tier
  is named by the facts the plugin reports, and the name is the label the price board shows. The
  last tier has no condition, so the dearest is listed last.
- **Prices follow the survey's rule**: half the dearest of ProxyAPI, AITUNNEL and RouterAI; an
  image not below the cheapest of them, a video not below the vendor's price plus 15%. What they
  do not sell takes
  [the ratio rule](../process/2026-12-24-price-uncovered-models-by-corecodes-ratio.md). Figures
  and sources are in [the survey](../../../../docs/pricing/2027-01-02-holo-media.md).
- **`veo-3.1-lite` is priced for 4 seconds.** It costs the same for 4, 6 and 8, and resellers
  charge by the second, so the shortest clip is the tightest comparison.
- **`grok-imagine-image` moves from 4.10 to 1.73 ₽.** No channel served it before.
- **The static price page and the apply preview read the new units**, which they would otherwise
  have left out or printed as a raw expression.

## Alternatives considered

- **Write the expressions by hand in `pricing.json`, as for Kling** — the ruble decision would then
  live only as a dollar coefficient, which is what the anchor file exists to avoid.
- **Price Veo for its default 8 seconds** — 38.39 ₽ at 720p, above AITUNNEL's 34 ₽ for a 4-second
  clip.
- **Use CoreCode's prices converted to rubles** — they are 1.1 to 15 times lower than these and
  ignore the local market.

## Consequences

- Both groups have one supplier and no backup channel.
- `omni-1.2` at 360p keeps 33% and `muse-image-2` 43%, the thinnest margins of the two groups.
- Reference media must be HTTPS links: this site has no bucket for task uploads, so an uploaded or
  base64 image is refused.
- The server image in production has no translation of the two group names or descriptions, so its
  other languages show the stored text.

## Verification

- The plugin host and billing engine of `corecode-app` at `0f0107942`, the commit production runs,
  accepted all sixteen expressions with `media-holo` and `xai` loaded, and charged the anchored
  rubles on all 38 tiers.
- `anchor-prices.mjs --check` on 87 models, the script tests, and `lint` and `build` in `web/`.
