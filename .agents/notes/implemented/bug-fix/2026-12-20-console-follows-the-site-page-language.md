# Agent Note: The console shows the language of the site page the visitor came from

Status: implemented

## Problem

A visitor reading the Russian home page at `https://iskraapi.com/` who followed «Цены» got
`/pricing` in Chinese. The console has Russian, English and Chinese; it picked the wrong one.

The site and the console decided the language differently. The site shows Russian at `/`
unless the visitor once picked another language in its switcher (the `NEXT_LOCALE` cookie),
and only offers the browser's language in a banner. The console asked i18next for the
language in the order localStorage, `NEXT_LOCALE`, browser. So:

- A visitor who never used the site's switcher carries no `NEXT_LOCALE`. The console fell
  through to the browser and showed Chinese on a Chinese browser, after a Russian page.
- A visitor whose console had ever run in Chinese kept `i18nextLng=zhCN` in localStorage,
  which outranked whatever the site showed afterwards.

## Decision

- **Every site page records its own language.** `web/src/i18n/I18nProvider.tsx` writes
  `iskra_lang=<ru|en|zh>` (one year, `path=/`) on each page. The proxy and the language
  banner keep reading only `NEXT_LOCALE`, so their meaning, an explicit pick, is unchanged.
- **The console reads the site first.** `console/web/src/i18n/site-language.ts` maps
  `iskra_lang`, then `NEXT_LOCALE`, onto an interface language; `i18n/config.ts` asks it
  ahead of localStorage, then the browser, then Russian.
- **The console writes its language back.** On every `languageChanged`, including start-up,
  it writes `iskra_lang`, with `fr`, `ja`, `vi` and `zh-TW` for languages the site lacks, so
  a console-only pick survives a reload. The console switcher still writes `NEXT_LOCALE` for
  Russian, English and Chinese, so the site follows an explicit pick.

## Alternatives considered

- **Write `NEXT_LOCALE` on every site page.** One cookie fewer, but `NEXT_LOCALE` means "the
  visitor chose": the proxy would redirect `/` to a language merely browsed via a search
  result, and the browser-language banner, shown only without the cookie, would never appear.
- **Carry the language in each link (`/pricing?lng=ru`).** Covers only the site's own links,
  not a bookmark or a typed URL, and changes every console URL the site publishes.
- **Drop the browser from the console's order.** A direct visitor to `/sign-in` with no
  cookie would get Russian even on an English browser; the site at least offers a banner.

## Consequences

- The console now shows the language of the last iskraapi.com page, site or console. A
  visitor who picked French in the console and then read the Russian home page returns to a
  Russian console.
- The console's localStorage cache matters only when cookies are cleared.
- A user's saved account language still applies at sign-in, and is then written to
  `iskra_lang` like any other change.

## Verification

- `console/web`: `bun run typecheck`, `bun run test` (254 files, 3033 tests), `oxlint` and
  `oxfmt --check` on the changed files, all clean.
- `src/i18n/site-language.test.ts` starts the console's i18n with `i18nextLng=zhCN` and
  `iskra_lang=ru` and expects Russian; with the old order restored it fails with `zhCN`.
- `web`: `npm run lint` and `npm run build` pass.
- In a browser on localhost (cookies are shared across ports), the built site on one port and
  the console dev server on another: the console cached `zhCN`; after the Russian home page it
  cached `ru`, after `/en` it cached `en`. The console had no backend, so its pages rendered
  empty and the language was read from i18next's cache, not from the page text.
