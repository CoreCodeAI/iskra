# Agent Note: Develop Iskra in worktrees, with Agent Notes and lessons gated in CI

Status: implemented

## Problem

Iskra had no standing rules for agents at its root. The only `AGENTS.md` files were upstream
New API's (`console/`) and the one `next dev` writes (`web/`). Work happened in the main
checkout on feature branches, so a second task had to wait or stash. The reasons for a
decision, such as why deposits are credited only, lived in commit messages and sessions, and
a repaired mistake, such as the deposit health check failing on SIGPIPE, left no check that a
later task would find.

`corecode-infra` solved the same problems for CoreCode with a worktree-per-task workflow,
Agent Notes and lessons, each enforced by a dependency-free Node gate.

## Decision

- **Adopt the infra workflow, adapted to one repository.** Root `AGENTS.md` carries the
  workflow: sync the main checkout, apply lessons, work in
  `~/.worktrees/iskra/<task>` from `origin/main`, record the decision, capture lessons, open a
  pull request, clean up after the merge. `CLAUDE.md` makes Claude Code read it.
- **Copy the gates, do not reimplement them.** `scripts/verify-agent-notes.mjs`,
  `scripts/lessons.mjs`, `scripts/clean-worktrees.mjs` and their tests come from
  `corecode-infra` at `99cdf0b3`. Only names changed: the `gh` override variable is
  `CLEAN_WORKTREES_GH`, and test fixtures name Iskra.
- **One note tree.** `.agents/notes/` at the root holds every decision, including those about
  `console/`, because `console/` merges from upstream and an Iskra file there is a merge
  conflict waiting to happen.
- **CI runs the gates.** `.github/workflows/governance.yml` runs the note, lesson and
  worktree checks, `bash -n` on the shell scripts and `git diff --check` on every pull request.
- **Skills are not copied.** infra's `alphafox-*` skills carry DeepSeek Harness provenance
  and CoreCode-specific procedures; Iskra adopts the rules they encode through
  `docs/documentation-standard.md` instead.

## Alternatives considered

- **Point Iskra at infra's scripts through a sibling checkout** — CI has no sibling checkout,
  and Iskra would break whenever infra changed a script for its own needs.
- **Register Iskra in infra's project registry** — the registry governs CoreCode's
  repositories; Iskra is a separate product with its own deployment.
- **Copy infra's skills too** — they need their upstream manifest, hash checks and MIT
  notices to stay honest, which is more surface than a one-repository project needs now.
- **Do nothing** — every task keeps sharing the main checkout, and rationale keeps
  disappearing into sessions.

## Consequences

- A non-trivial pull request without an Agent Note is out of process; the gate checks the
  notes that exist, not that one was written. A reviewer still has to ask.
- The copied scripts drift from infra's. A fix there is ported here by hand.
- `node scripts/clean-worktrees.mjs` asks `gh` whether a branch's pull request merged, so a
  squash-merged branch is recognized only with `gh` signed in.

## Verification

- `node scripts/verify-agent-notes.mjs`, `node scripts/lessons.mjs check`,
  `node --test scripts/lessons.test.mjs scripts/clean-worktrees.test.mjs`, `bash -n` on the
  shell scripts and `git diff --check` ran locally in the task worktree and passed.
- The CI workflow has not run yet; it runs on this change's pull request.
