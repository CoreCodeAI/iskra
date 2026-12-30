# Agent Note: Tell Yandex which pages a release changed

Status: implemented

## Problem

On 2026-12-30 Yandex answered `site:iskraapi.com` with no result. Nothing on the site keeps its
crawler out: `robots.txt` allows it, the pages in `sitemap.xml` answer YandexBot's user agent
with 200, carry no noindex and name themselves as canonical. The domain was registered on
2026-12-07 and nothing tells Yandex that it exists or that a page is new.

## Decision

- **A release reports changed pages through IndexNow.** `deploy/gcp/remote.sh` runs
  `scripts/indexnow.py` after the stack is healthy and the commit is recorded as live.
- **What counts as changed is what a search engine reads**: the title, the description and the
  text of `<main>`, without `<time>`. The script reads the live pages the sitemap lists and
  compares their hashes with those the last accepted submission left on the VM, in
  `/var/lib/iskra/indexnow.json`. The first run submits every page.
- **The check that the site answers is retried for twenty seconds.** The notice depends on it, and
  a release that changes only the site reaches it before the new container listens.
- **The notice goes to `yandex.com/indexnow`.** The engines that take part share what they
  receive.
- **The key is a public file**, `web/public/<key>.txt`, which Caddy routes to the site.
- **A failure never fails the release.** The state file changes only after an accepted
  submission, so a failed one is tried again with the next release.

## Alternatives considered

- **Compare the commits, as corecode-infra does.** Its pages are files in git. Here they are
  rendered from messages, components and live prices, so a diff does not say which page changed.
- **Submit the whole sitemap on every release.** IndexNow asks for changed addresses only.
- **Run it in `iskra-release`.** The state would need a store of its own, and a release by hand
  with `deploy/gcp/deploy.sh` would report nothing.
- **Wait for the crawler to find the sitemap.** Nothing is known to link to the site yet.

## Consequences

- An accepted notice means Yandex received the addresses. It does not promise a visit or a place
  in the results.
- Deleting `/var/lib/iskra/indexnow.json` makes the next release submit every page again.
- Changing the key means changing the file, the constant in the script and the Caddyfile
  together; the test fails when they differ.

## Verification

- `python3 scripts/indexnow.test.py`: 9 tests against a stand-in site and a stand-in Yandex.
- A dry run against the live site listed the seven pages of its sitemap. **No notice has been
  sent.** The first one goes out with the release that contains this change.
- `yandex.com/indexnow` can be reached from iskra-1.
- `deploy/Caddyfile` in Caddy 2.10.2: the key's path reaches the site, and other unknown `.txt`
  paths still reach the console.
