# Agent Note: Install a release as a mirror, not as an overlay

Status: implemented

## Problem

`deploy/gcp/remote.sh` installed each release with `cp -a "$SRC/." "$DIR/"`, which adds and
overwrites but never removes. A file deleted in the commit being released stayed on the VM
and was still built, so the install drifted further from the commit with every deletion and
`DEPLOYED` named a commit the tree did not match.

On 2026-12-19 that failed a release. The commit deleted `web/src/components/Pricing.tsx`
along with the `pricing` message bundle it reads; the stale copy on the VM compiled against
the new `Dictionary`, which no longer declares `pricing`, and `npm run build` stopped with
`TS2339`. Nothing deployed. CI had passed on the same commit, because CI builds a checkout
of it and the VM did not have one.

The failure mode is quiet in the other direction too: a deleted route or asset keeps being
served, and no check compares the tree with the commit.

## Decision

**The install mirrors the release.** `remote.sh` empties `$DIR` and copies the unpacked
commit in, so the tree on the VM is the commit and nothing else.

Two things in `$DIR` are the host's, and both survive:

- `deploy/.env`, generated on the VM at the first release and never leaving it. It is read
  out before the removal and written back after, at mode 600.
- `DEPLOYED`, the commit a release records once the stack is healthy. The removal skips it.

Everything else under `$DIR` is the commit. The databases are not there: Postgres, Redis,
new-api's data and logs, and Caddy's state are named Docker volumes, untouched by this.

Nothing is removed until the replacement is known to be a release: `deploy/compose.yaml`,
`deploy/Caddyfile` and `web/package.json` must exist in the unpacked archive first, so a
truncated transfer leaves the running install alone. The removal is in place rather than a
directory swap, because `deploy/Caddyfile` is a bind mount: a swap would keep the container
on the old inode while the path looked current.

## Alternatives considered

- **`rsync -a --delete` from the unpacked release.** The same result in one command, and
  the honest first choice. It needs `rsync` on the VM, which the image does not install and
  this script otherwise never requires; `--delete` with an `--exclude` for `.env` is also
  one typo away from deleting the secret it is meant to protect.
- **Delete only the files the previous commit had and this one does not.** It needs the
  previous commit's file list on the VM, which is another piece of state to keep correct,
  and it is wrong the first time it is out of step.
- **Leave it, and have CI build the site image instead.** The console is already built and
  pushed as an image; the site is built on the VM from source. Moving it to an image is a
  larger change worth making on its own terms, and until then the drift stays.
- **Do nothing and delete the stale file by hand.** It fixes one release. The next deletion
  fails the same way, with no sign of why.

## Consequences

- An install is now the commit it names. A file deleted in a commit is gone from the VM at
  the next release, and `DEPLOYED` can be trusted against the tree.
- A release does more disk work: the tree is removed and rewritten rather than overlaid.
  The tree is small beside the Docker build that follows it.
- Anything an operator leaves under `$DIR` by hand is removed at the next release. That is
  the point, but it means a one-off file belongs somewhere else on the VM.
- `deploy/.env` is now read and rewritten on every release rather than only appended to. It
  is copied, not moved, so a failure between the two leaves the original in the temporary
  file rather than nowhere.

## Verification

- `bash -n deploy/gcp/remote.sh`, `bash -n deploy/gcp/bootstrap.sh`.
- The release that exposed this: `CoreCodeAI/iskra-release` run 50479979428, which failed in
  `npm run build` on a `Pricing.tsx` the commit had deleted.
- Re-released on the same commit after the change and confirmed the site answers and the
  deleted file is gone from the VM.
