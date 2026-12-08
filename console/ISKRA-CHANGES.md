# Iskra API changes to New API

This directory is a modified copy of [New API](https://github.com/QuantumNous/new-api)
(`v1.0.0-rc.52`, see `UPSTREAM`), licensed under the GNU AGPL v3 with the additional
terms in `NOTICE`. The unmodified upstream import lives on the `vendor/new-api` branch;
`git diff vendor/new-api -- console/` shows every change.

Running service: https://iskraapi.com — source: https://github.com/CoreCodeAI/iskra

## Changes (2026-12)

Frontend only (`web/`); the Go backend is unmodified.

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
