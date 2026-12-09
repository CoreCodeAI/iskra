# Lesson: Deploy a service to its VM

```json
{
  "id": "deploy-a-service-to-its-vm",
  "scope": "workspace",
  "owner": "iskra-maintainers",
  "status": "candidate",
  "tags": ["deploy", "health-check", "pipefail", "sigpipe", "grep", "shell", "docker", "deposit", "gcp"],
  "events": [{
    "id": "2026-12-09-deposit-health-check-failed-on-sigpipe",
    "date": "2026-12-09",
    "repository": "CoreCodeAI/iskra",
    "evidence": [
      "https://github.com/CoreCodeAI/iskra/commit/1887e566ea5c7ff038e35f244e7c387e011995bd"
    ]
  }]
}
```

## Trigger

Writing or changing a deploy or health-check script under `deploy/` or `deposit/deploy/`,
or any shell script that runs under `set -o pipefail`. Symptoms: a deploy reports the
service unhealthy while its logs show it serving, or a check passes and fails on the same
state from run to run.

## Failure

- **Do not end a pipefail pipeline with `grep -q`.** 2026-12-09: the deposit deploy's health
  check piped `docker logs` into `grep -q`. `grep -q` exits at the first match; `docker logs`
  then wrote into a closed pipe, died of SIGPIPE, and `pipefail` turned that into a failed
  check, so a serving container was reported unhealthy.

## Correct action

### Do not end a pipefail pipeline with `grep -q`

Under `set -o pipefail`, a reader that exits early fails the whole pipeline whenever the
writer still has output. Let `grep` read to the end and discard its output instead:

```sh
docker logs iskra-deposit 2>&1 | grep '"msg":"serving"' >/dev/null
```

Find the remaining cases before changing a script:

```sh
grep -rn --include='*.sh' -e '| *grep -q' deploy deposit scripts
```

The same applies to `head`, `grep -m` and any reader that stops before end of input.

## Prevention

- **Do not end a pipefail pipeline with `grep -q`.** Procedural. `deploy/gcp/cloudsql.sh`
  still pipes short `gcloud` listings into `grep -q`; they finish writing before `grep`
  exits, so they have not failed, but they are the same pattern. A CI grep for
  `| grep -q` in `*.sh` would make this mechanical.

## Evidence

- `2026-12-09-deposit-health-check-failed-on-sigpipe`: the commit replaces `grep -q` with
  `grep >/dev/null` in both health-check probes of `deposit/deploy/deploy.sh` and explains
  why in a comment. The failing deploy run itself was not recorded.

## Escalation

- **Do not end a pipefail pipeline with `grep -q`.** A second occurrence adds the grep above
  to `.github/workflows/governance.yml` as a failing step.
