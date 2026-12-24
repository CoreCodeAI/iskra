# Lesson: Translate console strings

```json
{
  "id": "translate-console-strings",
  "scope": "workspace",
  "owner": "iskra-maintainers",
  "status": "candidate",
  "tags": ["i18n", "locale", "translation", "console", "fallback", "pricing", "group", "corecode-app"],
  "events": [{
    "id": "2026-12-21-console-pages-showed-the-wrong-language",
    "date": "2026-12-21",
    "repository": "CoreCodeAI/iskra",
    "evidence": [
      "https://github.com/CoreCodeAI/iskra/pull/24",
      "https://github.com/CoreCodeAI/iskra/pull/26"
    ]
  }, {
    "id": "2026-12-24-translations-added-to-the-console-nobody-serves",
    "date": "2026-12-24",
    "repository": "CoreCodeAI/iskra",
    "evidence": [
      "https://github.com/CoreCodeAI/iskra/pull/43"
    ]
  }]
}
```

## Trigger

Taking a console feature or its strings from `corecode-app`, adding a stored value the
console shows (a group, a vendor, a description), or changing `console/web/src/i18n/`.
Symptoms: an English or Chinese page showing Russian, a Russian page showing Chinese, or an
English line on a translated page.

## Failure

- **Find which repository builds the console the site serves.** 2026-12-24: three group
  descriptions were translated in `console/web`, tested and released, and the site kept showing
  Russian. Since 2026-12-22 it serves the console built into the pinned `corecode-app` image.
- **Find every missing string, not only the ones in `t('…')`.** 2026-12-21: the price board
  was taken from `corecode-app` with "227 of 228" strings, counted from `t('…')` calls. Its
  sort labels, cache-column help and `自建` mark are looked up through constant tables, and
  the CNY explainer was new; none had an entry in any language.
- **Check what a missing string falls back to.** The brand change set `fallbackLng: 'ru'` to
  make Russian the default. `en.json` leaves out strings whose key is already English, so 54
  strings showed in Russian on English pages.
- **Translate stored text where it is shown.** Group names (Chinese, from CoreCode), group
  descriptions (Russian, from the admin) and vendor names were printed as stored.

## Correct action

### Find which repository builds the console the site serves

While `deploy/new-api/image` exists, iskraapi.com serves that `corecode-app` image and its own
console. Add the strings in `corecode-app`'s `web/src/i18n/locales/` (eight languages), then move
the pin here to an image that has them. The paths below are the same there, under `web/` instead
of `console/web/`. After the release, look for a new string in the scripts the site serves.

### Find every missing string, not only the ones in `t('…')`

From `console/web/src`, list each string the code passes to `t()` that a locale lacks, then
read the constant tables of the feature (`Record<…, string>` maps of labels) by hand:

```sh
python3 - <<'PY'
import glob, json, re
locales = ['en', 'ru', 'zh', 'fr', 'ja', 'vi', 'zh-TW']
have = {l: json.load(open(f'i18n/locales/{l}.json'))['translation'] for l in locales}
call = re.compile(r"""\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1""")
used = set()
for f in glob.glob('**/*.ts*', recursive=True):
    if '__tests__' not in f and '.test.' not in f:
        used |= {m.group(2) for m in call.finditer(open(f).read())}
for key in sorted(used):
    missing = [l for l in locales if l != 'en' and key not in have[l]]
    if missing:
        print(repr(key), missing)
PY
```

Take a missing entry from `corecode-app`'s locale file of the same language when it has a
real translation there; translate the rest.

### Check what a missing string falls back to

`fallbackLng` stays `en`. Russian is the default through the `iskraDefault` detector in
`i18n/config.ts`. `i18n/site-language.test.ts` fails if a missing string shows in Russian.

### Translate stored text where it is shown

Show it through `groupText` (`lib/group-text.ts`), which looks up Han or Cyrillic text as a
locale key, and add the entries. Never rename the stored value: group names are identifiers
the channel sync and keys carry. A new group goes in `lib/__tests__/group-text.test.ts`.

## Prevention

- **Find which repository builds the console the site serves.** Procedural until `console/` is
  removed.
- **Find every missing string, not only the ones in `t('…')`.** Procedural; the scan above.
- **Check what a missing string falls back to.** `i18n/site-language.test.ts`.
- **Translate stored text where it is shown.** `lib/__tests__/group-text.test.ts` covers the
  groups on iskraapi.com on 2026-12-21.

## Evidence

- `2026-12-21-console-pages-showed-the-wrong-language`: PR #24 (console followed the browser,
  not the site) and PR #26 (group names and descriptions), both checked on iskraapi.com after
  deploy; the pull request adding this lesson fixes the fallback, the missed board strings and
  the vendor name.

- `2026-12-24-translations-added-to-the-console-nobody-serves`: PR #43 released; none of the new
  strings was found in the scripts iskraapi.com served.

## Escalation

- **Find which repository builds the console the site serves.** Remove `console/`.
- **Find every missing string, not only the ones in `t('…')`.** A second miss turns the scan
  into `scripts/console-missing-strings.mjs` and a governance check.
