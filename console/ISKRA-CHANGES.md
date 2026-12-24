# Iskra API changes to New API

This directory is a modified copy of [New API](https://github.com/QuantumNous/new-api)
(`v1.0.0-rc.52`, see `UPSTREAM`), licensed under the GNU AGPL v3 with the additional
terms in `NOTICE`. The unmodified upstream import lives on the `vendor/new-api` branch;
`git diff vendor/new-api -- console/` shows every change.

Running service: https://iskraapi.com — source: https://github.com/CoreCodeAI/iskra

## Changes (2026-12)

### Creation Studio link in the header

- `web/src/hooks/use-top-nav-links.ts`: a «Студия» link after the console link, to
  `https://canvas.iskraapi.com/` (CoreCodeAI/iskra-canvas), opened as an external link.
- `web/src/lib/nav-modules.ts`: a `canvas` key in `HeaderNavModules`, on by default; an
  administrator turns the link off with `canvas: false` in that option.
- Strings: `Creation Studio` in all seven locale files.

### USDT / USDC top-ups through per-user deposit addresses

Ported from CoreCode's New API fork. Each user gets an EVM deposit address from the deposit
service (`../deposit`); whatever USDT or USDC reaches it is credited, one dollar of balance per
coin, and swept to the treasury.

- Backend: `controller/topup_chain_deposit.go` (new: signed calls to the service, address,
  "I've sent it" check, transfer activity, the feed pass that credits),
  `model/chain_deposit.go` (new: tables `chain_deposit_credits` and `chain_deposit_cursors`,
  the credit transaction), `setting/payment_chain_deposit.go` (new: options
  `ChainDepositEnabled`, `ChainDepositAdminOnly`, `ChainDepositApiUrl`,
  `ChainDepositHmacSecret`), wired in `model/option.go`, `model/main.go` (migration),
  `model/topup.go` (payment method `chain_deposit`), `model/system_task.go` and
  `controller/system_task_handlers.go` (a 15-second crediting task),
  `controller/topup.go` (`chain_deposit_available` in the top-up info),
  `controller/payment_webhook_availability.go`, `router/api-router.go`,
  `middleware/access_token_routes.go`, `middleware/rate-limit.go` (`UserPollRateLimit`),
  `service/user_notify.go` (credits and alerts go to the root user's notification channel).
- Tests: `controller/topup_chain_deposit_test.go` (new; `CHAIN_DEPOSIT_TEST_DSN` runs it on
  MySQL or PostgreSQL).
- Frontend: `features/wallet/components/chain-deposit-card.tsx`,
  `components/dialogs/chain-deposit-dialog.tsx`, `components/dialogs/chain-deposit-progress.tsx`,
  `lib/chain-deposit.ts` (+ test) (all new), `api.ts`, `types.ts`, `index.tsx`; strings in the
  seven locale files.
- TRON: the service may list a `tron` network with its own `address`; `tron/USDT` (6 decimals)
  is in the credit allow-list, and the dialog switches between the EVM and TRON addresses
  (`components/dialogs/__tests__/chain-deposit-dialog.test.tsx`).

### Wallet in rubles: USDT presets, bonus tiers, credit history

The add-funds form, when USDT is the only way to pay, takes an amount in the display currency
(rubles at `general_setting.custom_currency_exchange_rate`, 82 per USD) and opens the deposit
address with the coins it takes. Each credit earns the bonus of its tier, read in rubles.

- Backend: `setting/payment_chain_deposit.go` (options `ChainDepositAmountOptions`,
  `ChainDepositBonusTiers`, their parsers and `ChainDepositBonusRate`), wired in
  `model/option.go` (load, update, validation); `model/chain_deposit.go` (the credit adds
  `ChainDepositBonusQuota` and logs it); `controller/topup.go` (both options in the top-up
  info); `controller/topup_chain_deposit.go` (the bonus in the credit notice).
- Tests: `controller/topup_chain_deposit_test.go` (tiers read per credit in rubles; option
  parsing).
- Frontend: `features/wallet/components/chain-topup-section.tsx`,
  `components/recent-credits-card.tsx`, `lib/chain-topup.ts`, `lib/recent-credits.ts` (all
  new, the credit history ported from CoreCode), `components/recharge-form-card.tsx` (a
  `chainTopup` slot in place of the "not enabled" notice), `components/dialogs/chain-deposit-dialog.tsx`
  (the coins to send for the picked amount), `index.tsx`, `types.ts`;
  `components/chain-deposit-card.tsx` removed. Subscription prices show in the display
  currency: `components/subscription-plans-card.tsx`,
  `features/subscriptions/components/dialogs/subscription-purchase-dialog.tsx` (which also
  says to top up first when the balance is short). Strings in the seven locale files; tests in
  `lib/__tests__/chain-topup.test.ts`, `components/__tests__/chain-topup-section.test.tsx`
  and the dialog's test.

### Group names and descriptions in the reader's language

Taken from CoreCode's console, which already shows stored group text through `groupText`.
Group names stay Chinese, as CoreCode names them, because they are identifiers: channels
synced from CoreCode, keys, users and logs carry them. Only their display is translated.

- `lib/group-text.ts` also looks up Cyrillic text: Iskra writes group descriptions in
  Russian, and that text is their locale key.
- Group text shown through `groupText`, from CoreCode: `components/group-badge.tsx`,
  `components/auto-group-order-item.tsx`, `components/model-group-selector.tsx`,
  `features/dashboard/` (`flow-charts.tsx`, `lib/flow.ts`, `types.ts`),
  `features/keys/components/` (`api-key-group-cell.tsx`, `api-keys-mutate-drawer.tsx`,
  `auto-group-order-editor.tsx`), `features/profile/components/profile-header.tsx`,
  `features/usage-logs/components/` (`common-log-mobile-card.tsx`,
  `common-logs-filter-bar.tsx`, `dialogs/details-dialog.tsx`,
  `dialogs/task-details-dialog.tsx`, `dialogs/user-info-dialog.tsx`),
  `features/wallet/components/subscription-plans-card.tsx`. Stored values and filters keep
  the raw name.
- Strings: the eight Chinese group names (seven from CoreCode's locale files, `MiniMax（官Key）`
  new and kept for past logs; Traditional Chinese written here) and the sixteen Russian descriptions, in all seven
  locale files.
- Tests: `components/__tests__/group-badge.test.tsx` (from CoreCode),
  `lib/__tests__/group-text.test.ts` (every iskraapi.com group translated in every language).

### Price board, taken from CoreCode and priced in rubles

`/pricing` is CoreCode's price board in place of upstream's model square: the official price
and the group price side by side, with the saving named. Both forks are on the same upstream
release (rc.52), so the feature was taken whole from `corecode-app`.

- Frontend: `features/pricing/` replaced in full. Upstream's `pricing-sidebar.tsx`,
  `pricing-table.tsx`, `pricing-toolbar.tsx`, `search-bar.tsx`, `model-card-grid.tsx` and
  `hooks/use-filters.ts` are gone; `price-board.tsx`, `billing-explainer.tsx`,
  `model-cta.tsx`, `discount-badge.tsx`, `lib/board-rows.ts`, `lib/billing-discount.ts`,
  `lib/unit-prices.ts`, `lib/price-currency.ts`, `lib/claude-code-estimate.ts`,
  `lib/group-vendors.ts`, `lib/code-samples.ts` and `hooks/use-pricing-url-state.ts` are new.
  Five helpers it depends on came with it: `components/group-mark.tsx`, `lib/group-mark.ts`,
  `lib/group-text.ts`, `lib/document-title.ts`, `hooks/use-document-title.ts`,
  `hooks/use-no-index.ts`.
- `routes/pricing/index.tsx` accepts the board's two extra search parameters, `model` and
  `currency`.
- Iskra's own changes to what was taken: `lib/price-currency.ts` offers rubles (the default
  in every language, being what a customer is charged) and dollars at the reference rate, in
  place of CoreCode's yuan, dollars and Hong Kong dollars, and stores the pick under
  `iskra:pricing-currency`. `isCnyListed` became `isLocallyListed` and `formatYuan` became
  `formatRubles`: both test the base currency, not China. CoreCode's Claude Code banner and
  its ModelTrace fingerprint banner (`model-check-banner.tsx`, which reads a file only
  corecode-infra writes) are removed.
- `features/models/__tests__/model-listing.test.tsx` expects the board's titled tier label
  ("Standard", through `tierDisplayLabel`).
- Strings: 227 of the board's 228 came from `corecode-app`'s locale files, merged into all
  seven; the three reworded for rubles were translated here. Strings the board looks up
  through a constant table (sort order, cache-column help, the `自建` mark) and the CNY
  explainer were missed at first and taken from `corecode-app` later; `More models`,
  `Claude, made for Claude Code` and `× ratio` were translated here for French and
  Vietnamese, which `corecode-app` leaves in English.
- A model's vendor name goes through `groupText` (`price-board.tsx`, `model-card.tsx`,
  `model-details.tsx`), so the stored `智谱` reads as Zhipu outside Chinese.

### Brand

Frontend only (`web/`).

- `web/src/styles/iskra.css` (new): Iskra palette, Manrope / Unbounded typefaces,
  spark-gradient primary buttons, glass cards. Imported from `styles/index.css`.
- Dark-only: `context/theme-provider.tsx`, the boot script in `index.html`; the theme
  switch, theme config drawer and theme commands are removed from the UI.
- Brand: `components/iskra/iskra-logo.tsx` (new) replaces the system logo in the app
  header, public header and auth pages. The logo links to the brand site.
- `/` is the Iskra marketing site (served separately, see `../web`): `routes/index.tsx`
  turns any in-app navigation to `/` into a full page load.
- Auth pages: branded layout (`features/auth/auth-layout.tsx`).
- Language: the language of the iskraapi.com page the visitor came from, read from the
  site's `iskra_lang` cookie, then its `NEXT_LOCALE` pick, ahead of the console's cached
  pick, then the browser, then Russian (`i18n/config.ts`, `i18n/site-language.ts` + test).
  Every language change writes `iskra_lang` back; switching language also updates the site
  (`language-switcher.tsx`). Russian is the default through a last detector, not
  `fallbackLng`: a missing string falls back to English, as upstream does, because
  `en.json` leaves out strings whose key is already the English text.
- Attribution and source link required by AGPLv3 §7 / §13: `components/iskra/attribution.tsx`,
  shown in the sidebar, on auth pages and on public pages.
- Tests adjusted for the dark-only default (`context/__tests__/theme-*.test.ts*`).
- `@fontsource-variable/manrope` and `@fontsource-variable/unbounded` added to `package.json`.
