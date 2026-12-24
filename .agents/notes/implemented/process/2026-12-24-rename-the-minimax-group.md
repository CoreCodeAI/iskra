# Agent Note: Rename the MiniMax group as CoreCode did

Status: implemented

## Problem

corecode-app's MiniMax channels moved from `MiniMax（官Key）` to a group named `MiniMax`, served
by a third-party supplier. corecode-infra's `sync-iskra-channels.py` copies each channel's group
list and never the group options, so a sync would put Iskra's new MiniMax channel in a group that
does not exist here. The Russian description also promised MiniMax's official API, which the new
channel is not.

## Decision

Iskra uses the name `MiniMax` at the same ratio, 0.7. Its description lists the models and the
long-context rule of `minimax-m3`, and makes no claim about the supplier. The rename follows
[the DeepSeek and GLM one](2026-12-22-rename-the-deepseek-and-glm-groups.md): the new name is added
beside the old in `GroupRatio`, `UserUsableGroups` and `AutoGroups`, the channels are synced, and
the old name is removed.

The DeepSeek and GLM descriptions promised the official API as well, and the main channel of both
is now the same third party. They list their models instead.

The descriptions are translation keys. iskraapi.com serves the console built into the pinned
corecode-app image (`deploy/new-api/image`), so the translations it shows are in corecode-app's
`web/src/i18n/locales/`. This change also wrote them to `console/`'s seven locale files, which no
page serves. corecode-app keeps an entry for the name `MiniMax（官Key）`, which past usage logs
still show.

## Alternatives considered

- **Keep the old name** — the sync would have to map it, and the name claims an official key.
- **Rename in one step** — requests between the two writes find no channel.

## Consequences

- A description goes live when the option is written. Readers in other languages see it in Russian
  until corecode-app carries its translation and the pin here moves to an image that has it.
- A model added to one of the three groups is added to its description in the same change.

## Verification

- No customer key named the old group; keys on `auto` follow `AutoGroups`.
- With both names live, the new channel answered an admin test for each of its four models, and
  `MiniMax-M4` answered a request from a key on `auto`, logged in group `MiniMax`.
- Before the old name was removed, no channel, user or other option named it. Afterwards
  `/api/pricing` lists five models in `MiniMax` and no usable group without a model, and a key on
  `auto` was answered by `MiniMax-M4`, `glm-5.4`, `deepseek-v4-pro` and `claude-sonnet-5-6`.
