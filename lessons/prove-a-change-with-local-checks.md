# Lesson: Prove a change with local checks

```json
{
  "id": "prove-a-change-with-local-checks",
  "scope": "workspace",
  "owner": "iskra-maintainers",
  "status": "candidate",
  "tags": ["check", "lint", "format", "typecheck", "zsh", "shell", "exit-status", "console", "upstream", "worktree"],
  "events": [{
    "id": "2026-12-09-console-lint-read-from-its-tail",
    "date": "2026-12-09",
    "repository": "CoreCodeAI/iskra",
    "evidence": [
      "https://github.com/CoreCodeAI/iskra/pull/4"
    ]
  }]
}
```

## Trigger

Running lint, format, typecheck or test commands to prove a change before a pull request or a
merge, especially under `console/`, and any check run from zsh. Symptoms: a check reported as
failing on one line, an empty exit status such as `rc=`, or a failure blamed on a change that
did not touch the file.

## Failure

- **Read the whole result, not its tail.** 2026-12-09: while verifying PR #4, `bun run lint`
  in `console/web` was piped through `tail -5`. The one error shown, in
  `scripts/sync-i18n.mjs`, was reported as the lint failure. The same tree has 147 errors in
  87 files.
- **Take the exit status from the command, not the pipeline.** The same runs printed
  `${PIPESTATUS[0]}`, which zsh does not set, so every check showed `rc=` with no status.
- **Attribute a console failure before fixing it.** The proposed fix edited an upstream file
  Iskra had never modified, which would have fixed one error of 146 and added a merge conflict
  to every vendor update.

## Correct action

### Read the whole result, not its tail

Write the output to a file and count the findings before quoting any of them:

```sh
bun run lint > /tmp/lint.txt 2>&1; echo "exit=$?"
grep -c ' error ' /tmp/lint.txt
```

### Take the exit status from the command, not the pipeline

Redirect to a file and read `$?`, which means the same in bash and zsh. zsh's equivalent of
bash's `PIPESTATUS` is `pipestatus`, indexed from 1; do not mix them.

### Attribute a console failure before fixing it

`console/` is upstream New API, and its lint and format checks fail on files Iskra has not
modified. List only the failures in files that differ from `vendor/new-api`:

```sh
cd console/web
bun run lint > /tmp/lint.txt 2>&1
grep ' error ' /tmp/lint.txt | cut -d: -f1 | sort -u | while read -r f; do
  git diff --quiet origin/vendor/new-api HEAD -- "$f" || echo "$f"
done
bun run format:check > /tmp/format.txt 2>&1
grep -E '^src/' /tmp/format.txt | while read -r f; do
  git diff --quiet origin/vendor/new-api HEAD -- "$f" || echo "$f"
done
```

Both lists must be empty. Format an Iskra-owned file with `bun run format`, which keeps the
QuantumNous header on line 1, then revert every upstream file it touched. Running `oxfmt`
directly moves imports above that header.

## Prevention

- **Read the whole result, not its tail.** Procedural.
- **Take the exit status from the command, not the pipeline.** Procedural.
- **Attribute a console failure before fixing it.** `AGENTS.md` names the rule under Checks
  and links here. CI does not run console lint or format, because it would fail on upstream
  files.

## Evidence

- `2026-12-09-console-lint-read-from-its-tail`: PR #4 was merged after these checks. Console
  lint and format were red on `origin/main` before it and still are; PR #4 added no failure in
  an Iskra-modified file. The transcript of the mistaken report is not linked.

## Escalation

- **Attribute a console failure before fixing it.** A second occurrence turns the commands
  above into `scripts/console-checks.sh` and adds it to `.github/workflows/governance.yml`.
