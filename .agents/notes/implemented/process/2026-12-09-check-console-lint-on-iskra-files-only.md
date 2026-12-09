# Agent Note: Check console lint and format on Iskra-modified files only

Status: implemented

## Problem

`bun run lint` in `console/web` fails with 147 errors in 87 files, and `bun run format:check`
reports 26 unformatted files. Every lint error, and 21 of the format failures, are in upstream
New API files that Iskra has not modified. The other 5 are files Iskra added or modified. With
both checks always red, they could not tell whether a change had introduced a problem.

## Decision

- **Iskra owns only the files it modified.** A change must add no lint or format failure in a
  file that differs from `vendor/new-api`. The commands that list those failures are in
  [the local-checks lesson](../../../../lessons/prove-a-change-with-local-checks.md).
- **Iskra's own files are clean now.** `attribution.tsx`, `iskra-logo.tsx`, `iskra.css`,
  `app-header.tsx` and `public-header.tsx` were formatted with `bun run format`, which keeps
  the QuantumNous header on line 1.
- **Upstream files stay as upstream ships them.** Their failures are left for upstream to fix,
  and they come in with the next vendor update.
- **`scripts/clean-worktrees.mjs` treats `next-env.d.ts` as build output.** `next build`
  writes it into `web/`, and it is ignored by git, so it blocked every worktree that built the
  site from being cleaned up.

## Alternatives considered

- **Fix all 147 lint errors** — about 90 upstream files would differ from `vendor/new-api`.
  Each one would conflict on the next vendor update, and the fix would be undone by it anyway.
- **Turn the failing rules off in `.oxlintrc.json`** — the config is upstream's too. Turning
  rules off also hides the same mistakes in Iskra's own files.
- **Run console lint and format in CI on Iskra-modified files** — CI would need
  `bun install` and a script that does not exist yet. The lesson's escalation adds it if the
  mistake happens again.
- **Do nothing** — the checks stay red and keep being ignored, including when an Iskra file
  breaks them.

## Consequences

- A reviewer runs the lesson's commands, not plain `bun run lint`; nothing enforces it yet.
- Upstream lint and format failures are visible in every run and are not ours to clear.

## Verification

Ran in the task worktree:

- `bun run typecheck` in `console/web`: no type errors.
- The lesson's commands: no lint error and no format failure in an Iskra-modified file.
- `node --test scripts/clean-worktrees.test.mjs`: 7 pass. With the old pattern the extended
  test fails (6 pass, 1 fail), so it does test the change.
- The governance checks before pushing; see the pull request.

The console was not rebuilt or redeployed. Formatting changed only whitespace, wrapping and
import order.
