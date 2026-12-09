# Iskra API changes to New API

This directory is a modified copy of [New API](https://github.com/QuantumNous/new-api)
(`v1.0.0-rc.52`, see `UPSTREAM`), licensed under the GNU AGPL v3 with the additional
terms in `NOTICE`. The unmodified upstream import lives on the `vendor/new-api` branch;
`git diff vendor/new-api -- console/` shows every change.

Running service: https://iskraapi.com — source: https://github.com/CoreCodeAI/iskra

## Changes (2026-12)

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
- Language: follows the marketing site's `NEXT_LOCALE` cookie, default Russian
  (`i18n/config.ts`); switching language also updates the site (`language-switcher.tsx`).
- Attribution and source link required by AGPLv3 §7 / §13: `components/iskra/attribution.tsx`,
  shown in the sidebar, on auth pages and on public pages.
- Tests adjusted for the dark-only default (`context/__tests__/theme-*.test.ts*`).
- `@fontsource-variable/manrope` and `@fontsource-variable/unbounded` added to `package.json`.
