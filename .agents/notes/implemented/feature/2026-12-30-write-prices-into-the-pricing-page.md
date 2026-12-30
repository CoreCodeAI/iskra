# Agent Note: Write the prices into the console's /pricing page before its JavaScript runs

Status: implemented

## Problem

`/pricing` is the only page with every price, and `sitemap.xml` lists it. It is the console's
JavaScript shell: its HTML had the title «Искра API», the description of the account area, no
heading and no price. A crawler or an assistant that does not run JavaScript read an empty page.

## Decision

- **The site answers `/pricing` with the console's own shell plus a price list.**
  `web/src/app/pricing/route.ts` fetches the shell from New API on every request, sets a title,
  a description and a canonical address, and puts a Russian price list before `#root`. `#root`
  itself stays empty, because the console starts only when it is.
- **The console takes over as before.** A small observer removes the list as soon as the console
  has rendered into `#root`. A browser that has signed in, or that reads another language, gets
  the shell unchanged.
- **Prices are computed, not written.** `web/src/lib/price-list.ts` turns `/api/pricing` into
  rubles: base price, times the group's ratio, times `price` from `/api/status`. It reads the
  billing expressions Iskra sells with. An expression of another shape leaves the model out.
- **Words about paying live in `web/src/content/payment.ts`** and nowhere else in these pages.
- **Caddy sends only the exact path `/pricing` to the site** and falls back to the console while
  the site does not answer. `/pricing/<model>` stays the console's and is not indexed.

## Alternatives considered

- **A separate Next.js price page at `/pricing`, with the console's board moved elsewhere.** The
  console's menu, its links and shared `/pricing?model=…` addresses all point at the board, so
  moving it changes how customers use it.
- **Render the list in the Go server.** That is `corecode-app`, shared with other sites, and its
  release is not tied to this repository.
- **Prerender the page in a headless browser.** One more service to run, for data that is one
  request away.
- **Do nothing** — the page stays in the sitemap with nothing on it to index.

## Consequences

- The release that ships a changed Caddyfile restarts Caddy, which cuts requests in progress.
- After its JavaScript runs, the console still sets its own tab title.
- A new way of writing a billing expression needs `price-list.ts` to learn it. Until then the
  model is missing from the static list and still on the console's board.
- If the console changes `<div id="root"`, the page falls back to the plain shell.

## Verification

- `node --test scripts/price-list.test.mjs`, `npm run lint` and `npm run build` in `web/`.
- `deploy/Caddyfile` in Caddy 2.10.2 with the built site and the live console behind it: `/pricing`
  has the prices and no `X-Robots-Tag`; `/pricing/deepseek-flash`, `/blog` and `/sign-in` keep
  `noindex`; with the site stopped, `/pricing` still answers 200 with the console's shell.
- On 2026-12-30 the static list was compared with the console's rendered board, group by group:
  all 306 figures the board prints are the same. The board shows Kling's prices only in a
  dialog, so those 25 were checked against the billing expression.
- The page served on the real origin in a browser: the list shows first, the console replaces it
  after its scripts load, and nothing is left behind. Without JavaScript the list fits 1280, 390
  and 320 px.
