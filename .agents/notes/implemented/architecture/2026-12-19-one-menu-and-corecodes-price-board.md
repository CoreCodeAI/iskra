# Agent Note: Serve one site from New API's menu, and take the price board from CoreCode

Status: implemented

## Problem

Iskra looked like two products on one domain. The marketing site (`web/`) carried its own
menu bar of in-page anchors — Models, Video, Pricing, Features, Business, FAQ — and its own
price section, built from a hand-written catalogue (`web/src/config/catalog.ts`) priced
through `web/src/lib/newapi.ts`. The console carried New API's bar, with entirely different
entries. A visitor who moved between them lost the navigation they had just used, and the
home page quoted prices that the console's own `/pricing` page contradicted: the catalogue
listed 14 models by hand against 60 the channels actually serve, converted them with its own
arithmetic, and fell back to figures edited by hand whenever a model billed by expression.

The console's `/pricing` page was also New API's stock one — a sidebar, a toolbar and a
table — while CoreCode has since replaced that page with a price board that puts the official
price beside the group price and names the saving. Iskra resells the same upstream accounts
through the same groups, so it was carrying a worse page for the same data.

Three settings were wrong underneath this. `Price` and `USDExchangeRate` were still New
API's yuan-era default of 7.3 while the display rate was 82 ₽. The board reads every figure
as USD × `USDExchangeRate` and reads the saving as `Price` ÷ `USDExchangeRate`, so the page
would have shown every price at a ninth of its real ruble figure, and claimed a saving no
group gives.

## Decision

- **One menu, defined once, in New API.** `web/src/lib/nav.ts` reads `HeaderNavModules` and
  `docs_link` from the console's unauthenticated `/api/status` and builds the site's bar from
  them, in New API's own order. An operator who turns a module on or off in the console
  changes both bars, and the site cannot offer a page the console has turned off. Only the
  labels stay in `web/`, because the site is translated into three languages the console does
  not share. A failed or unconfigured read falls back to Pricing, Docs and Console, so a
  console outage never costs the site its navigation.
- **The home page keeps its own look and loses its prices.** `web/` stays a Next.js app:
  server-rendered for Russian search engines, with the GSAP and canvas work the console's SPA
  would have to re-implement. Its `Pricing` section, `catalog.ts`, `lib/newapi.ts` and the
  `pricing` message file are deleted, and every price link now points at `/pricing`.
  `HeaderNavModules.home` becomes `true`: the console's `/` already sends a visitor to the
  marketing home with a full page load, so Home belongs in the bar.
- **The price board is CoreCode's, in rubles.** `console/web/src/features/pricing` is
  replaced wholesale with `corecode-app`'s, which is the same New API release (rc.52), plus
  five helpers it depends on. What is CoreCode's alone comes out: the Claude Code banner, and
  the ModelTrace fingerprint banner, which reads a file only corecode-infra writes.
  `price-currency.ts` is rewritten for two currencies — rubles, which a customer is charged
  in and which is the default in every language, and dollars at the reference rate — in place
  of CoreCode's yuan, dollars and Hong Kong dollars. `isCnyListed` becomes `isLocallyListed`
  and `formatYuan` becomes `formatRubles`; both tested the base currency, not China.
- **The groups are CoreCode's, the ratios are not.** `deploy/new-api/options.json` gains
  `GroupRatio` and `UserUsableGroups` with CoreCode's 18 group names copied byte for byte
  from its stored option, Russian descriptions, and placeholder ratios carried over from
  CoreCode so no group bills at nothing. `default` is deliberately not a usable group, as on
  CoreCode: no channel serves it, so a key must name the group it buys.
- **`Price` and `USDExchangeRate` become 82**, the display rate, written from `RUB_PER_USD`
  like the display rate itself so the three cannot drift apart again.
- **The channels follow CoreCode by script**, `scripts/sync-iskra-channels.py` in
  corecode-infra, which owns cross-repository work. It is described in the workspace note
  there.

## Alternatives considered

- **Move the home page into the console as a React route.** This is the most literal reading
  of "one New API site", and it loses the most: server-side rendering, which is what a new
  Russian site needs from Yandex and Google, and the GSAP timelines, pinned sections and
  canvas that would each need a lifecycle the single-page app does not give them. CoreCode
  settled the same question the same way — its home page is a static site Caddy serves, and
  the React home in `corecode-app` is bypassed in production — so the shape chosen here is
  the one already proven next door.
- **Restate the console's menu in the site's own config.** Two lists to keep in step, with
  nothing to catch them drifting; the first module an operator toggles breaks the agreement
  silently.
- **Keep the stock New API pricing page and only restyle it.** The layout was the thing
  asked for, and the stock page has no official-versus-group comparison to style.
- **Translate the board's strings by hand.** 227 of the 228 strings already had translations
  in `corecode-app`'s locale files, in all seven languages; only the one reworded for rubles
  was new. Writing them again would have been slower and worse.
- **Do nothing** — the two bars and the two price lists keep contradicting each other, and
  the board would be unusable in rubles anyway while `USDExchangeRate` stays at 7.3.

## Verification

- `cd web && npm run lint && npm run build` pass. The home page renders with the console's
  menu and no price section.
- `cd console/web && bun run typecheck` passes and `bun run test` passes in full: 3,026
  tests across 253 files.
- `node scripts/newapi-apply-options.mjs --dry-run` prints `Price = 82`,
  `USDExchangeRate = 82`, the 18 group ratios and the 16 usable groups, and no `$`-prefixed
  key. `node scripts/newapi-apply-pricing.mjs --dry-run` prices all 60 models, which is
  every model the synced channels serve.
- The 18 group names were compared byte for byte against `GroupRatio` and
  `UserUsableGroups` read from `corecode.live/api/option/`; the sets match exactly.
- `node scripts/verify-agent-notes.mjs`, `node scripts/lessons.mjs check` and
  `node --test scripts/lessons.test.mjs scripts/clean-worktrees.test.mjs` pass.

## Risks

- **The ratios are placeholders.** Every group bills at CoreCode's ratio against ruble base
  prices until they are retuned. No customer is affected yet, and the file says so, but this
  is the first thing to revisit.
- **`default` stops working as a group.** Five test tokens resolve to it today and will stop
  finding a channel once the sync runs. That is CoreCode's behaviour, chosen deliberately;
  if a Russian signup should instead get something usable without picking a group, add
  `default` back to `UserUsableGroups` and give the channels that group.
- **The site reads an option it does not own.** A rename of `HeaderNavModules` upstream would
  drop the site to its fallback bar rather than break it, which is the intended failure, but
  it is one more thing to check on a vendor update; the checklist in `docs/ARCHITECTURE.md`
  now names it.
