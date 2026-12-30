# Lesson: Deploy a service to its VM

```json
{
  "id": "deploy-a-service-to-its-vm",
  "scope": "workspace",
  "owner": "iskra-maintainers",
  "status": "candidate",
  "tags": ["deploy", "health-check", "pipefail", "sigpipe", "grep", "shell", "docker", "deposit", "gcp", "caddy", "static-site", "canvas"],
  "events": [{
    "id": "2026-12-09-deposit-health-check-failed-on-sigpipe",
    "date": "2026-12-09",
    "repository": "CoreCodeAI/iskra",
    "evidence": [
      "https://github.com/CoreCodeAI/iskra/commit/1887e566ea5c7ff038e35f244e7c387e011995bd"
    ]
  }, {
    "id": "2026-12-20-canvas-answered-206-to-compressed-requests",
    "date": "2026-12-20",
    "repository": "CoreCodeAI/iskra",
    "evidence": [
      "https://github.com/CoreCodeAI/iskra/pull/22"
    ]
  }, {
    "id": "2026-12-30-release-probed-containers-that-had-just-started",
    "date": "2026-12-30",
    "repository": "CoreCodeAI/iskra",
    "evidence": [
      "https://github.com/CoreCodeAI/iskra/pull/53",
      "https://github.com/CoreCodeAI/iskra/pull/55"
    ]
  }]
}
```

## Trigger

Writing or changing a deploy or health-check script under `deploy/` or `deposit/deploy/`,
or any shell script that runs under `set -o pipefail`. Symptoms: a deploy reports the
service unhealthy while its logs show it serving, or a check passes and fails on the same
state from run to run. Also adding or changing a service that serves static files
(`deploy/canvas/`), or a page that answers `curl` yet stays blank in a browser.

## Failure

- **Do not end a pipefail pipeline with `grep -q`.** 2026-12-09: the deposit deploy's health
  check piped `docker logs` into `grep -q`. `grep -q` exits at the first match; `docker logs`
  then wrote into a closed pipe, died of SIGPIPE, and `pipefail` turned that into a failed
  check, so a serving container was reported unhealthy.
- **Check a static site the way a browser fetches it.** 2026-12-20: `curl
  https://canvas.iskraapi.com/` printed the page, but `curl` sends no `Accept-Encoding`. Every
  browser request reached Caddy 2.10.2's precompressed `file_server` and came back
  `206 Partial Content` with no Range header sent. Only a header dump with
  `Accept-Encoding: br` showed it.
- **Retry a probe of a container that has just started.** 2026-12-30: two releases that left the
  console alone were reported failed while the site was up. One asked the site within a second of
  its start and got a 502; the other asked Caddy 0.4 s after its restart and lost the TLS
  handshake. The commit was not recorded as live either time.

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

### Check a static site the way a browser fetches it

Dump the headers of the page and of one hashed asset with compression on, and expect `200`,
`Content-Encoding: br` and the cache header the Caddyfile sets:

```sh
curl -sS -o /dev/null -D - -H 'Accept-Encoding: br, gzip' https://canvas.iskraapi.com/
```

Then load the page in a browser with a fresh profile and wait until its root element has
content; from a slow link the studio's 2.6 MB chunk takes over 15 s.

### Retry a probe of a container that has just started

`docker compose up -d` and `restart` return before the process listens. `--retry` alone covers a
502 but neither a refused connection nor a broken handshake:

```sh
curl -fsS --max-time 20 --retry 10 --retry-delay 2 --retry-all-errors ...
```

Every probe in the script needs it, not only the one that failed. A release that failed this way
is settled by running the same commit again.

## Prevention

- **Do not end a pipefail pipeline with `grep -q`.** Procedural. `deploy/gcp/cloudsql.sh`
  still pipes short `gcloud` listings into `grep -q`; they finish writing before `grep`
  exits, so they have not failed, but they are the same pattern. A CI grep for
  `| grep -q` in `*.sh` would make this mechanical.

- **Check a static site the way a browser fetches it.** Procedural. `remote.sh` probes
  only the console and the site through Caddy, not the studio.

- **Retry a probe of a container that has just started.** Both probes of `remote.sh` share one
  `curl` command that retries.

## Evidence

- `2026-12-09-deposit-health-check-failed-on-sigpipe`: the commit replaces `grep -q` with
  `grep >/dev/null` in both health-check probes of `deposit/deploy/deploy.sh` and explains
  why in a comment. The failing deploy run itself was not recorded.
- `2026-12-20-canvas-answered-206-to-compressed-requests`: the pull request moves
  `deploy/canvas/Dockerfile` to Caddy 2.11. On iskra-1, 2.11.9 serving the same files with
  the same Caddyfile answered `200`.
- `2026-12-30-release-probed-containers-that-had-just-started`: the releases of both pull requests
  failed in the last step of `remote.sh`, and the same commits released on the second run.

## Escalation

- **Do not end a pipefail pipeline with `grep -q`.** A second occurrence adds the grep above
  to `.github/workflows/governance.yml` as a failing step.
- **Check a static site the way a browser fetches it.** A second occurrence adds a
  compressed-request probe for each static host to `deploy/gcp/remote.sh`.
- **Retry a probe of a container that has just started.** A second occurrence replaces the probes
  with container health checks that `docker compose up --wait` waits for.
