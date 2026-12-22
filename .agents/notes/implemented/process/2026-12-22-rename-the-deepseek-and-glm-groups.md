# Agent Note: Rename the DeepSeek and GLM groups as CoreCode did

Status: implemented

## Problem

corecode-app renamed `DeepSeek（官Key）` to `DeepSeek` and `GLM（官Key）` to `GLM` on 2026-12-21.
Iskra's channels are copied from there by corecode-infra's `sync-iskra-channels.py`, which
writes each channel's group list but never the group options. The next sync would have moved
every DeepSeek and GLM channel into groups that do not exist here, and left the two groups on
sale with no channel.

## Decision

Iskra uses the same two names. `GroupRatio`, `UserUsableGroups`, `AutoGroups` and the seven
channels moved on 2026-12-22, in an order that kept both names valid: add the new names beside
the old, move the channels, wait for the 60 s refresh, drop the old names. Ratios and
descriptions are unchanged. No key named either group; keys on `auto` follow `AutoGroups`.

`options.json` and `anchor-prices.json` carry the new names. Past usage logs keep the old ones.

## Alternatives considered

- **Keep the old names and map them in the sync** — every later rename needs another entry, and
  the two consoles show different names for one group.
- **Rename at the next sync** — the options and the channels would change at different moments,
  and requests in between find no channel.
- **Do nothing** — no sync can run without breaking the two groups.

## Consequences

- A group renamed on corecode-app is renamed here before the next sync.
- `AutoGroups` is not in `options.json`; it is set in the console, so a rename has to edit it
  there as well.

## Verification

The options, the channels and the channel abilities were compared before and after: only the
two names changed, with 23 abilities before and after. A playground message in `DeepSeek` was
answered. In `GLM` the request reached the group's channel and the supplier refused all four
models; that supplier had been refusing some of them since 2026-12-21, under the old name.

One save went wrong: a script variable did not reach the browser session, so `AutoGroups` was
written without either group and was restored by the next save. The usage log holds no failed
`auto` request from that window. The later saves used values built and read from a file first.
