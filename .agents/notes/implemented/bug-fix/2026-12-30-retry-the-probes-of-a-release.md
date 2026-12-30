# Agent Note: Retry both probes that end a release

Status: implemented

## Problem

`deploy/gcp/remote.sh` ends by asking the console and the site through Caddy, once each. It waits
for the console's health check first, which passes at once when a release leaves the console alone.
The probes then reach a site or a Caddy that started less than a second earlier. On 2026-12-30 two
releases were reported failed, and not recorded in `DEPLOYED`, while the site was up. A release that
fails there also skips the notice to Yandex.

## Decision

Both probes run one `curl` command that retries ten times, two seconds apart, on every error.

## Alternatives considered

- **Sleep before the probes** — it delays every release and still guesses how long a start takes.
- **`docker compose up --wait` with health checks for the site and Caddy** — it does not cover the
  restart of Caddy that follows, and changes the stack for a fault of the script.

## Consequences

A site that is really down fails the release about twenty seconds later than before.

## Verification

The command run on a workstation against a server that breaks the first connections, then answers
502, then 200; and against a closed port, where it fails. The VM's curl is 7.88.1, and
`--retry-all-errors` exists since 7.71. No release has run with it yet.
