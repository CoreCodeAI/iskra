# Agent Note: Run corecode-app's server image, pinned by digest, with Iskra's site options

Status: proposed

## Problem

`console/` is a second fork of New API, an rc.52 import that takes `corecode-app`'s features by
hand: the price board, the chain deposit, the credit history and the translated group names.
Each copy is redone and then drifts, and every upstream release is merged twice. The
deployment's settings drift as well. On 2026-12-21 `iskraapi.com/api/status` reported email
verification and Turnstile off, `localhost` among the passkey relying-party ids, and a status
page with no monitors.

The decision to serve Iskra from `corecode-app` binds both repositories, so it is recorded in
`corecode-infra`:
[Serve Iskra's console from corecode-app, configured by site options](https://github.com/CoreCodeAI/corecode-infra/blob/main/notes/workspace/proposed/architecture/2026-12-21-serve-iskra-from-corecode-app.md).
This note covers what changes here.

## Proposal

- **The image is a pin.** `deploy/new-api/image` holds one `corecode-app` server image,
  `europe-north1-docker.pkg.dev/alphafox-506201/iskra/new-api:srv-<tag>@sha256:<digest>`,
  copied into this registry by `corecode-infra`'s `mirror-app-to-iskra.yml`. When the file
  exists, `deploy/gcp/remote.sh` runs it in place of the image it is passed, and
  `deploy/gcp/deploy.sh` passes it. A `corecode-app` merge therefore never deploys Iskra; a
  pin bump here does.
- **`CoreCodeAI/iskra-release` is unchanged.** It keeps building `console/` on every merge
  until `console/` is removed; `remote.sh` ignores that image once the pin exists.
- **A placeholder cannot deploy.** The pin is committed with an all-zero digest. `remote.sh`
  refuses it before installing anything, so the running stack stays up, and `deploy.sh`
  refuses it before uploading.
- **The console comes embedded.** The server image carries its console, and the stack sets no
  `FRONTEND_DIR`.
- **Iskra's site options and the sign-in baseline are code.** `deploy/new-api/options.json`
  adds `SiteTheme`, `SiteDescription`, `SiteDefaultLanguage`, `SiteLanguageCookie`,
  `CanvasStudioUrl`, `PriceBoardCurrencies` and `ConsoleHiddenSurfaces`, plus email
  verification, Turnstile with keys from `deploy/.env`, and passkey ids and origins limited to
  `${SITE_DOMAIN}`. `UpstreamCostSyncEnabled` is false: the channels share CoreCode's supplier
  keys, so the upstream-cost task would copy CoreCode's costs into this database. The rc.52 console does not know the site options, so the file is applied
  only after the pinned image runs.

The cutover order is the infra note's: rehearse on a restored copy of the database, back up,
deploy the pin, apply the options, then run `check-site-baseline.py`. `console/` and its CI
stay until two weeks pass without a rollback.

## Alternatives considered

- **Change `iskra-release` to read the pin** — a second repository's release path changes in
  the same cutover, and the private repository's change cannot be reviewed beside this one.
  `remote.sh` already runs from the commit being deployed.
- **Put the image reference in `deploy/.env` by hand** — the running version would live on the
  host only, and a rollback would have no commit to return to.
- **Pull from CoreCode's `derouter` registry** — `iskra-1`'s account would read every CoreCode
  image.
- **Do nothing** — every `corecode-app` feature is ported by hand again.

## Acceptance criteria

- With a real digest in `deploy/new-api/image`, a merge deploys and `remote.sh` prints
  "running the pinned corecode-app server".
- `docker inspect` of `new-api` on `iskra-1` shows the pinned reference.
- After `node scripts/newapi-apply-options.mjs`, `/api/status` reports `site_theme` "iskra",
  `email_verification` and `turnstile_check` true, and `passkey_rp_ids` `["iskraapi.com"]`.
- `corecode-infra`'s `python3 scripts/check-site-baseline.py https://iskraapi.com` passes.

## Risks

- **Email verification with broken SMTP stops all registration.** Send a test mail from the
  console before applying the options.
- **The options script needs the Turnstile keys.** It stops at the first missing `${VAR}`, so
  none of the file is applied until the widget's keys are in `deploy/.env`.
- **A rollback after migration needs the database backup.** Pinning back the previous console
  image alone is not known to work on the migrated schema.
