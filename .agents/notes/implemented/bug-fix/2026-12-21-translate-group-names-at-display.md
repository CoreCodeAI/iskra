# Agent Note: Translate group names and descriptions where they are shown, not where they are stored

Status: implemented

## Problem

The console in Russian or English showed group names in Chinese («渠道满血Claude(可外接)»,
«DeepSeek（官Key）») on the price board, the keys page, logs and the wallet. Readers in
Chinese or English saw group descriptions in Russian («Собственный пул полноценных
аккаунтов…»).

Group names come from CoreCode in Chinese. Iskra's operators wrote the descriptions in
Russian. The price board, taken from CoreCode, already passed group text through `groupText`,
which looks the stored text up as a locale key. But Iskra's locale files had no entries for
the names, `groupText` looked up Han text only, and the console's other pages showed the raw
name. CoreCode solved the same problem in its console on 2026-11-13; Iskra took the price
board but not that change.

## Decision

- **The stored name stays Chinese.** A group name is an identifier: the channel sync
  (`corecode-infra` `scripts/sync-iskra-channels.py`) copies each channel's `group` from
  CoreCode by name, and keys, users, group ratios and logs store it. Only its display changes.
- **Display through `groupText` everywhere CoreCode does.** The group-name parts of CoreCode's
  change were taken file by file. Its other parts (plan titles, compact numbers, the Creation
  Studio key name) were left out. Stored values, filters and exports keep the raw name.
- **`groupText` also looks up Cyrillic text**, so a Russian description is its own locale key,
  as a Chinese name is. ASCII text is still left alone, so `default` or `auto` is never
  translated as an English word.
- **Locale entries** for the eight Chinese names (seven from CoreCode, `MiniMax（官Key）` new,
  Traditional Chinese written here; CoreCode keeps Simplified in `zh-TW`) and the sixteen
  Russian descriptions, in all seven locale files.

## Alternatives considered

- **Rename the groups in Russian or English.** Breaks the channel sync, which matches groups
  by CoreCode's name, and every key already bound to a group.
- **A per-group JSON option with a name and description per language.** Lets an operator edit
  translations in the admin, but needs a backend change and an admin form in the fork, and
  CoreCode would not share it.
- **Write the descriptions in Chinese, like CoreCode.** Iskra's operators and most readers
  work in Russian; they would edit text they cannot read.

## Consequences

- A new group, or an edited description, shows untranslated until its locale entries are
  added. It falls back to the stored text; nothing breaks. `lib/__tests__/group-text.test.ts`
  lists the groups on iskraapi.com; add a new group there with its entries.
- The keys page and logs show the translated name, but a reader who searches or filters by
  group still uses the stored name.

## Verification

- `console/web`: `bun run typecheck`; `bun run test` (256 files, 3047 tests).
- `lib/__tests__/group-text.test.ts` checks every group on iskraapi.com on 2026-12-21 in all
  seven languages. With the Han-only `groupText` restored, 8 of its 11 tests fail.
- `bun run lint` and `bun run format:check` report nothing in a changed file.
- Not checked in a browser before merge: the console needs a backend to render these pages.
