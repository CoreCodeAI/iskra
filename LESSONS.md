# Lessons: start here

Each lesson in `lessons/` covers one area of work, such as deploying a service or releasing the console image, and holds every check that work has needed. Before development, list the lessons and open every one whose trigger covers the task; turn the checks that apply into explicit checks. After a correction, a repeated repair, or an unsafe near miss, add it to the lesson that covers the task. Follow [the learning procedure](docs/lessons-and-postmortems.md).

```sh
node scripts/lessons.mjs list
node scripts/lessons.mjs list --query "deploy health check"
```

A candidate is unconfirmed. A promoted entry links its current authority. No match does not mean there is no risk.
