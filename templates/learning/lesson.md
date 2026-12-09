# Lesson: <the area of work it protects, as an action>

```json
{
  "id": "replace-with-stable-kebab-id",
  "scope": "workspace",
  "owner": "iskra-maintainers",
  "status": "candidate",
  "tags": ["replace-with-task-terms"],
  "events": [{
    "id": "replace-with-independent-incident-id",
    "date": "2026-10-13",
    "repository": "CoreCodeAI/iskra",
    "evidence": ["https://example.com/incidents/1"]
  }]
}
```

## Trigger

<The tasks, changed paths, commands and failure signatures this lesson covers.>

## Failure

- **<Check name>.** <Date: what failed and the mistaken assumption, in a sentence or two.
  Separate evidence from hypothesis.>

## Correct action

### <Check name, as an imperative>

<The rule, its limits and authorization requirements, and the command a reader can run.>

## Prevention

- **<Check name>.** <The regression test, gate or authoritative rule that enforces it, or
  "Procedural"; name what is still missing.>

## Evidence

- `<event id>`: <What the linked evidence proves and what remains unverified. Never invent
  alternatives or put secrets in the record.>

## Escalation

- **<Check name>.** <What the next recurrence changes, and why the prior prevention failed.
  The review that `assessment-needed` asks for sets `assessed` in the metadata; a promotion
  adds `promotedTo` and links the authoritative owner.>
