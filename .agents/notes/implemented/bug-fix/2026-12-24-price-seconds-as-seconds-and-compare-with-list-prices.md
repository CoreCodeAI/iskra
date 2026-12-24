# Agent Note: Price seconds as seconds, and compare with the vendors' list prices

Status: implemented

## Problem

The site inspection of 2026-12-24 found the price page and the API saying things that are
not so.

- `seedance-2.5-480p`, `seedance-2.5-720p`, `wan-3.0-480p` and `wan-3.0-720p` were listed
  per request. A 5-second video at 55 ₽ read as 11 ₽.
- The board's official price came from our own stored base. Claude is anchored to Russian
  resellers, so the page showed an official price and a saving that Anthropic's list does
  not support.
- Two groups whose names say 仅限CC (Claude Code only) accepted any client:
  `claude_code_client_setting.groups` was empty.
- API errors link to `/model/`, `/docs/api/` and `/docs/api/videos/`, which only
  corecode.live serves. Here the console answered 200 with its "not found" page.

## Decision

- **A per-second anchor always becomes a `u("seconds")` expression.** New API multiplies a
  `ModelPrice` by the seconds a plugin reports, so both shapes charge the same and no price
  changes, but `/api/pricing` calls every `ModelPrice` per request.
- **`official-prices.json` holds the vendors' list prices**, and `newapi-apply-pricing.mjs`
  derives `OfficialPriceMarkup` from it. Input and output can sit at different distances
  from the list, and New API keeps one markup, so the larger is used: the board never shows
  an official price above the vendor's.
- **`--only` applies named models without `OfficialPriceMarkup`.** The per-second fix changes
  no charge, while the comparison shows the Claude models in 渠道满血Claude(可外接) at 132% to
  185% of Anthropic's price. When to publish that is a pricing decision, so the first can ship
  without the second.
- **`options.json` lists the two Claude Code only groups**, the same two as corecode.live. A
  test ties the list to the group names.
- **`DEFAULT_LANGUAGE: ru`.** An SDK states no language. It takes effect with the first
  server that has Russian messages; the pinned one answers those readers in English.
- **Caddy redirects the linked paths** to the pages Iskra has. `/docs/` and `/model/` are
  not in the sitemap, because no page lives there; `/pricing` is.
- **The video guide** says parameters may be a form without files. Files are still refused.

## Alternatives considered

- **Hide the official price on Iskra** — it would also hide the true saving on GPT.
- **Two markups per model** — New API stores one, and changing its format reaches
  corecode.live's board and price renderer.
- **Rename the groups instead of restricting them** — their descriptions promise Claude Code
  only as well, and their supply is limited for that reason.

## Consequences

- A merge changes the Caddyfile, the site and the environment. **Prices and options change
  only when `newapi-apply-pricing.mjs` and `newapi-apply-options.mjs` are run.**
- With the true list prices, most Claude rows show no saving and some cost more than
  Anthropic's price.
- Any other client using the two restricted groups is refused once the options are applied.
- Apply the prices after the server pin that explains a markup under 1. The pinned console
  says such a model "costs more to serve".
- A vendor's price change needs `official-prices.json` edited.

## Verification

- `node --test` on the four script suites, and `anchor-prices.mjs --check` on 55 models. The
  ruble prices before and after are equal.
- `npm run lint` and `npm run build` in `web/`.
- Caddy 2.10.2 validated the Caddyfile. Run locally, the six redirects answered 302 with the
  right targets and `/docs/video` and `/pricing` still reached their upstreams.
