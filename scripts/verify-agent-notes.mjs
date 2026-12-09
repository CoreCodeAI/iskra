#!/usr/bin/env node
/**
 * Verify Agent Note format, lifecycle placement, class, numbering, and links.
 *
 * One tree is checked: `.agents/notes/{lifecycle}/{class}/`.
 *
 * This repository is a single monorepo, so there is no sibling note tree and no
 * `component-notes.json`. `--component` still gates one directory when a caller passes it.
 * `--self-contained` does not weaken the gate: a link that leaves the repository fails.
 *
 * Run from anywhere: `node scripts/verify-agent-notes.mjs [--write] [--quiet] [--self-contained]`.
 * `--write` repairs a missing final newline and seals archived notes that predate
 * `archived/manifest.json`; it never rewrites prose and never rewrites an existing seal.
 *
 * Notes under `archived/` are frozen. Each must carry `Archived: yyyy-mm-dd` on line 4,
 * immediately below `Status:` on line 3, and must match the SHA-256 seal recorded for it in
 * `archived/manifest.json` beside the notes. The manifest path is derived from each tree root,
 * so a component's `.agents/notes/archived/manifest.json` is sealed the same way as this
 * repository's `notes/workspace/archived/manifest.json`.
 *
 * `--self-contained` is accepted and ignored. This checkout has no sibling repositories,
 * and treating a missing sibling as "unverified" would hide a broken link.
 *
 * Use `--component <notes-dir>` to gate one component's own note tree from anywhere,
 * including from inside the component repository, which has no `scripts/verify-agent-notes.mjs`
 * and no `notes/workspace`:
 *
 *   node scripts/verify-agent-notes.mjs --component .agents/notes        # from a component root
 *   node scripts/verify-agent-notes.mjs --component ../x/.agents/notes  # from anywhere
 *
 * That mode checks the one tree and nothing else: no workspace notes, no workspace
 * documentation, no word budgets, no `component-notes.json`. It lets a component run the same
 * gate in its own CI instead of relying on a workspace checkout it does not have.
 */
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative, resolve, sep } from 'node:path'

const WORKSPACE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LIFECYCLES = ['proposed', 'implemented', 'rejected', 'archived']
const CLASSES = ['feature', 'bug-fix', 'simplification', 'architecture', 'process', 'testing']
const CONFIG_PATH = join(WORKSPACE_ROOT, '.agents', 'component-notes.json')

/**
 * Proposal-era headings an implemented or archived note must not carry, with their Chinese
 * equivalents.
 *
 * The alias list is the DSH reference gate's (`verify-agent-note-format.ts`), so a note
 * written in Chinese cannot slip past a check that only knows the English spellings: `## 提议`
 * is as much a proposal as `## Proposal`.
 */
const SPEC_SPEAK_HEADINGS = [
  '## Proposal',
  '## Plan',
  '## Migration plan',
  '## Acceptance criteria',
  '## 提议',
  '## 方案',
  '## 提案',
  '## 计划',
  '## 规划',
  '## 迁移计划',
  '## 验收标准',
  '## 验收条件',
  '## 接受标准',
]
/** The same aliases, for a `proposed/` note that must HAVE its proposal section. */
const PROPOSAL_HEADINGS = ['## Proposal', '## 提议', '## 方案', '## 提案']
/** The same aliases, for a `proposed/` note that must HAVE its acceptance criteria. */
const ACCEPTANCE_HEADINGS = [
  '## Acceptance criteria',
  '## 验收标准',
  '## 验收条件',
  '## 接受标准',
]
const RETIRED_CLASSES = ['refactor']

/** Read `--flag value`, leaving the flag's value at `null` when it is absent. */
function optionValue(flag) {
  const index = args.indexOf(flag)
  if (index === -1) return null
  const value = args[index + 1]
  if (value === undefined || value.startsWith('--')) {
    fail(null, `${flag} needs a value, e.g. ${flag} .agents/notes`)
    return null
  }
  return value
}

const args = process.argv.slice(2)
const WRITE = args.includes('--write')
const QUIET = args.includes('--quiet')
/**
 * Read one component tree leniently, the way an unmigrated component tree is read.
 *
 * Strictness in `--component` mode defaults to strict, because the `.agents/component-notes.json`
 * that configures it does not exist beside a component repository. Pass this flag when the tree
 * is still migrating and its undated or malformed legacy records are warnings, not failures.
 */
const COMPONENT_LENIENT = args.includes('--component-lenient')
/**
 * Check only what this repository can verify on its own.
 *
 * The full gate resolves cross-repository links and reads every component note tree, so
 * it needs the components checked out beside this one. That layout does not exist in CI or
 * in a standalone clone, and the gate must not report the absence of a sibling checkout as a
 * defect. In this mode a link that leaves the repository is reported as unverified rather
 * than broken, and the component note trees are skipped.
 *
 * Skipping is announced, never silent: a check that did not run has to be distinguishable
 * from one that passed, or a green run means less than it appears to.
 */
const SELF_CONTAINED = args.includes('--self-contained')

const failures = []
const warnings = []

/** Record a failure against a note. */
function fail(file, message) {
  failures.push({ file, message })
}

/** Record a non-blocking finding. */
function warn(file, message) {
  warnings.push({ file, message })
}

const COMPONENT_DIR = optionValue('--component')
/** A `--component` flag whose value was missing: the run is a usage error, not a full gate. */
const COMPONENT_USAGE_ERROR = args.includes('--component') && COMPONENT_DIR === null
/**
 * Gate exactly one component note tree, resolved against the current working directory.
 *
 * The component repository is the working directory in the common case
 * (`--component .agents/notes`), which is what lets a component run this from its own CI.
 */
const COMPONENT_NOTES_DIR = COMPONENT_DIR !== null ? resolve(process.cwd(), COMPONENT_DIR) : null

/** Read a JSON file, returning a fallback when it is absent. */
function readJson(path, fallback) {
  if (!existsSync(path)) return fallback
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    fail(relative(WORKSPACE_ROOT, path), `not valid JSON: ${error.message}`)
    return fallback
  }
}

/** List entries of a directory, or an empty list when it does not exist. */
function entries(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
}

/** Every `.md` file under a directory, recursively. */
function markdownFiles(dir) {
  const found = []
  for (const entry of entries(dir)) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...markdownFiles(full))
    else if (entry.name.endsWith('.md')) found.push(full)
  }
  return found
}

/** Strip inline code, fenced blocks, and link targets so prose checks ignore them. */
function stripForProse(text) {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/\]\([^)\n]*\)/g, ']')
}

/** The first heading lines and the Status line, parsed from the top of a note. */
function parseHeader(text, file, strict) {
  const lines = text.split('\n')
  const problems = []
  if (lines[0] !== '' && !lines[0].startsWith('# Agent Note: ')) {
    problems.push('line 1 must be `# Agent Note: <title>`')
  } else if (lines[0].startsWith('# Agent Note: ') && lines[0].slice('# Agent Note: '.length).trim() === '') {
    problems.push('line 1 must name the decision after `# Agent Note: `')
  }
  if (lines[1] !== '') problems.push('line 2 must be blank')
  const statusLine = lines[2] ?? ''
  if (!statusLine.startsWith('Status: ')) problems.push('line 3 must begin with `Status: `')
  if (strict) for (const problem of problems) fail(file, problem)
  else for (const problem of problems) warn(file, `legacy header: ${problem}`)
  return statusLine.slice('Status: '.length).trim()
}

/** Assert the Status value agrees with the lifecycle folder. */
function checkStatusMatchesDir(file, status, lifecycle, strict) {
  if (lifecycle === undefined) return
  const base = status.split('—')[0].trim()
  if (base === lifecycle) return
  const message = `Status "${base}" does not match directory "${lifecycle}/"`
  if (strict) fail(file, message)
  else warn(file, `legacy: ${message}`)
}

/** Assert the filename encodes a date, and for strict trees that the date is well formed. */
function checkFilename(file, strict) {
  const name = file.slice(file.lastIndexOf(sep) + 1)
  const match = /^(\d{4})-(\d{2})-(\d{2})-(.+)\.md$/.exec(name)
  if (!match) {
    if (strict) fail(file, 'filename must be `yyyy-mm-dd-topic-title.md`')
    else warn(file, 'filename does not encode a date; not gated')
    return false
  }
  const [, year, month, day] = match
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`)
  const valid =
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() + 1 === Number(month) &&
    date.getUTCDate() === Number(day)
  if (!valid) fail(file, `filename date ${year}-${month}-${day} is not a real date`)
  return true
}

/** Assert the required body sections for a lifecycle are present. */
function checkSections(file, text, lifecycle, status) {
  const headings = new Set(text.split('\n').filter((line) => line.startsWith('## ')).map((line) => line.trim()))
  if (!headings.has('## Problem')) fail(file, 'missing `## Problem`')
  const needsAlternatives = lifecycle !== 'archived' || !status.startsWith('rejected')
  if (needsAlternatives && !headings.has('## Alternatives considered')) {
    const substitute = /alternatives[- ]not[- ]recorded/i.test(text)
    if (substitute) warn(file, 'alternatives recorded as not reconstructible')
    else fail(file, 'missing `## Alternatives considered`')
  }
  if (lifecycle === 'implemented' || lifecycle === 'archived') {
    const hasDecision = headings.has('## Decision')
    if (!hasDecision) fail(file, 'implemented note requires `## Decision`')
    for (const heading of SPEC_SPEAK_HEADINGS) {
      if (headings.has(heading)) fail(file, `implemented note must not carry proposal-era heading \`${heading}\``)
    }
    if (!headings.has('## Consequences') && !headings.has('## Testing') && !headings.has('## Verification')) {
      fail(file, 'implemented note requires `## Consequences`, `## Testing`, or `## Verification`')
    }
  }
  if (lifecycle === 'proposed') {
    if (!PROPOSAL_HEADINGS.some((heading) => headings.has(heading))) {
      fail(file, `proposed note requires one of ${PROPOSAL_HEADINGS.map((heading) => `\`${heading}\``).join(', ')}`)
    }
    if (!ACCEPTANCE_HEADINGS.some((heading) => headings.has(heading))) {
      fail(
        file,
        `proposed note requires one of ${ACCEPTANCE_HEADINGS.map((heading) => `\`${heading}\``).join(', ')}`
      )
    }
    if (!headings.has('## Risks')) fail(file, 'proposed note requires `## Risks`')
  }
  if (lifecycle === 'rejected') {
    const isRejected = /^rejected\s*—\s*\S/.test(status)
    if (!isRejected) fail(file, 'rejected note requires `Status: rejected — <why>`')
  }
}

/**
 * Assert archived notes carry the archive-date line, and that it sits where it must.
 *
 * Two findings, not one. Existence is the historical check. Position is the frozen contract
 * from the archive reference: `Archived:` goes on line 4, immediately below `Status:` on line
 * 3, with no blank line between them. A line that is present but elsewhere does not satisfy
 * the contract, because the layout is what makes the header machine-checkable.
 */
function checkArchive(file, text) {
  if (!/^Archived: \d{4}-\d{2}-\d{2}$/m.test(text)) {
    fail(file, 'archived note requires an `Archived: yyyy-mm-dd` line')
    return
  }
  const lines = text.split('\n')
  if (!/^Archived: \d{4}-\d{2}-\d{2}$/.test(lines[3] ?? '')) {
    fail(
      file,
      'line 4 must be `Archived: yyyy-mm-dd`, immediately below `Status:` on line 3 with no blank line between'
    )
  }
}

/**
 * Seal checks for one notes tree, keyed on the tree root that is already being walked.
 *
 * Every note under `archived/` is frozen: the bytes must not change after sealing, and each
 * one must be sealed at all. `archived/manifest.json` records the SHA-256 of each file, keyed
 * by its path relative to the tree root — the same manifest path the archive CLI writes, so
 * this gate and the CLI agree on what a seal is.
 *
 * The manifest is `archived/manifest.json` beside the notes, keyed by path relative to
 * `.agents/notes`.
 *
 * `--write` back-fills the historical case: notes that predate the manifest, or an imported
 * DSH corpus. It appends only the missing entries, never rewrites a seal that already exists.
 * A sealed note whose bytes no longer match is a failure under `--write` as well — that is
 * the whole point of the seal, and a flag that repairs it would be the defect.
 */
function checkArchiveSeals(notesDir, treeRoot, reportBase) {
  const archivedDir = join(notesDir, 'archived')
  const archived = markdownFiles(archivedDir)
  const manifestPath = join(archivedDir, 'manifest.json')
  const manifestRel = relative(reportBase, manifestPath)

  /** One archive scope's outcome, for the summary line to report honestly. */
  const outcome = { notes: archived.length, seals: 0, manifest: false, wrote: 0 }
  const manifestExists = existsSync(manifestPath)
  outcome.manifest = manifestExists

  // A manifest that exists is always read, even with nothing archived under it. A corrupt or
  // mistyped manifest does not become acceptable just because the corpus is currently empty,
  // and reading it is what lets a deleted note be reported at all: a sealed entry whose file
  // is gone is a seal pointing at nothing.
  let manifest = { version: 1, files: {} }
  if (manifestExists) {
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (parsed && typeof parsed.files === 'object' && parsed.files !== null) manifest = parsed
      else fail(manifestRel, 'seal manifest must be an object with a `files` object')
    } catch (error) {
      fail(manifestRel, `is not valid JSON: ${error.message}`)
      manifest = { version: 1, files: {} }
    }
  }
  outcome.seals = Object.keys(manifest.files ?? {}).length

  if (archived.length === 0) {
    // A missing manifest with nothing to seal is not a defect: there is no archived corpus
    // and no seal to back-fill. `notes` stays 0 so the summary cannot imply a check ran.
    for (const key of Object.keys(manifest.files ?? {})) {
      if (!existsSync(join(treeRoot, key))) {
        fail(manifestRel, `sealed entry has no file on disk: ${key}`)
      }
    }
    if (!manifestExists && !QUIET) {
      return { ...outcome, note: `${manifestRel} does not exist; no archived notes, nothing sealed` }
    }
    return outcome
  }

  if (!manifestExists && !WRITE) {
    // Name the notes that would be unsealed: the reader needs to know what is at stake, not
    // only that a file is absent.
    fail(
      manifestRel,
      `missing; ${archived.length} archived note(s) are unsealed: ${archived
        .map((file) => relative(reportBase, file))
        .join(', ')}. Run with --write to seal them`
    )
    return outcome
  }

  const missing = []
  for (const file of archived) {
    const key = relative(treeRoot, file).split(sep).join('/')
    const seal = `sha256:${createHash('sha256').update(readFileSync(file)).digest('hex')}`
    const entry = manifest.files[key]
    if (entry === undefined) {
      missing.push({ key, seal })
      continue
    }
    if (entry !== seal) {
      fail(
        relative(reportBase, file),
        'seal mismatch: an archived note was modified after sealing (frozen notes must never change)'
      )
    }
  }
  // A seal whose note is gone is the other half of the frozen contract: deleting an archived
  // note must be as loud as editing one.
  for (const key of Object.keys(manifest.files ?? {})) {
    if (!existsSync(join(treeRoot, key))) {
      fail(manifestRel, `sealed entry has no file on disk: ${key}`)
    }
  }

  if (missing.length > 0) {
    if (!WRITE) {
      for (const { key } of missing) {
        fail(relative(reportBase, join(treeRoot, key)), `missing seal in ${manifestRel} (run with --write)`)
      }
      return outcome
    }
    // Append-only back-fill: existing entries are carried through untouched.
    manifest.files = { ...manifest.files }
    for (const { key, seal } of missing) manifest.files[key] = seal
    outcome.wrote = missing.length
  }
  if (WRITE) {
    const sorted = Object.fromEntries(
      Object.entries(manifest.files).sort(([a], [b]) => a.localeCompare(b))
    )
    writeFileSync(manifestPath, `${JSON.stringify({ version: 1, files: sorted }, null, 2)}\n`)
    outcome.seals = Object.keys(sorted).length
  }
  return outcome
}

/**
 * Assert relative Markdown links resolve.
 *
 * Two axes. Whether the target is inside the checked root decides the kind of finding, and
 * the tree being walked decides its severity.
 *
 * Inside the root, a missing target is a genuine defect in that tree.
 *   - `severity: 'fail'` — the workspace tree, which this repository owns and can fix.
 *   - `severity: 'warn'` — a component tree, gated leniently like the rest of its findings.
 *     A component's history is not this repository's to repair, and an unresolved reference
 *     there — often a note whose own pull request has not merged — would otherwise hold this
 *     gate red indefinitely, which is how a guard stops carrying information.
 *
 * Leaving the root:
 *   - `outside: 'fail'` — the target must exist. Used by the workspace tree, whose
 *     cross-repository links are exactly where a stale layout assumption hides.
 *   - `outside: 'warn'` — unverifiable, but worth naming. Used by a component tree: a
 *     component cannot guarantee its siblings are checked out beside it.
 *   - `outside: 'unverified'` — the checkout is known to be absent, so existence is not a
 *     question this run can answer. Used in `--self-contained` mode.
 */
function checkLinks(file, text, root, { outside, severity = 'fail' }) {
  const report = severity === 'warn' ? warn : fail
  const seen = new Set()
  // Bare relative targets (`docs/scope.md`) are the usual form inside a repository and have
  // to be checked as well. An earlier pattern required a leading `./` or `../` and therefore
  // skipped most in-repository links, including every pointer in `README.md`. Absolute
  // paths, `#anchors`, and targets carrying a scheme are not filesystem paths here.
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s#][^)\s]*)/g)) {
    const raw = match[1]
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) continue
    if (raw.startsWith('/')) continue
    const target = raw.replace(/[?#].*$/, '')
    if (target === '' || seen.has(target)) continue
    seen.add(target)
    const resolved = resolve(dirname(file), target)
    const inside = resolved === root || resolved.startsWith(root + sep)
    if (inside) {
      if (!existsSync(resolved)) report(file, `broken relative link: ${target}`)
      continue
    }
    if (outside === 'unverified') continue
    if (outside === 'warn') {
      warn(file, `relative link leaves the checked root: ${target}`)
      continue
    }
    if (!existsSync(resolved)) report(file, `broken cross-repository link: ${target}`)
  }
}

/** Check one strict workspace notes tree. */
function checkWorkspaceNotes() {
  const workspaceNotes = join(WORKSPACE_ROOT, '.agents', 'notes')
  if (!existsSync(workspaceNotes)) {
    fail('.agents/notes', 'notes directory is missing')
    return { notes: 0, seals: null }
  }
  const notes = markdownFiles(workspaceNotes)
  for (const file of notes) {
    const rel = relative(WORKSPACE_ROOT, file)
    const segments = relative(workspaceNotes, file).split(sep)
    const lifecycleIndex = segments.findIndex((segment) => LIFECYCLES.includes(segment))
    if (lifecycleIndex === -1) {
      fail(rel, `note must sit under a lifecycle folder (${LIFECYCLES.join(', ')})`)
      continue
    }
    const lifecycle = segments[lifecycleIndex]
    const classFolder = segments[lifecycleIndex + 1]
    if (classFolder === undefined || segments.length !== lifecycleIndex + 3) {
      fail(rel, `note path must be \`{lifecycle}/{class}/yyyy-mm-dd-title.md\``)
      continue
    }
    if (!CLASSES.includes(classFolder)) {
      const hint = RETIRED_CLASSES.includes(classFolder) ? ` — \`${classFolder}\` is retired; use \`simplification\`` : ''
      fail(rel, `unknown class "${classFolder}"; expected one of ${CLASSES.join(', ')}${hint}`)
      continue
    }
    const text = readFileSync(file, 'utf8')
    if (!text.endsWith('\n')) {
      if (WRITE) writeFileSync(file, `${text}\n`)
      else fail(rel, 'file must end with exactly one trailing newline')
    }
    const status = parseHeader(text, rel, true)
    checkStatusMatchesDir(rel, status, lifecycle, true)
    if (checkFilename(rel, true)) checkSections(rel, text, lifecycle, status)
    if (lifecycle === 'archived') checkArchive(rel, text)
    checkLinks(rel, text, WORKSPACE_ROOT, { outside: 'fail' })
  }
  return { notes: notes.length, seals: checkArchiveSeals(workspaceNotes, WORKSPACE_ROOT, WORKSPACE_ROOT) }
}
/**
 * Check one component's Agent Note tree.
 *
 * The layout is the DSH one: `{lifecycle}/{class}/yyyy-mm-dd-topic.md`. There is no sequence
 * number in the filename, so there is nothing to collide and no duplicate-number check; a date
 * orders the records and the class says what each is about.
 *
 * `reportBase` is the directory findings are shown relative to, and `linkRoot` is the tree a
 * link must stay inside. They differ in `--component` mode, where the path is reported from
 * outside the tree but a link is still resolved against the tree itself.
 */
function checkComponentNotes({ notesDir, reportBase, linkRoot, strict }) {
  if (!existsSync(notesDir)) {
    warn(relative(reportBase, notesDir) || '.', 'notes directory not found')
    return { notes: 0, strict: 0, seals: null }
  }
  const notes = markdownFiles(notesDir)
  let strictCount = 0
  for (const file of notes) {
    const rel = relative(reportBase, file)
    const segments = relative(notesDir, file).split(sep)
    const lifecycle = segments.find((segment) => LIFECYCLES.includes(segment))
    if (lifecycle === undefined) {
      fail(rel, `note must sit under a lifecycle folder (${LIFECYCLES.join(', ')})`)
      continue
    }
    const classFolder = segments[segments.indexOf(lifecycle) + 1]
    if (classFolder === undefined || segments.length !== segments.indexOf(lifecycle) + 3) {
      fail(rel, 'note path must be `{lifecycle}/{class}/yyyy-mm-dd-title.md`')
      continue
    }
    if (!CLASSES.includes(classFolder)) {
      fail(rel, `unknown class "${classFolder}"; expected one of ${CLASSES.join(', ')}`)
      continue
    }
    const text = readFileSync(file, 'utf8')
    if (!text.endsWith('\n')) {
      if (WRITE) writeFileSync(file, `${text}\n`)
      else fail(rel, 'file must end with exactly one trailing newline')
    }
    if (strict) strictCount += 1
    if (strict) {
      const status = parseHeader(text, rel, true)
      checkStatusMatchesDir(rel, status, lifecycle, true)
      if (checkFilename(rel, true)) checkSections(rel, text, lifecycle, status)
      if (lifecycle === 'archived') checkArchive(rel, text)
    } else {
      const status = parseHeader(text, rel, false)
      if (/^\d{4}-\d{2}-\d{2}-/.test(file.slice(file.lastIndexOf(sep) + 1))) {
        checkStatusMatchesDir(rel, status, lifecycle, false)
      }
    }
    checkLinks(rel, text, linkRoot, { outside: 'warn', severity: 'warn' })
  }
  return {
    notes: notes.length,
    strict: strictCount,
    seals: checkArchiveSeals(notesDir, linkRoot, reportBase),
  }
}

/**
 * Report a finding path relative to the notes directory's parent, falling back to the working
 * directory.
 *
 * The notes directory's parent is the component root in the common case — the command runs
 * from a component root with `--component .agents/notes` — so a finding reads
 * `.agents/notes/implemented/feature/<note>.md` rather than a path through `..`. The working
 * directory gives that same path there and a shorter one elsewhere (from the workspace root
 * with `--component ../other/.agents/notes`, the cwd prints `../other/.agents/notes`
 * where the parent would print `.agents/notes`), so the working directory is preferred and the
 * notes directory's parent is the fallback. Neither produces an unreadable `../../..` chain in
 * the common case.
 */
function componentReportBase(notesDir) {
  // Prefer the working directory: the notes tree sits at or under it in the common case, and
  // when it does not, the working directory still names it more readably than the parent does.
  if (isUnder(process.cwd(), notesDir) || !isUnder(notesDir, process.cwd())) return process.cwd()
  return dirname(notesDir)
}

/** Whether `path` sits at or under `root`. */
function isUnder(root, path) {
  return path === root || path.startsWith(root.endsWith(sep) ? root : root + sep)
}

/**
 * Check links in the workspace's own documentation.
 *
 * `AGENTS.md` and `README.md` carry cross-repository links, which is exactly where a stale
 * checkout assumption hides. Their targets are resolved and must exist.
 */
function checkWorkspaceDocs() {
  const documents = [join(WORKSPACE_ROOT, 'AGENTS.md'), join(WORKSPACE_ROOT, 'README.md')]
  for (const file of markdownFiles(join(WORKSPACE_ROOT, 'docs'))) documents.push(file)
  let checked = 0
  for (const file of documents) {
    if (!existsSync(file)) continue
    checked += 1
    const rel = relative(WORKSPACE_ROOT, file)
    const text = readFileSync(file, 'utf8')
    if (!text.endsWith('\n')) fail(rel, 'file must end with exactly one trailing newline')
    checkLinks(rel, text, WORKSPACE_ROOT, { outside: 'fail' })
  }
  return checked
}

/**
 * `--component` mode: check one note tree and nothing else.
 *
 * No workspace notes, no workspace documentation, no word budgets, no
 * `component-notes.json` — a component repository has none of those, so reading them would
 * report a checkout layout as a defect. The one tree is checked strictly unless
 * `--component-lenient` was passed.
 */
const componentMode =
  COMPONENT_USAGE_ERROR
    ? { reportBase: process.cwd(), notes: 0, strict: 0 }
    : COMPONENT_DIR !== null
      ? (() => {
          const reportBase = componentReportBase(COMPONENT_NOTES_DIR)
          const result = checkComponentNotes({
            notesDir: COMPONENT_NOTES_DIR,
            reportBase,
            linkRoot: COMPONENT_NOTES_DIR,
            strict: !COMPONENT_LENIENT,
          })
          return { reportBase, ...result }
        })()
      : null

const workspace = componentMode ? { notes: 0, seals: null } : (checkWorkspaceNotes() ?? { notes: 0, seals: null })
const workspaceCount = workspace.notes
const workspaceDocs = componentMode ? 0 : checkWorkspaceDocs()
const config = componentMode ? { repos: [] } : readJson(CONFIG_PATH, { repos: [] })
const components = Array.isArray(config.repos) ? config.repos : []
let componentNotes = 0
let componentStrict = 0
let componentsSkipped = 0
/** Every archive scope this run actually walked, for an honest seal report. */
const sealScopes = []
if (componentMode) {
  componentNotes = componentMode.notes
  componentStrict = componentMode.strict
  if (componentMode.seals) sealScopes.push(componentMode.seals)
} else if (SELF_CONTAINED) {
  componentsSkipped = components.length
} else {
  for (const component of components) {
    if (typeof component?.dir !== 'string') {
      fail('.agents/component-notes.json', 'every entry needs a `dir` string')
      continue
    }
    const componentRoot = resolve(WORKSPACE_ROOT, component.dir)
    const result = checkComponentNotes({
      notesDir: join(componentRoot, component.notesDir ?? '.agents/notes'),
      reportBase: WORKSPACE_ROOT,
      linkRoot: componentRoot,
      strict: component.strict === true,
    })
    componentNotes += result.notes
    componentStrict += result.strict
    if (result.seals) sealScopes.push(result.seals)
  }
}
if (workspace.seals) sealScopes.push(workspace.seals)

/**
 * Describe what the seal check did, without claiming more than it checked.
 *
 * An empty `archived/` is reported as such. "0 seals verified" would read like a pass over a
 * corpus that turned out clean; the truth is that there was no corpus and no manifest. With
 * several trees walked and nothing archived anywhere, the per-tree paths would bury the
 * summary in noise, so the shared case is collapsed to one line and the detail is kept for
 * whichever scope actually has an archived corpus.
 */
function sealReport() {
  if (sealScopes.length === 0) return 'no note tree was walked, so no archive seal was checked'
  const populated = sealScopes.filter((scope) => scope.notes > 0)
  if (populated.length === 0) {
    return `${sealScopes.length} note tree(s) walked, none has an archived note, so no seal was checked`
  }
  const parts = sealScopes.map((scope) => {
    if (scope.notes === 0) return `${scope.note ?? 'no archived note and no manifest'}`
    const sealed = `${scope.notes} archived note(s), ${scope.seals} seal(s) verified`
    return scope.wrote > 0 ? `${sealed}; ${scope.wrote} sealed by --write` : sealed
  })
  return `archived seal: ${parts.join('; ')}`
}

/**
 * Check each standing document against its word ceiling.
 *
 * A ceiling keeps a standing order from absorbing detail that belongs in its own document.
 * The count excludes fenced code blocks and tables, which carry reference material rather
 * than prose.
 */
function checkDocBudgets() {
  const manifestPath = join(WORKSPACE_ROOT, 'scripts', 'doc-budgets.json')
  const manifest = readJson(manifestPath, { budgets: {} })
  const budgets = manifest.budgets ?? {}
  let checked = 0
  for (const [file, ceiling] of Object.entries(budgets)) {
    const full = join(WORKSPACE_ROOT, file)
    if (!existsSync(full)) {
      fail('scripts/doc-budgets.json', `budget names a missing file: ${file}`)
      continue
    }
    checked += 1
    const prose = readFileSync(full, 'utf8')
      .replace(/```[\s\S]*?```/g, '')
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('|'))
      .join('\n')
    const words = prose.split(/\s+/).filter(Boolean).length
    if (words > ceiling) {
      fail(file, `${words} words exceeds its ceiling of ${ceiling}; relocate detail or condense, and raise the ceiling only when the words need the space`)
    } else if (words > ceiling * 0.95 && !QUIET) {
      warn(file, `${words} words is within 5% of its ${ceiling}-word ceiling`)
    }
  }
  return checked
}

const budgeted = componentMode ? 0 : checkDocBudgets()

/** The tree a `--component` run gated, shown relative to its own report base. */
const componentScope =
  componentMode && COMPONENT_NOTES_DIR ? relative(componentMode.reportBase, COMPONENT_NOTES_DIR) : ''

if (!QUIET) {
  if (componentMode) {
    console.log(
      `checked ${componentNotes} note(s) under ${componentScope}${COMPONENT_LENIENT ? ' (read leniently)' : ''}`
    )
  } else {
    const extra = componentNotes ? `, ${componentNotes} note(s) from --component or a listed tree` : ''
    console.log(`checked ${workspaceCount} note(s), ${workspaceDocs} doc(s), ${budgeted} budgeted doc(s)${extra}`)
  }
  if (SELF_CONTAINED && !componentMode) {
    console.log('  note  --self-contained changes nothing: links that leave the repository fail')
  }
  for (const entry of warnings) console.log(`  warn  ${entry.file}: ${entry.message}`)
  console.log(`  note  ${sealReport()}`)
}
for (const entry of failures) console.error(`  FAIL  ${entry.file}: ${entry.message}`)

if (failures.length > 0) {
  console.error(`\n${failures.length} problem(s) found`)
  process.exit(1)
}
if (componentMode) {
  console.log(`ok — ${warnings.length} warning(s), 0 problems (${componentNotes} note(s) under ${componentScope})`)
} else {
  console.log(`ok — ${warnings.length} warning(s), 0 problems`)
}
