# Agent Note: Deploy every main push from the org's GCP runners through a private release repository

Status: implemented

## Problem

A merge to `main` deployed nothing. Someone ran `scripts/console-build.sh` by hand, committed
the image pin it wrote into `deploy/compose.yaml`, and ran `deploy/gcp/deploy.sh` from a
laptop. PR #7 sat merged and undeployed until a person did all three. CI ran only the
governance gate, so nothing tested the console before it shipped.

The maintainer wants `main` deployed automatically by the org's GCP runners. Those runners
(runner group `Default`) do not admit public repositories, and iskra must stay public: the
console's footer links its AGPL source to it. A fork pull request in a public repository
can point a job at the pool and run any code on a machine with production reach.

## Decision

CoreCode's answer to the same constraint (corecode-app dispatching corecode-infra's
`release-app.yml`), applied to iskra:

- **iskra checks and dispatches.** `.github/workflows/ci.yml` runs `console-go`
  (`go test ./...`) and `console-web` (typecheck and tests) on GitHub-hosted runners. On a
  main push it dispatches `release.yml` in the private `CoreCodeAI/iskra-release` with
  the commit. The token `ISKRA_RELEASE_DISPATCH_TOKEN` can only run that repository's
  Actions, and forks never receive it.
- **iskra-release builds and deploys on the pool.** It refuses a commit that is not on
  iskra `main`. It builds `console/` with buildx, tagged by the `console/` tree, and skips
  the build when that tag exists. It waits for `gate`, `console-go` and `console-web`. It
  skips a commit older than the live one. It then ships `git archive` over an IAP tunnel
  with a pinned host key.
- **One deploy path for CI and people.** `deploy/gcp/bootstrap.sh` unpacks the release as
  root and runs `remote.sh`. That script writes `CONSOLE_IMAGE` (by digest) into
  `deploy/.env`, restarts the stack and checks health. It records the commit in
  `/opt/iskra/DEPLOYED` only once `new-api` is healthy and the site answers through Caddy.
  `deploy.sh` uses the same scripts by hand. No pin is committed any more.
- **Least privilege.** Service account `iskra-release` comes through its own provider
  `github-iskra`, limited to `CoreCodeAI/iskra-release` on `refs/heads/main`, so CoreCode's
  provider is unchanged. It may push to the `iskra` repository, view `iskra-1`, and open
  IAP only to `iskra-1` port 22. A dedicated SSH user deploys.
- **`iskra-deposit` stays manual.** It holds the seed, and only the owner deploys it.

## Alternatives considered

- **Put the workflow in corecode-infra** — no new repository, but Iskra's deploy would
  share CoreCode's credentials and permissions.
- **Deploy from iskra on GitHub-hosted runners** — workable, because a provider limited to
  `refs/heads/main` gives forks no credentials. It does not use the GCP runners the
  maintainer asked for, and it loses their kept build cache.
- **Make iskra private** — it would break the AGPL source offer the console links to.

## Consequences

- Merging is deploying. A change that must not ship yet must not merge.
- A dispatch needs the PAT: if it expires, CI fails at `release` and nothing deploys.
- The marketing site is still built on `iskra-1` by `docker compose up --build`.

## Verification

- The release workflow's `resolve` and `publish` ran on the pool for 41aa54f: WIF login,
  the main check, the tree tag and the buildx push.
- The SSH identity reached `iskra-1` through IAP with the pinned host key and has sudo.
- The full path, deploy included, runs on the merge of this change; its run is linked in
  the pull request.
