import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, symlinkSync, copyFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isRealDate, MAX_ACTIVE_LESSONS, MAX_CORPUS_WORDS, MAX_LESSON_WORDS, parseLesson } from './lessons.mjs'

const SCRIPT = fileURLToPath(new URL('./lessons.mjs', import.meta.url))
const HEADINGS = ['Trigger', 'Failure', 'Correct action', 'Prevention', 'Evidence', 'Escalation']
const event = (id = 'incident-1', repository = 'iskra-web') => ({ id, date: '2024-02-29', repository, evidence: ['https://example.com/incidents/1'] })
const metadata = overrides => ({ id: 'lesson-1', scope: 'workspace', owner: 'team-web', status: 'candidate', tags: ['routing', 'deploy'], events: [event()], ...overrides })
const markdown = (meta = metadata(), bodies = {}) => `# Lesson: Route deliberately\n\n\`\`\`json\n${JSON.stringify(meta, null, 2)}\n\`\`\`\n\n${HEADINGS.map(name => `## ${name}\n\n${bodies[name] ?? (name === 'Trigger' ? 'When selecting a Preview endpoint.' : 'Inspect the authoritative contract before proceeding.')}\n`).join('\n')}`

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'iskra-lessons-test-'))
  t.after(() => {
    // Only this freshly created temporary tree is eligible for cleanup.
    assert.equal(dirname(root), realpathSync(tmpdir()))
    assert.ok(root.startsWith(join(realpathSync(tmpdir()), 'iskra-lessons-test-')))
    rmSync(root, { recursive: true, force: true })
  })
  return root
}
function put(root, path, content) {
  const target = join(root, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}
function cli(root, command = 'check', extra = [], script = SCRIPT, cwd = tmpdir()) {
  return spawnSync(process.execPath, [script, command, '--root', root, ...extra], { cwd, encoding: 'utf8' })
}
function success(result) { assert.equal(result.status, 0, result.stderr); assert.equal(result.stderr, ''); return result.stdout }
function failure(result, expected) { assert.equal(result.status, 1, result.stdout); assert.match(result.stderr, expected); assert.equal(result.stdout, '') }

// Real subprocesses exercise argument handling, filesystem discovery, and exit status.
test('valid corpus: both scopes, active states, retired validation, generated navigation', t => {
  const root = fixture(t)
  put(root, 'lessons/a.md', markdown())
  put(root, 'docs/lessons/b.md', markdown(metadata({ id: 'lesson-2', scope: 'component', status: 'verified', tags: ['database'] })))
  put(root, 'lessons/c.md', markdown(metadata({ id: 'lesson-3', status: 'promoted', rule: 'Use the contract.', promotedTo: '../AGENTS.md#rules' })))
  put(root, 'lessons/d.md', markdown(metadata({ id: 'lesson-4', status: 'retired', tags: ['obsolete'] })))
  assert.match(success(cli(root)), /4 lessons validated \(including retired\)/)
  const list = success(cli(root, 'list'))
  assert.match(list, /3 active lessons/)
  assert.match(list, /\[candidate\] \[workspace\] tags: routing, deploy/)
  assert.match(list, /\[verified\] \[component\]/)
  assert.match(list, /\[promoted\]/)
  assert.doesNotMatch(list, /obsolete|\[retired\]/)
  const before = readFileSync(join(root, 'lessons/a.md'), 'utf8')
  const index = success(cli(root, 'index'))
  assert.match(index, /^# Lesson index/)
  assert.match(index, /\]\(<docs\/lessons\/b.md>\)/)
  assert.equal(readFileSync(join(root, 'lessons/a.md'), 'utf8'), before)
  assert.deepEqual(readdirSync(root).sort(), ['docs', 'lessons'])
})

test('query uses case-insensitive token OR over title, tags, Trigger and check headings only', t => {
  const root = fixture(t)
  put(root, 'lessons/a.md', markdown(undefined, { Failure: 'UNSEARCHABLE failure detail' }))
  for (const query of ['ROUTE', 'ROUTING', 'PREVIEW', 'absent DEPLOY']) assert.match(success(cli(root, 'list', ['--query', query])), /1 active lessons/)
  for (const query of ['UNSEARCHABLE', 'team-web', 'candidate']) assert.match(success(cli(root, 'list', ['--query', query])), /No results are not proof.*safe/)
})

test('a query token matches at the start of a word, and title and tag matches rank first', t => {
  const root = fixture(t)
  put(root, 'lessons/a.md', markdown(metadata({ id: 'a', tags: ['deploy'] }), { Trigger: 'A decision about the CI pool.' }))
  put(root, 'lessons/b.md', markdown(metadata({ id: 'b', tags: ['pool'] }), { Trigger: 'A specific decision.' }))
  const order = query => [...success(cli(root, 'list', ['--query', query])).matchAll(/<lessons\/(\w)\.md>/g)].map(match => match[1]).join('')
  assert.equal(order('ci'), 'a', '`ci` matches "CI" but not "decision" or "specific"')
  assert.equal(order('pool'), 'ba', 'a tag match outranks a trigger match')
  assert.equal(order('pool deploy'), 'ab', 'a tag and a trigger match outrank one tag match')
  assert.equal(order('decision'), 'ab', 'ties keep alphabetical order')
  assert.equal(order('deploys'), '', 'a token longer than the word does not match')
})

test('a query also matches the check headings under Correct action and names the ones it hit', t => {
  const root = fixture(t)
  const correct = '### Pin the release tag\n\nRead it back.\n\n### Drain before stopping\n\nWait for zero.\n\n```md\n### Fenced heading\n```'
  put(root, 'lessons/a.md', markdown(undefined, { 'Correct action': correct, Failure: 'Stash detail.' }))
  const output = success(cli(root, 'list', ['--query', 'drain stash']))
  assert.match(output, /1 active lessons matching query/)
  assert.match(output, /\n {2}- check: Drain before stopping\n/)
  assert.doesNotMatch(output, /check: Pin the release tag/)
  assert.match(success(cli(root, 'list', ['--query', 'fenced'])), /No matching active lessons/)
  assert.doesNotMatch(success(cli(root, 'list')), /check:/)
})

test('recurrence annotates independently counted incidents or repositories without promotion', t => {
  const root = fixture(t)
  for (const [name, events, needed] of [
    ['one', [event()], false],
    ['two-same', [event('a'), event('b')], false],
    ['three', [event('a'), event('b'), event('c')], true],
    ['two-repos', [event('a'), event('b', 'iskra-console')], true],
  ]) {
    put(root, `lessons/${name}.md`, markdown(metadata({ id: name, events })))
    const output = success(cli(root, 'list'))
    const line = output.split('\n').find(value => value.includes(`<lessons/${name}.md>`))
    assert.equal(line.includes('assessment-needed'), needed)
    assert.match(line, /\[candidate\]/)
  }
  assert.equal((success(cli(root)).match(/assessment-needed/g) ?? []).length, 2)
  put(root, 'lessons/retired.md', markdown(metadata({ id: 'retired', status: 'retired', events: [event('a'), event('b'), event('c')] })))
  assert.equal((success(cli(root)).match(/assessment-needed/g) ?? []).length, 2)
})

test('an assessment date covers the events up to it; only later events count toward the next', t => {
  const root = fixture(t)
  const dated = (id, date, repository = 'iskra-web') => ({ ...event(id, repository), date })
  const before = [dated('a', '2024-01-01'), dated('b', '2024-01-02', 'iskra-console'), dated('c', '2024-03-01')]
  for (const [name, events, needed] of [
    ['covered', before, false],
    ['one-after', [...before, dated('d', '2024-03-02')], false],
    ['three-after', [...before, dated('d', '2024-03-02'), dated('e', '2024-03-03'), dated('f', '2024-03-04')], true],
    ['two-repos-after', [...before, dated('d', '2024-03-02'), dated('e', '2024-03-03', 'iskra-console')], true],
    ['one-repo-two-orgs', [...before, dated('d', '2024-03-02', 'OldOrg/iskra'), dated('e', '2024-03-03', 'CoreCodeAI/iskra')], false],
  ]) {
    put(root, `lessons/${name}.md`, markdown(metadata({ id: name, assessed: '2024-03-01', events })))
    const line = success(cli(root, 'list')).split('\n').find(value => value.includes(`<lessons/${name}.md>`))
    assert.equal(line.includes('assessment-needed'), needed, name)
  }
})

test('aliases keep former ids findable, and each names exactly one lesson', t => {
  const root = fixture(t)
  put(root, 'lessons/a.md', markdown(metadata({ aliases: ['former-route-check', 'former-deploy-check'] })))
  assert.match(success(cli(root, 'list', ['--query', 'former-deploy-check'])), /1 active lessons matching query[\s\S]*<lessons\/a.md>/)
  for (const query of ['former', 'former-deploy']) assert.match(success(cli(root, 'list', ['--query', query])), /No matching active lessons/)
  put(root, 'lessons/b.md', markdown(metadata({ id: 'lesson-2', aliases: ['former-route-check'] })))
  failure(cli(root), /lessons\/b.md: alias former-route-check is also an alias of lessons\/a.md/)
  put(root, 'lessons/b.md', markdown(metadata({ id: 'lesson-2', aliases: ['lesson-1'] })))
  failure(cli(root), /lessons\/b.md: alias lesson-1 is also the ID of lessons\/a.md/)
})

test('check limits the active lessons and each lesson\'s prose, while list keeps working', t => {
  const root = fixture(t)
  for (let i = 0; i <= MAX_ACTIVE_LESSONS; i++) put(root, `lessons/l${i}.md`, markdown(metadata({ id: `lesson-${i}` })))
  failure(cli(root), new RegExp(`${MAX_ACTIVE_LESSONS + 1} active lessons exceed the limit of ${MAX_ACTIVE_LESSONS}`))
  assert.match(success(cli(root, 'list')), new RegExp(`${MAX_ACTIVE_LESSONS + 1} active lessons`))
  put(root, 'lessons/l0.md', markdown(metadata({ id: 'lesson-0', status: 'retired' })))
  assert.match(success(cli(root)), new RegExp(`${MAX_ACTIVE_LESSONS + 1} lessons validated`))
  const prose = 'word '.repeat(MAX_LESSON_WORDS)
  put(root, 'lessons/l1.md', markdown(metadata({ id: 'lesson-1' }), { Failure: `\`\`\`text\n${prose}\n\`\`\`` }))
  success(cli(root))
  put(root, 'lessons/l1.md', markdown(metadata({ id: 'lesson-1' }), { Failure: prose }))
  failure(cli(root), /lessons\/l1.md: \d+ words exceed the limit/)
  success(cli(root, 'list'))
})

test('check limits the words of all active lessons together, so splitting a lesson does not help', t => {
  const root = fixture(t)
  const perLesson = MAX_LESSON_WORDS - 100
  // Count the fixture's own words, so one lesson fewer is always under the limit.
  const words = parseLesson(markdown(metadata({ id: 'lesson-0' }), { Failure: 'word '.repeat(perLesson - 60) }), 'workspace').words
  const count = Math.floor(MAX_CORPUS_WORDS / words) + 1
  assert.ok(count <= MAX_ACTIVE_LESSONS)
  for (let i = 0; i < count; i++) put(root, `lessons/l${i}.md`, markdown(metadata({ id: `lesson-${i}` }), { Failure: 'word '.repeat(perLesson - 60) }))
  failure(cli(root), new RegExp(`active lessons hold \\d+ words, over the limit of ${MAX_CORPUS_WORDS}`))
  put(root, 'lessons/l0.md', markdown(metadata({ id: 'lesson-0', status: 'retired' }), { Failure: 'word '.repeat(perLesson - 60) }))
  success(cli(root))
})

test('empty corpus explicitly reports zero, never a comprehensive pass', t => {
  const root = fixture(t)
  for (const command of ['check', 'list', 'index']) assert.match(success(cli(root, command)), /0 lessons.*no corpus was validated.*not a comprehensive pass/)
})

test('only direct markdown files are scanned; templates and symlinks are not followed', t => {
  const root = fixture(t)
  put(root, 'lessons/a.md', markdown())
  put(root, 'lessons/templates/bad.md', 'invalid')
  put(root, 'templates/new-component/docs/lessons/bad.md', 'invalid')
  put(root, 'lessons/nested/bad.md', 'invalid')
  put(root, 'lessons/ignored.txt', 'invalid')
  put(root, 'elsewhere/bad.md', 'invalid')
  symlinkSync(join(root, 'elsewhere/bad.md'), join(root, 'lessons/link.md'))
  mkdirSync(join(root, 'docs'))
  symlinkSync(join(root, 'elsewhere'), join(root, 'docs/lessons'))
  const output = success(cli(root))
  assert.match(output, /1 lessons validated/)
  assert.match(output, /Skipped symlinks.*lessons\/link.md.*docs\/lessons/)
  for (const command of ['check', 'list', 'index']) {
    assert.match(success(cli(root, command)), /Warning: skipped directories \(flat-only corpus; contents not inspected\): lessons\/nested, lessons\/templates/)
  }
})

test('symlink docs parent and corpus root are not followed', t => {
  const root = fixture(t)
  put(root, 'external/lessons/bad.md', 'invalid')
  symlinkSync(join(root, 'external'), join(root, 'docs'))
  assert.match(success(cli(root)), /0 lessons/)
  symlinkSync(join(root, 'external'), join(root, 'root-link'))
  failure(cli(join(root, 'root-link')), /non-symlink/)
})

test('default root is script parent, independent of current working directory', t => {
  const root = fixture(t)
  mkdirSync(join(root, 'scripts'))
  copyFileSync(SCRIPT, join(root, 'scripts/lessons.mjs'))
  put(root, 'lessons/a.md', markdown())
  const result = spawnSync(process.execPath, [join(root, 'scripts/lessons.mjs'), 'check'], { cwd: tmpdir(), encoding: 'utf8' })
  assert.match(success(result), /1 lessons validated/)
})

test('malformed CLI arguments and missing root fail', t => {
  const root = fixture(t)
  for (const args of [[], ['wat'], ['check', '--root'], ['check', '--root', '--query', 'x'], ['check', '--query'], ['check', '--write'], ['check', '--root', ''], ['check', '--root', root, '--root', root], ['list', '--query', 'x', 'y']]) {
    const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
    assert.equal(result.status, 1, JSON.stringify(args))
  }
  failure(cli(join(root, 'missing')), /existing.*directory/)
  put(root, 'not-directory', 'x')
  failure(cli(join(root, 'not-directory')), /existing.*directory/)
})

const invalidMetadata = [
  ['unknown key', m => { m.extra = true }, /unknown key extra/],
  ...['id', 'scope', 'owner', 'status', 'tags', 'events'].map(key => [`missing ${key}`, m => { delete m[key] }, new RegExp(`${key} is required`)]),
  ['empty id', m => { m.id = ' ' }, /id must be/],
  ['empty owner', m => { m.owner = '' }, /owner must be/],
  ['bad scope', m => { m.scope = 'global' }, /scope must be/],
  ['misplaced scope', m => { m.scope = 'component' }, /scope must be workspace/],
  ['bad status', m => { m.status = 'approved' }, /status must be/],
  ['empty tags', m => { m.tags = [] }, /tags must be/],
  ['nonstring tag', m => { m.tags = [42] }, /tags must be/],
  ['blank tag', m => { m.tags = [' '] }, /tags must be/],
  ['empty events', m => { m.events = [] }, /events must be/],
  ['nonobject event', m => { m.events = [null] }, /must be an object/],
  ['event unknown key', m => { m.events[0].count = 3 }, /unknown key count/],
  ...['id', 'date', 'repository', 'evidence'].map(key => [`missing event ${key}`, m => { delete m.events[0][key] }, new RegExp(`${key} is required`)]),
  ['empty incident ID', m => { m.events[0].id = ' ' }, /id must be/],
  ['duplicate incident', m => { m.events.push(event()) }, /duplicate incident ID/],
  ['duplicate incident padded', m => { m.events.push(event(' incident-1 ')) }, /duplicate incident ID/],
  ['impossible date', m => { m.events[0].date = '2025-02-29' }, /real YYYY-MM-DD/],
  ['bad date format', m => { m.events[0].date = '2024-2-9' }, /real YYYY-MM-DD/],
  ['empty repository', m => { m.events[0].repository = '' }, /repository must be/],
  ['empty evidence', m => { m.events[0].evidence = [] }, /evidence must be/],
  ['string evidence', m => { m.events[0].evidence = 'https://example.com' }, /evidence must be/],
  ['file evidence', m => { m.events[0].evidence = ['file:///etc/passwd'] }, /evidence must be/],
  ['malformed evidence', m => { m.events[0].evidence = ['https://'] }, /evidence must be/],
  ['whitespace evidence', m => { m.events[0].evidence = ['https://example.com/a b'] }, /evidence must be/],
  ['credentials evidence', m => { m.events[0].evidence = [['https://user:password', 'example.com/incident'].join('@')] }, /evidence must be/],
  ['username evidence', m => { m.events[0].evidence = [['https://user', 'example.com/incident'].join('@')] }, /evidence must be/],
  ['credentials promotion', m => { m.promotedTo = ['https://user:password', 'example.com/rule'].join('@') }, /promotedTo must link/],
  ['empty rule', m => { m.rule = '' }, /rule must be/],
  ['empty aliases', m => { m.aliases = [] }, /aliases must be a nonempty array/],
  ['non-kebab alias', m => { m.aliases = ['Former Lesson'] }, /aliases must be a nonempty array of kebab-case/],
  ['repeated alias', m => { m.aliases = ['former-lesson', 'former-lesson'] }, /aliases must not repeat/],
  ['impossible assessment date', m => { m.assessed = '2025-02-29' }, /assessed must be a real YYYY-MM-DD/],
  ['nonstring assessment date', m => { m.assessed = 20240301 }, /assessed must be a real YYYY-MM-DD/],
  ['promotion without target', m => { m.status = 'promoted' }, /promoted requires promotedTo/],
  ['promotion prose target', m => { m.promotedTo = 'some rule' }, /promotedTo must link/],
  ['promotion script target', m => { m.promotedTo = 'javascript:evil.md' }, /promotedTo must link/],
]
for (const [name, mutate, expected] of invalidMetadata) test(`rejects ${name}`, t => {
  const root = fixture(t)
  const meta = metadata()
  mutate(meta)
  put(root, 'lessons/a.md', markdown(meta))
  failure(cli(root), expected)
})

for (const heading of HEADINGS) test(`rejects missing or empty ${heading}`, t => {
  const root = fixture(t)
  for (const content of ['', '<!-- explain later -->', 'TODO', '---', '```text\n```']) {
    put(root, 'lessons/a.md', markdown(undefined, { [heading]: content }))
    failure(cli(root), new RegExp(`H2 ${heading} must contain substantive content`))
  }
  put(root, 'lessons/a.md', markdown().replace(`## ${heading}`, `### ${heading}`))
  failure(cli(root), new RegExp(`H2 ${heading}`))
})

test('invalid retired lessons and duplicate lesson IDs block every command', t => {
  const root = fixture(t)
  put(root, 'lessons/a.md', markdown())
  put(root, 'docs/lessons/b.md', markdown(metadata({ scope: 'component', status: 'retired' })))
  for (const command of ['check', 'list', 'index']) failure(cli(root, command), /duplicate lesson ID/)
  put(root, 'docs/lessons/b.md', markdown(metadata({ id: 'retired', scope: 'component', status: 'retired', owner: '' })))
  for (const command of ['check', 'list', 'index']) failure(cli(root, command), /owner must be/)
})

test('strict document shape, invalid JSON, duplicate headings and fenced heading spoofing', t => {
  const root = fixture(t)
  for (const [content, expected] of [
    ['', /must begin/],
    [markdown().replace('# Lesson:', '# Note:'), /must begin/],
    [markdown().replace('```json', '```yaml'), /must begin/],
    [markdown().replace('"id":', 'id:'), /valid JSON/],
    [markdown() + '\n## Trigger\nDuplicate content.\n', /duplicate H2/],
    [markdown().replace('## Trigger\n\nWhen selecting a Preview endpoint.', '```md\n## Trigger\n\nWhen selecting a Preview endpoint.\n```'), /H2 Trigger/],
    [markdown() + '\n```\nunclosed', /unclosed fenced/],
    [markdown().replace('## Trigger', '<!--\n## Trigger') + '\n-->\n', /H2 Trigger/],
    [markdown().replace('## Trigger', '<!--\n## Trigger\n-->'), /H2 Trigger/],
  ]) {
    put(root, 'lessons/a.md', content)
    failure(cli(root), expected)
  }
})

test('pure helpers handle leap years, CRLF, fence examples, and safe promotion links', () => {
  assert.equal(isRealDate('2000-02-29'), true)
  for (const date of ['1900-02-29', '2024-04-31', '2024-00-01', 'not-date', 1]) assert.equal(isRealDate(date), false)
  for (const promotedTo of ['https://example.com/rules#one', '../AGENTS.md#rules', 'docs/rules.md']) {
    const lesson = parseLesson(markdown(metadata({ status: 'promoted', promotedTo })).replaceAll('\n', '\r\n'), 'workspace')
    assert.deepEqual(lesson.errors, [])
  }
  assert.deepEqual(parseLesson(markdown(undefined, { Evidence: 'Example:\n```md\n## Trigger\nnot a real heading\n```' })).errors, [])
})
