# Agent Note: Fail over to a group's backup channels

Status: implemented

## Problem

On 2026-12-22 two Claude groups answered every playground request with an error.

- `Claude 满血自建号池（仅限 CC）` has several channels, but its first one pointed at a host only
  CoreCode's own network resolves. `RetryTimes` was New API's default of 0, so a request
  stopped at that channel and never reached the working one behind it.
- `Claude Cursor` had one enabled channel, whose supplier answered that it has no channel for
  the model. The group stayed on sale with nothing behind it.

## Decision

- `deploy/new-api/options.json` sets `RetryTimes` to 3, the value corecode-app runs with.
- `channel_affinity_setting.rules` holds corecode-app's two session rules: `codex cli trace` is
  `off` and `claude cli trace` is `prefer`. New API's defaults are strict, which ends a bound
  session's request at its first failure and leaves `RetryTimes` unused for it.
- `Claude Cursor` leaves `UserUsableGroups`, so nobody can pick it. Its `GroupRatio` stays:
  putting the description line back is all it takes to sell the group again.
- The unreachable channel and the Cursor channel are disabled. Channels are rows, not files;
  corecode-infra's `sync-iskra-channels.py` skips channels on internal hosts from the same day.

## Alternatives considered

- **Only disable the unreachable channel** — the group works again, but the next first channel
  to fail takes its group down the same way.
- **Remove `Claude Cursor` everywhere** — the ratio would have to be decided again when a
  supplier returns, and the channel rows still name the group.
- **Do nothing** — two groups on sale fail every request.

## Consequences

- A request whose first channel fails is slower, and can be served by a costlier channel.
- A Claude Code session that moves to another channel loses its prompt cache there and pays to
  write it again.
- The rules carry their pass-through header lists, so a later image's new defaults do not
  reach them.
- The self-built-pool group is served by suppliers here, not by a pool Iskra owns.

## Verification

The settings were applied in the console on 2026-12-22 and read back from the database:
`Claude Cursor` left `UserUsableGroups` and no other group setting changed, and the session
rules equal corecode-app's. One playground
message each to `claude-haiku-5-5` and `claude-sonnet-5-5` in the self-built-pool group was
answered by the supplier channel. `/api/pricing` no longer lists `Claude Cursor`.
