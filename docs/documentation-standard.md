# Documentation standard

How a fact gets to the document that owns it.

## One owner per fact

Every fact has exactly one home. A second copy is a future contradiction, so a document that
needs another document's fact links to it rather than restating it.

| Fact | Owner |
|---|---|
| Standing rules for agents and the development workflow | [`AGENTS.md`](../AGENTS.md) |
| What each directory is, how to run it | [`README.md`](../README.md) |
| How a request reaches the site, the console and the relay | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Which upstream New API files Iskra modified, and why | [`console/ISKRA-CHANGES.md`](../console/ISKRA-CHANGES.md) |
| Deployment, environments, secrets, routing | `deploy/` and the comments in its scripts |
| Why a decision was taken, and what was traded away | `.agents/notes/` |
| A reusable correction | [`LESSONS.md`](../LESSONS.md) and `lessons/` |
| The facts of one incident | `docs/postmortems/` |

## What earns a document

Write a document when the information is needed more than once, is not obvious from the
code, and would otherwise be reconstructed each time. Do not write one for a plan, a
restatement of the code, or a skeleton with no current behavior in it.

## Structure

A document opens with what it is for. It states current behavior in the present tense. It
names paths and commands exactly, so a reader can run them. It does not narrate how it came
to be written, which review found what, or which options were rejected — rejections belong
in an Agent Note.

Code blocks carry the command that was actually run, not an idealized version of it.

## Prose

One idea per paragraph, no filler transitions, no emphasis by adverb, and no sentence that
only says something is important.

## Budgets

[`scripts/doc-budgets.json`](../scripts/doc-budgets.json) sets a word ceiling for each
standing document, and `node scripts/verify-agent-notes.mjs` fails when one is exceeded. When
a ceiling is hit, move detail to the document that owns it, or condense. Raise the ceiling
only when the words genuinely need the space.
