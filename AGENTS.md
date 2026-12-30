# AGENTS.md — Iskra repository entry

Iskra is one repository: the marketing site (`web/`), our fork of New API (`console/`), the
deployment (`deploy/`) and the scripts that build and sync them (`scripts/`). This file holds
the rules that bind all of them: how a task is developed, where a decision is recorded, and
which checks prove a change. [`README.md`](README.md) maps the directories, and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) describes how a request reaches each part.

The workflow follows `corecode-infra`'s, adapted to a single repository.

## Route the request

- **A change under `console/`** — also read [`console/AGENTS.md`](console/AGENTS.md), and
  [`console/web/AGENTS.md`](console/web/AGENTS.md) for frontend files. They are upstream New
  API's rules and apply inside `console/`. Record every Iskra modification of an upstream
  file in [`console/ISKRA-CHANGES.md`](console/ISKRA-CHANGES.md).
- **A change under `web/`** — also read [`web/AGENTS.md`](web/AGENTS.md).
- **A deployment, environment, secret or routing fact** — `deploy/` owns it:
  `deploy/compose.yaml`, `deploy/Caddyfile`, `deploy/gcp/` and the New API settings in
  `deploy/new-api/options.json`.

## Development workflow

1. **Sync before starting.** In the main checkout, `git fetch origin`. If it is clean and on
   `main`, fast-forward it. If it is dirty, on another branch, or carries local commits, say
   so and leave it. Never stash, reset, or switch it to make a sync pass.
2. **Apply lessons before implementation.** Read [`LESSONS.md`](LESSONS.md), list the
   lessons (`node scripts/lessons.mjs list`), and open every one whose trigger covers the
   task. Turn each of its checks that applies into an explicit check.
3. **Work in a worktree.** Branch from `origin/main` into `~/.worktrees/iskra/<task>`:

   ```sh
   git worktree add -b fix/<topic> ~/.worktrees/iskra/<topic> origin/main
   ```

   Never edit the main checkout for a task, and never place a worktree inside this
   repository. Worktrees share one stash: never run `git stash` while another worktree is in
   use; compare with the base in a detached worktree instead. Install dependencies in each
   worktree (`web/`: `npm ci`; `console/web/`: `bun install`); they are not shared.
4. **Record the decision in the same change.** A non-trivial change carries an Agent Note
   (see below).
5. **Capture before completion.** After a correction, a repeated repair, a false
   verification, or an unsafe near miss, record it in the lesson whose trigger covers the
   task, as an event and a new or extended check, or state why none is reusable. Report the
   lesson ids applied and the checks they became.
6. **Open a pull request** against `main`; do not push to `main` directly.
7. **Clean up after the merge.** From the main checkout, run
   `node scripts/clean-worktrees.mjs`, then
   `node scripts/clean-worktrees.mjs --remove --branch <name>`. Report anything it keeps
   rather than forcing it.

## Agent Notes

A change is non-trivial when it alters behavior, architecture, the process or toolchain,
the testing strategy, a deployment, or an on-disk, wire, or configuration format. Such a
change records its rationale as an Agent Note under `.agents/notes/` in the same pull
request, from [the template](.agents/notes-template.md). Layout, classes and lifecycle are in
[`docs/notes/README.md`](docs/notes/README.md).

Notes about `console/` also go in the root `.agents/notes/`, never inside `console/`: that
tree merges from upstream on every vendor update.

## Writing documents

Every document follows [`docs/documentation-standard.md`](docs/documentation-standard.md).
This guide, lessons and Agent Notes are written in English. A product document keeps the
language it was written in; script messages are Chinese.

## Checks

Governance checks use the Node standard library and run in CI
(`.github/workflows/governance.yml`):

```sh
node scripts/verify-agent-notes.mjs
node scripts/lessons.mjs check
node --test scripts/lessons.test.mjs scripts/clean-worktrees.test.mjs
node scripts/anchor-prices.mjs --check
node --test scripts/anchor-prices.test.mjs
node --test scripts/newapi-apply-pricing.test.mjs
node --test scripts/arrival.test.mjs
node --test scripts/price-list.test.mjs
python3 scripts/indexnow.test.py
bash -n deploy/gcp/*.sh scripts/*.sh
git diff --check
```

Run the checks of each part a change touches:

```sh
cd web && npm run lint && npm run build
cd console/web && bun run typecheck && bun run test
cd console && make test        # or `go test` on the touched packages
```

`bun run lint` and `bun run format:check` in `console/web` fail on upstream New API files
that Iskra has not modified. Leave those to upstream. A change must add no failure in a file
that differs from `vendor/new-api`; the commands that list those failures are in
[the local-checks lesson](lessons/prove-a-change-with-local-checks.md).

Merging to `main` deploys: `.github/workflows/ci.yml` runs the console checks and hands the
commit to the private `CoreCodeAI/iskra-release`, which builds the console image on the org's
GCP runners and deploys `iskra-1` once `gate`, `console-go` and `console-web` pass. Nothing is
pinned by hand. `deploy/gcp/deploy.sh` redeploys or rolls back by hand; `iskra-deposit` is
deployed by hand only (`deposit/README.md`).

Report only commands that actually ran.
