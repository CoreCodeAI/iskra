# Agent Notes

An Agent Note records a decision and the reasoning the code cannot carry: why this route was
taken, and what was given up to take it.

Standing orders live in [`AGENTS.md`](../../AGENTS.md). Current behavior lives in the code
and the documents that describe it. A note is for the decision that would otherwise survive
only in a session or a pull-request comment.

## Where notes live

One tree, `.agents/notes/`, for the whole repository, including decisions about `console/`.
`console/` merges from upstream New API, so nothing Iskra-specific is recorded inside it
apart from [`console/ISKRA-CHANGES.md`](../../console/ISKRA-CHANGES.md).

## Layout and naming

Every note's path encodes two axes: `{lifecycle}/{class}/yyyy-mm-dd-topic-title.md`, for
example `.agents/notes/implemented/feature/2026-12-09-tron-usdt-deposits.md`.

- **Lifecycle** is the top-level folder and is the note's status:
  - `proposed/` — reviewed before implementation, not yet built or only partly built.
  - `implemented/` — the decision shipped. When a later change moves a path or a default,
    update the note in that same change, for facts only. The decision is not rewritten.
  - `rejected/` — considered and declined. Keep it only while its reasoning prevents a
    tempting, meaningful mistake.
  - `archived/` — a sealed historical record with no remaining guidance value.
- **Class** is the nested folder, from a closed set:

| Class | What it covers |
|---|---|
| `feature` | A new user- or model-facing capability |
| `bug-fix` | A defect fix, or a gap a postmortem surfaced |
| `simplification` | Removes code, behavior, or surface area without adding a capability |
| `architecture` | How the parts relate, and the shared runtime vocabulary |
| `process` | Tooling, policy, or workflow around the code, not runtime behavior |
| `testing` | Test infrastructure and strategy |

## What a note contains

Start from [the template](../../.agents/notes-template.md). Line 1 is
`# Agent Note: <the decision>`, line 3 is `Status: <lifecycle>`.

A `proposed/` note has **Problem**, **Proposal**, **Alternatives considered**,
**Acceptance criteria** and **Risks**. When it ships, it moves to `implemented/` and is
rewritten into:

- **Problem** — the concrete condition that made the change necessary, with the evidence.
- **Decision** — what was chosen, stated so a reader could implement it.
- **Alternatives considered** — each rejected option and why. This is the part that earns
  the note: without it a future reader re-opens a settled question.
- **Consequences** — what becomes true, including the costs accepted.
- **Verification** — the commands that ran and what they showed. Name what was not verified.

A `rejected/` note's status reads `Status: rejected — <why>`. Cross-references use relative
Markdown links, never bare numbers, so the gate can check them.

## The gate

`node scripts/verify-agent-notes.mjs` checks the header, the path encoding, the closed class
set, the required sections, every relative link in the notes and the standing documents, and
the word budgets. CI runs it on every pull request.
