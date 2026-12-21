# Agent Note: Fall back to English for a missing string; keep Russian as the default language

Status: implemented

## Problem

The English price board showed Russian: «Claude, созданный для Claude Code», «множитель
2.1x», «Около 33%». The Chinese board showed one English line, «Input price: low to high».
Outside Chinese, the board showed the `自建` mark and the vendor `智谱` in Chinese.

The console's i18next had `fallbackLng: 'ru'`, set by the brand change so the console
defaults to Russian. But `fallbackLng` is also what a missing string falls back to, and
upstream's `en.json` leaves out strings whose key is already the English text (54 of the
strings the console uses). Every one of them showed in Russian to an English reader.
Separately, the price board's strings taken from `corecode-app` missed the ones looked up
through a constant table and the CNY explainer, so those had no entry in any language, and
the vendor name was printed as stored.

## Decision

- **`fallbackLng: 'en'`, as upstream has it,** so a missing string shows its English key.
- **Russian stays the default** through a last detector, `iskraDefault`, after the site
  cookie, the cached pick and the browser. A visitor with no cookie and an unsupported
  browser language still gets Russian.
- **Entries for every string the console uses that Iskra lacked**, taken from
  `corecode-app`'s locale files where it has a translation. The French and Vietnamese ones it
  leaves in English, and the vendor `智谱`, were translated here. `en.json` also gains the 54
  English entries, so English no longer depends on the fallback at all.
- **The vendor name goes through `groupText`** on the price board, the model card and the
  model details.

## Alternatives considered

- **Keep `fallbackLng: 'ru'` and fill `en.json` with every key.** The next upstream string
  missing from `en.json` would show Russian again; upstream adds them without English
  entries.
- **`fallbackLng: { en: [], default: ['ru'] }`.** Fixes English, but a Chinese or French
  reader would still see Russian for a missing string, where English is the better guess.

## Consequences

- A string missing from a locale now shows in English, never in Russian.
- Strings the static scan cannot see (looked up through variables) can still be missed; the
  board's sort and column labels were found by reading the board's constant tables.

## Verification

- `console/web`: `bun run typecheck`; `bun run test` (256 files, 3050 tests).
- `i18n/site-language.test.ts`: an English console shows a Russian-only string in English
  (with `fallbackLng: 'ru'` restored it shows «Только по-русски» and fails); a German
  browser with no cookie gets Russian.
- `lib/__tests__/group-text.test.ts`: `智谱` and `自建` in English and Russian.
- `bun run lint` and `bun run format:check` report nothing in a changed file.
