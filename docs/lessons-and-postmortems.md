# Lessons and postmortems

A lesson is a reusable corrective action: a check that prevents a class of mistake. A
postmortem is the factual record of one incident. They answer different questions, so they
live in different places.

## When to write one

Record a lesson after any of these:

- a correction you had to make twice;
- a verification that reported success while the thing was broken;
- an unsafe near miss that would have reached production;
- a repair whose cause was not the first thing it appeared to be.

A routine fix with an obvious cause takes no lesson. State why none applies instead.

A material incident — one that reached customers, lost data or money, or required a
rollback — also records a postmortem under `docs/postmortems/`, from
[the template](../templates/learning/postmortem.md). The postmortem holds the timeline and
the facts. The lesson holds the check that stops it recurring.

## Form

A lesson covers one area of work, so a task opens one or two of them. Each is a file under
`lessons/`, named for that work, in the shape of [the template](../templates/learning/lesson.md):

- **Trigger** names the tasks, paths and symptoms the lesson covers.
- **Correct action** has one subsection per check: the rule, and the command a reader can run.
- **Failure**, **Prevention** and **Escalation** have one bullet per check, in the same order,
  and **Evidence** one bullet per event.

Record a new incident in the lesson whose trigger covers its task: add its event, then extend
the check it bears on, or add a subsection when the check is new. Add a file only when no
lesson covers the task, and say in the change why none does. Evidence is a link: a commit, a
pull request, a CI run.

`node scripts/lessons.mjs check` fails above 16 active lessons, 2,000 prose words in one
lesson, or 24,500 in all of them. Meet a limit by merging, condensing or retiring checks, not
by splitting a lesson.

## How lessons get applied

Before implementing, list the lessons and open every one whose trigger covers the task:

```sh
node scripts/lessons.mjs list
node scripts/lessons.mjs list --query "deploy health check"
```

A query term matches the start of a word in a title, a tag, the trigger or a check heading.
The wording of a lesson rarely matches the wording of a new task: read the titles before
concluding that none applies. Report the lesson ids applied and the check each became.

## Assessment and retirement

A lesson's `assessed` date records its last prevention review: which of its checks can move
into a test, a CI step, a script or a standing rule. Three events after that date mark the
lesson `assessment-needed`. A check whose failure mode can no longer occur leaves its lesson
in a change that says what removed the hazard; a lesson with no check left is marked retired,
not deleted. A check that keeps reappearing belongs in a test or a CI step.
