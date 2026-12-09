#!/usr/bin/env node
// Read-only lesson validation and retrieval. No network, generated files, or promotion.
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SECTIONS = ['Trigger', 'Failure', 'Correct action', 'Prevention', 'Evidence', 'Escalation']
const STATUSES = ['candidate', 'verified', 'promoted', 'retired']
const REQUIRED = ['id', 'scope', 'owner', 'status', 'tags', 'events']
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
// Guardrails, not targets. Each lesson covers one area of work, so a new incident joins the lesson
// whose trigger covers it; when a limit trips, merge or condense, and raise it only when the work
// genuinely needs another lesson or the words.
export const MAX_ACTIVE_LESSONS = 16
export const MAX_LESSON_WORDS = 2000
// Splitting a long lesson in two does not relieve this one.
export const MAX_CORPUS_WORDS = 24500
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function exactKeys(value, required, optional, label, errors) {
  if (!object(value)) {
    errors.push(`${label} must be an object`)
    return false
  }
  for (const key of required) if (!Object.hasOwn(value, key)) errors.push(`${label}.${key} is required`)
  for (const key of Object.keys(value)) if (![...required, ...optional].includes(key)) errors.push(`${label}: unknown key ${key}`)
  return true
}

export function isHttpUrl(value) {
  if (!nonempty(value) || /\s/.test(value) || !/^https?:\/\//i.test(value)) return false
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password
  } catch { return false }
}

export function isRealDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function ruleLink(value) {
  return isHttpUrl(value) || (nonempty(value) && !/[\s<>\\]/.test(value) && !/^[a-z][a-z\d+.-]*:/i.test(value)
    && !value.startsWith('//') && /^(?:\.{1,2}\/|\/)?[^?#]+\.md(?:#[^\s]+)?$/i.test(value))
}

function substantive(value) {
  const text = value.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*#{1,6}\s+.*$/gm, '').replace(/^ {0,3}(?:`{3,}|~{3,}).*$/gm, '').trim()
  return /[\p{L}\p{N}]/u.test(text) && !/^(?:todo|tbd|n\/?a|none|pending|placeholder)[.!\s]*$/i.test(text)
}

// Headings inside fenced examples are content, not document structure.
function sectionsFrom(body, errors) {
  const sections = {}
  let current = null
  let fence = null
  let inComment = false
  for (let line of body.split('\n')) {
    let marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null
      if (current) sections[current] += `${line}\n`
      continue
    }
    // Ignore hidden headings and content, but leave comments inside fenced examples alone.
    let visible = ''
    let position = 0
    while (position < line.length) {
      const boundary = line.indexOf(inComment ? '-->' : '<!--', position)
      if (boundary === -1) {
        if (!inComment) visible += line.slice(position)
        break
      }
      if (!inComment) visible += line.slice(position, boundary)
      position = boundary + (inComment ? 3 : 4)
      inComment = !inComment
    }
    line = visible
    marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (marker) {
      fence = marker[1]
      if (current) sections[current] += `${line}\n`
      continue
    }
    const heading = line.match(/^ {0,3}(#{1,2})\s+(.+?)\s*#*\s*$/)
    if (heading) {
      current = heading[1] === '##' ? heading[2] : null
      if (current) {
        if (Object.hasOwn(sections, current)) errors.push(`duplicate H2 section: ${current}`)
        else sections[current] = ''
      }
    } else if (current) sections[current] += `${line}\n`
  }
  if (fence) errors.push('unclosed fenced code block')
  return sections
}

export function parseLesson(source, expectedScope) {
  const errors = []
  const text = source.replace(/\r\n/g, '\n')
  const header = text.match(/^# Lesson: ([^\n]+)\n[ \t\n]*```json[ \t]*\n([\s\S]*?)\n```[ \t]*(?:\n|$)/)
  if (!header || !header[1].trim()) return { errors: ['must begin with # Lesson: title followed by fenced ```json metadata'] }
  let metadata
  try { metadata = JSON.parse(header[2]) } catch { return { errors: ['metadata is not valid JSON'] } }
  if (!exactKeys(metadata, REQUIRED, ['rule', 'promotedTo', 'assessed', 'aliases'], 'metadata', errors)) return { errors }
  for (const key of ['id', 'owner']) if (!nonempty(metadata[key])) errors.push(`${key} must be a nonempty string`)
  if (!['workspace', 'component'].includes(metadata.scope)) errors.push('scope must be workspace or component')
  else if (expectedScope && metadata.scope !== expectedScope) errors.push(`scope must be ${expectedScope} at this location`)
  if (!STATUSES.includes(metadata.status)) errors.push(`status must be ${STATUSES.join('|')}`)
  if (!Array.isArray(metadata.tags) || !metadata.tags.length || !metadata.tags.every(nonempty)) errors.push('tags must be a nonempty array of nonempty strings')
  if (Object.hasOwn(metadata, 'rule') && !nonempty(metadata.rule)) errors.push('rule must be a nonempty string')
  if (Object.hasOwn(metadata, 'promotedTo') && !ruleLink(metadata.promotedTo)) errors.push('promotedTo must link to an authoritative rule (http(s) URL or Markdown file path)')
  if (metadata.status === 'promoted' && !nonempty(metadata.promotedTo)) errors.push('promoted requires promotedTo linking to an authoritative rule')
  if (Object.hasOwn(metadata, 'assessed') && !isRealDate(metadata.assessed)) errors.push('assessed must be a real YYYY-MM-DD date')
  if (Object.hasOwn(metadata, 'aliases')) {
    const aliases = metadata.aliases
    if (!Array.isArray(aliases) || !aliases.length || !aliases.every(alias => typeof alias === 'string' && KEBAB.test(alias))) errors.push('aliases must be a nonempty array of kebab-case former lesson ids')
    else if (new Set(aliases).size !== aliases.length) errors.push('aliases must not repeat')
  }
  // A recorded assessment covers the events up to its date; only later events count toward the next one.
  const assessed = isRealDate(metadata.assessed) ? metadata.assessed : ''
  const eventIds = new Set()
  const pendingIds = new Set()
  const pendingRepositories = new Set()
  if (!Array.isArray(metadata.events) || !metadata.events.length) errors.push('events must be a nonempty array')
  else metadata.events.forEach((event, index) => {
    const label = `events[${index}]`
    if (!exactKeys(event, ['id', 'date', 'repository', 'evidence'], [], label, errors)) return
    for (const key of ['id', 'repository']) if (!nonempty(event[key])) errors.push(`${label}.${key} must be a nonempty string`)
    const pending = !assessed || (isRealDate(event.date) && event.date > assessed)
    if (nonempty(event.id)) {
      const id = event.id.trim()
      if (eventIds.has(id)) errors.push(`${label}: duplicate incident ID ${id}`)
      eventIds.add(id)
      if (pending) pendingIds.add(id)
    }
    // The repositories moved between GitHub organizations; one repository counts once.
    if (nonempty(event.repository) && pending) pendingRepositories.add(event.repository.trim().split('/').pop().toLowerCase())
    if (!isRealDate(event.date)) errors.push(`${label}.date must be a real YYYY-MM-DD date`)
    if (!Array.isArray(event.evidence) || !event.evidence.length || !event.evidence.every(isHttpUrl)) errors.push(`${label}.evidence must be a nonempty array of http(s) URLs`)
  })
  const body = text.slice(header[0].length)
  const sections = sectionsFrom(body, errors)
  for (const name of SECTIONS) if (!Object.hasOwn(sections, name) || !substantive(sections[name])) errors.push(`required H2 ${name} must contain substantive content`)
  const unfenced = text => text.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, '')
  // Prose words, counted as the documentation budgets count them: commands in fences are not prose.
  const words = unfenced(body).split(/\s+/).filter(Boolean).length
  const checks = [...unfenced(sections['Correct action'] ?? '').matchAll(/^ {0,3}###\s+(.+?)\s*#*\s*$/gm)].map(match => match[1])
  return { errors, title: header[1].trim(), metadata, sections, words, checks, assessmentNeeded: pendingIds.size >= 3 || pendingRepositories.size >= 2 }
}

function statIfPresent(path) {
  try { return lstatSync(path) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

export function loadLessons(root) {
  const rootStat = statIfPresent(root)
  if (!rootStat || rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error('--root must be an existing, non-symlink repository directory')
  const lessons = []
  const errors = []
  const skipped = []
  const skippedDirectories = []
  const ids = new Map()
  for (const [parts, scope] of [[['lessons'], 'workspace'], [['docs', 'lessons'], 'component']]) {
    let directory = root
    let available = true
    for (const part of parts) {
      directory = join(directory, part)
      const stat = statIfPresent(directory)
      if (!stat) { available = false; break }
      if (stat.isSymbolicLink()) { skipped.push(parts.join('/')); available = false; break }
      if (!stat.isDirectory()) { errors.push(`${parts.join('/')}: expected directory`); available = false; break }
    }
    if (!available) continue
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const path = [...parts, entry.name].join('/')
      if (entry.isSymbolicLink()) { skipped.push(path); continue }
      if (entry.isDirectory()) { skippedDirectories.push(path); continue }
      if (!entry.name.endsWith('.md') || !entry.isFile()) continue
      const lesson = { ...parseLesson(readFileSync(join(directory, entry.name), 'utf8'), scope), path }
      for (const error of lesson.errors) errors.push(`${path}: ${error}`)
      if (nonempty(lesson.metadata?.id)) {
        const id = lesson.metadata.id.trim()
        if (ids.has(id)) errors.push(`${path}: duplicate lesson ID ${id} (also ${ids.get(id)})`)
        ids.set(id, path)
      }
      lessons.push(lesson)
    }
  }
  // An alias keeps a former id resolvable, so it must name exactly one lesson.
  const aliases = new Map()
  for (const lesson of lessons) {
    if (!Array.isArray(lesson.metadata?.aliases)) continue
    for (const alias of lesson.metadata.aliases) {
      if (typeof alias !== 'string') continue
      if (ids.has(alias)) errors.push(`${lesson.path}: alias ${alias} is also the ID of ${ids.get(alias)}`)
      if (aliases.has(alias) && aliases.get(alias) !== lesson.path) errors.push(`${lesson.path}: alias ${alias} is also an alias of ${aliases.get(alias)}`)
      aliases.set(alias, lesson.path)
    }
  }
  return { lessons, errors, skipped, skippedDirectories }
}

const queryTokens = query => query.toLowerCase().split(/\s+/).filter(Boolean)
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// A token matches at the start of a word: `ci` finds "CI" but not "decision", and `release` still finds "releases".
const matches = (text, token) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(token)}`, 'iu').test(text)
const matchesAny = (text, tokens) => tokens.some(token => matches(text, token))

export function selectLessons(lessons, query = '') {
  const tokens = queryTokens(query)
  const active = lessons.filter(lesson => lesson.metadata.status !== 'retired')
  if (!tokens.length) return active
  const scored = active.map(lesson => {
    // Titles, tags and former ids are chosen for retrieval, so they outweigh the broader trigger and check text.
    const curated = [lesson.title, ...lesson.metadata.tags].join('\n')
    const broad = [lesson.sections.Trigger, ...(lesson.checks ?? [])].join('\n')
    // A former id matches only whole: its words would otherwise match half the corpus.
    const aliases = lesson.metadata.aliases ?? []
    const score = tokens.reduce((sum, token) => sum + (matches(curated, token) || aliases.includes(token) ? 2 : matches(broad, token) ? 1 : 0), 0)
    return { lesson, score }
  })
  return scored.filter(item => item.score > 0).sort((a, b) => b.score - a.score).map(item => item.lesson)
}

const escapeMarkdown = text => text.replace(/[\\`*_{}\[\]<>#|]/g, '\\$&').replace(/[\r\n]+/g, ' ')

export function runCli(args) {
  const [command, ...options] = args
  if (!['check', 'list', 'index'].includes(command)) throw new Error('Usage: node scripts/lessons.mjs check|list|index [--root <repo>] [--query <tokens>]')
  let root = DEFAULT_ROOT
  let query = ''
  const seen = new Set()
  for (let i = 0; i < options.length; i += 2) {
    const key = options[i]
    if (!['--root', '--query'].includes(key) || seen.has(key)) throw new Error(`unknown or duplicate option: ${key}`)
    const value = options[i + 1]
    if (value === undefined || value.startsWith('--') || !value.trim()) throw new Error(`${key} requires a nonempty value`)
    seen.add(key)
    if (key === '--root') root = resolve(value)
    else query = value
  }
  const { lessons, errors, skipped, skippedDirectories } = loadLessons(root)
  if (command === 'check') {
    // Retrieval keeps working past a limit; only the gate fails.
    const active = lessons.filter(lesson => lesson.metadata?.status !== 'retired')
    if (active.length > MAX_ACTIVE_LESSONS) errors.push(`${active.length} active lessons exceed the limit of ${MAX_ACTIVE_LESSONS}; add the incident to the lesson whose trigger covers its task`)
    for (const lesson of active) if (lesson.words > MAX_LESSON_WORDS) errors.push(`${lesson.path}: ${lesson.words} words exceed the limit of ${MAX_LESSON_WORDS}; leave incident detail to the linked evidence`)
    const corpusWords = active.reduce((sum, lesson) => sum + (lesson.words ?? 0), 0)
    if (corpusWords > MAX_CORPUS_WORDS) errors.push(`active lessons hold ${corpusWords} words, over the limit of ${MAX_CORPUS_WORDS}; condense or retire checks rather than split lessons`)
  }
  if (errors.length) throw new Error(`Lesson validation failed:\n${errors.join('\n')}`)
  const lines = []
  if (command === 'index') lines.push('# Lesson index', '', 'Generated navigation only; authoritative rules remain at their linked sources.', '')
  if (skipped.length) lines.push(`Skipped symlinks (not inspected): ${skipped.join(', ')}`)
  if (skippedDirectories.length) lines.push(`Warning: skipped directories (flat-only corpus; contents not inspected): ${skippedDirectories.join(', ')}`)
  if (!lessons.length) lines.push('0 lessons found; no corpus was validated. This is not a comprehensive pass or proof that an action is safe.')
  else if (command === 'check') {
    lines.push(`${lessons.length} lessons validated (including retired); format validation is not proof that an action is safe.`)
    for (const lesson of lessons.filter(item => item.assessmentNeeded && item.metadata.status !== 'retired')) lines.push(`${lesson.path}: assessment-needed (recurrence threshold reached; no automatic promotion)`)
  } else {
    const selected = selectLessons(lessons, query)
    lines.push(`${selected.length} active lessons${query ? ' matching query' : ''}.`, '')
    for (const lesson of selected) {
      const metadata = lesson.metadata
      const annotation = lesson.assessmentNeeded ? ' [assessment-needed; no automatic promotion]' : ''
      lines.push(`- [${escapeMarkdown(lesson.title)}](<${lesson.path.split('/').map(encodeURIComponent).join('/')}>) [${metadata.status}] [${metadata.scope}] tags: ${metadata.tags.map(escapeMarkdown).join(', ')}${annotation}`)
      // A lesson holds several checks; name the ones the query hit so the reader opens the right one.
      if (query) for (const check of (lesson.checks ?? []).filter(check => matchesAny(check, queryTokens(query)))) lines.push(`  - check: ${escapeMarkdown(check)}`)
    }
    if (!selected.length) lines.push('No matching active lessons. No results are not proof that an action is safe.')
  }
  return `${lines.join('\n')}\n`
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(runCli(process.argv.slice(2))) }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1 }
}
