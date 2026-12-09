#!/usr/bin/env node
/**
 * Report Iskra's task worktrees and, on request, remove the finished ones.
 *
 * The home repository is the checkout `--repo` names, by default the main checkout that
 * contains this script, including when the script is run from a linked worktree. When
 * the home repository carries `.corecode/project-registry.yaml` (corecode-infra does; Iskra has none),
 * every other repository the registry lists that owns a worktree under the root is
 * cleaned too. Without a registry only the home repository is cleaned.
 * A worktree under the root that belongs to any other repository is ignored. A worktree
 * of a covered repository that sits outside the root is reported and never removed.
 *
 * The root is shared with other tasks, so removal must name its scope:
 *
 *   - `--branch <name>,<name>` removes only those branches; a repeated `--branch` adds to
 *     the set rather than replacing it.
 *   - `--all` removes every finished worktree of this repository under the root.
 *   - `--remove` without either flag refuses.
 *
 * A worktree is removed only when the branch is merged into `origin/main`, the tree has
 * no uncommitted, untracked, or local-only ignored file, and no stash belongs to the
 * branch. Ignored build output does not block removal. Anything uncertain is kept.
 *
 *   node scripts/clean-worktrees.mjs
 *   node scripts/clean-worktrees.mjs --remove --branch docs/topic
 *   node scripts/clean-worktrees.mjs --remove --all
 *   node scripts/clean-worktrees.mjs --root <dir> --json
 *
 * Exit status: 0 when the run completed, 1 when a fetch or a removal failed, 2 on a
 * usage error. Kept worktrees are not failures.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOOL = 'clean-worktrees'
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const GH = process.env.CLEAN_WORKTREES_GH || 'gh'

function usage(message) {
  if (message) console.error(`${TOOL}: ${message}`)
  console.error(`usage: node scripts/${TOOL}.mjs [--remove (--branch name,name | --all)] [--keep-remote] [--root dir] [--repo dir] [--json]`)
  process.exit(2)
}

const args = process.argv.slice(2)
let remove = false
let keepRemote = false
let json = false
let branches = null
let all = false
let root = join(homedir(), '.worktrees')
let repoArg = null
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i]
  if (arg === '--remove') remove = true
  else if (arg === '--all') all = true
  else if (arg === '--keep-remote') keepRemote = true
  else if (arg === '--json') json = true
  else if (arg === '--root' || arg === '--branch' || arg === '--repo') {
    const value = args[i + 1]
    if (!value || value.startsWith('--')) usage(`${arg} needs a value`)
    if (arg === '--branch') {
      branches ??= new Set()
      for (const name of value.split(',')) if (name.trim()) branches.add(name.trim())
    }
    else if (arg === '--repo') repoArg = resolve(value)
    else root = resolve(value)
    i += 1
  } else if (arg === '-h' || arg === '--help') usage()
  else usage(`unknown argument: ${arg}`)
}

if (branches && all) usage('--branch and --all are mutually exclusive')
if (remove && !branches && !all) {
  usage('--remove needs a removal scope: name the branch this task created with --branch <name>, or use --all to clean the whole root')
}
if (branches && branches.size === 0) usage('--branch needs a branch name')

function git(cwd, ...gitArgs) {
  const result = spawnSync('git', ['-C', cwd, ...gitArgs], { encoding: 'utf8' })
  const err = `${result.stderr ?? ''}${result.stdout ?? ''}${result.error?.message ?? ''}`.trim()
  return { ok: result.status === 0, out: (result.stdout ?? '').trim(), err }
}

function gitOut(cwd, ...gitArgs) {
  const result = git(cwd, ...gitArgs)
  return result.ok ? result.out : null
}

function repositoryFrom(start) {
  const common = gitOut(start, 'rev-parse', '--path-format=absolute', '--git-common-dir')
  return common ? dirname(common) : null
}

const home = repositoryFrom(repoArg ?? SCRIPT_DIR)
if (!home) usage(`not a git checkout: ${repoArg ?? SCRIPT_DIR}`)

const realRoot = existsSync(root) ? realpathSync(root) : root

// The configured URL, not `git remote get-url`, which applies insteadOf rewrites.
function originSlug(repoPath) {
  const url = gitOut(repoPath, 'config', '--get', 'remote.origin.url') ?? ''
  return url.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/i)?.[1] ?? null
}

function repositoryContext(repoPath) {
  const remoteHead = gitOut(repoPath, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD')
  const main = remoteHead?.startsWith('origin/') ? remoteHead.slice('origin/'.length) : 'main'
  return { repo: repoPath, slug: originSlug(repoPath), main }
}

const REGENERABLE = /(^|\/)(node_modules|dist|build|out|target|coverage|\.next|\.turbo|\.cache|\.pnpm-store|__pycache__|\.pytest_cache|\.venv|venv|\.wrangler|\.vercel|\.svelte-kit|\.parcel-cache|\.gradle|\.terraform|\.husky\/_)(\/|$)|\.(pyc|log|tsbuildinfo)$|(^|\/)(\.DS_Store|next-env\.d\.ts)$/
const LOCAL_ONLY = /(^|\/)\.env[^/]*$|\.(local|pem|key|p12|pfx|crt|keystore|jks|sqlite3?|db)$|(^|\/)(secrets?|credentials?)(\.[^/]*)?$/i

function within(path, dir) {
  const rel = relative(dir, path)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

function realOrSelf(path) {
  try { return realpathSync(path) } catch { return path }
}

function listWorktrees(repoPath) {
  const out = gitOut(repoPath, 'worktree', 'list', '--porcelain')
  if (out === null) return null
  const entries = []
  let current = null
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) { current = { path: line.slice('worktree '.length) }; entries.push(current) }
    else if (!current) continue
    else if (line.startsWith('HEAD ')) current.head = line.slice('HEAD '.length)
    else if (line.startsWith('branch ')) current.branch = line.slice('branch '.length).replace(/^refs\/heads\//, '')
    else if (line === 'detached') current.detached = true
    else if (line === 'bare') current.bare = true
    else if (line.startsWith('locked')) current.locked = line.slice('locked'.length).trim() || true
    else if (line.startsWith('prunable')) current.prunable = line.slice('prunable'.length).trim() || true
  }
  return entries.slice(1)
}

let ghWorks = null
function pullRequests(repository, branch) {
  if (!repository || ghWorks === false) return null
  const result = spawnSync(GH, [
    'pr', 'list', '--repo', repository, '--head', branch, '--state', 'all',
    '--json', 'number,state,headRefOid', '--limit', '50',
  ], { encoding: 'utf8', timeout: 15000 })
  if (result.status !== 0) {
    if (result.error?.code === 'ENOENT') ghWorks = false
    return null
  }
  ghWorks = true
  try { return JSON.parse(result.stdout) } catch { return null }
}

function ignoredEntries(path) {
  const out = gitOut(path, 'status', '--porcelain', '--ignored=traditional', '--untracked-files=normal')
  if (out === null) return null
  return out.split('\n').filter((line) => line.startsWith('!! ')).map((line) => line.slice(3))
}

function directories(dir) {
  try { return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(dir, entry.name)) } catch { return [] }
}

// The repositories besides the home one that the home repository's registry lists and
// that own a worktree under the root, at <root>/<task> or <root>/<repository>/<task>.
// A worktree checkout has a .git file; a directory there is a clone of its own.
function registeredRepositories(homeRepo) {
  let registry
  try { registry = readFileSync(join(homeRepo, '.corecode', 'project-registry.yaml'), 'utf8') } catch { return [] }
  const listed = new Set([...registry.matchAll(/^\s*repository:\s*(\S+)\s*$/gm)].map((match) => match[1].toLowerCase()))
  const found = new Set()
  for (const dir of directories(realRoot).flatMap((dir) => [dir, ...directories(dir)])) {
    try { if (!statSync(join(dir, '.git')).isFile()) continue } catch { continue }
    const owner = repositoryFrom(dir)
    if (!owner || realOrSelf(owner) === realOrSelf(homeRepo)) continue
    if (listed.has(originSlug(owner)?.toLowerCase())) found.add(realOrSelf(owner))
  }
  return [...found].sort()
}

function stashOnBranch(repoPath, branch) {
  const out = gitOut(repoPath, 'stash', 'list', '--format=%gs') ?? ''
  return out.split('\n').filter((line) => line.startsWith(`On ${branch}:`) || line.startsWith(`WIP on ${branch}:`)).length
}

function mergeState(ctx, branch, head, remoteMain) {
  const { repo: repoPath, slug: repository, main } = ctx
  if (git(repoPath, 'merge-base', '--is-ancestor', head, remoteMain).ok) {
    const firstParent = gitOut(repoPath, 'rev-list', '--first-parent', remoteMain) ?? ''
    if (!firstParent.split('\n').includes(head)) return { merged: true, how: 'merge commit on origin/main' }
    if (!branch) return { merged: true, how: `detached at a commit already on origin/${main}` }
    const done = pullRequests(repository, branch)?.find((pr) => pr.state === 'MERGED' && pr.headRefOid === head)
    if (done) return { merged: true, how: `pull request #${done.number} merged with this head` }
    return { unused: true }
  }
  if (branch) {
    const prs = pullRequests(repository, branch)
    const open = prs?.find((pr) => pr.state === 'OPEN')
    if (open) return { merged: false, why: `pull request #${open.number} is still open` }
    const done = prs?.find((pr) => pr.state === 'MERGED' && pr.headRefOid === head)
    if (done) return { merged: true, how: `pull request #${done.number} merged with this head` }
    const later = prs?.find((pr) => pr.state === 'MERGED')
    if (later) return { merged: false, why: `pull request #${later.number} merged a different head; commits made after it are not on ${main}` }
  }
  const cherry = gitOut(repoPath, 'cherry', remoteMain, head)
  if (cherry !== null && cherry !== '' && cherry.split('\n').every((line) => line.startsWith('-'))) {
    return { merged: true, how: `every commit already applied to origin/${main}` }
  }
  const count = gitOut(repoPath, 'rev-list', '--count', `${remoteMain}..${head}`) ?? '?'
  const ghNote = branch && repository && ghWorks === false ? '; gh is unavailable, so a squash merge cannot be proven' : ''
  return { merged: false, why: `${count} commit(s) not on origin/${main}${ghNote}` }
}

function linkBroken(path) {
  const dotGit = join(path, '.git')
  try {
    if (!statSync(dotGit).isFile()) return false
    const target = /^gitdir:\s*(.+)\s*$/m.exec(readFileSync(dotGit, 'utf8'))?.[1]
    return Boolean(target) && !existsSync(target)
  } catch { return false }
}

function assess(ctx, wt, remoteMain) {
  const item = { path: wt.path, branch: wt.branch ?? null, head: wt.head }
  const keep = (reason) => ({ ...item, action: 'keep', reason })
  if (wt.bare) return keep('bare repository entry')
  if (wt.locked) return keep(`locked${wt.locked === true ? '' : `: ${wt.locked}`}`)
  if (wt.prunable || !existsSync(wt.path)) return { ...item, action: 'prune', reason: 'directory is gone; only Git metadata remains' }
  if (!within(realOrSelf(wt.path), realRoot)) return keep(`outside ${root}; only worktrees under the root are cleaned`)
  if (wt.branch === ctx.main) return keep(`has ${ctx.main} checked out`)
  if (linkBroken(wt.path)) return { ...item, action: 'keep', reason: 'link broken: the main checkout moved; --remove repairs the link with git worktree repair, then assesses it', broken: true }
  const status = gitOut(wt.path, 'status', '--porcelain', '--untracked-files=all')
  if (status === null) return keep('git status failed in the worktree')
  const changes = status.split('\n').filter(Boolean)
  if (changes.length) return keep(`${changes.length} uncommitted or untracked change(s)`)
  const ignored = ignoredEntries(wt.path)
  if (ignored === null) return keep('could not list ignored files')
  const localOnly = ignored.filter((entry) => LOCAL_ONLY.test(entry.replace(/\/$/, '')))
  if (localOnly.length) return keep(`ignored local file(s) would be lost: ${localOnly.slice(0, 3).join(', ')}${localOnly.length > 3 ? ', …' : ''}`)
  const unknownIgnored = ignored.filter((entry) => !REGENERABLE.test(entry.replace(/\/$/, '')))
  if (unknownIgnored.length) {
    return keep(`ignored file(s) that are not build output would be lost: ${unknownIgnored.slice(0, 3).join(', ')}${unknownIgnored.length > 3 ? ', …' : ''}`)
  }
  if (wt.branch) {
    const stashes = stashOnBranch(ctx.repo, wt.branch)
    if (stashes) return keep(`${stashes} stash entr${stashes === 1 ? 'y' : 'ies'} made on ${wt.branch}`)
  }
  const state = mergeState(ctx, wt.branch, wt.head, remoteMain)
  if (state.unused) return { ...item, action: 'keep', reason: 'no commits of its own (unused); remove it by hand if the task is abandoned', unused: true }
  if (!state.merged) return keep(state.why)
  return { ...item, action: 'remove', reason: state.how }
}

function removeOne(repoPath, item) {
  const done = []
  const removed = git(repoPath, 'worktree', 'remove', item.path)
  if (!removed.ok) return { ok: false, done, error: `git worktree remove refused: ${removed.err.split('\n')[0]}` }
  done.push('worktree removed')
  if (!item.branch) return { ok: true, done }
  const local = git(repoPath, 'branch', '-D', item.branch)
  done.push(local.ok ? 'local branch deleted' : `local branch kept (${local.err.split('\n')[0]})`)
  if (keepRemote) return { ok: true, done }
  const remoteTip = gitOut(repoPath, 'rev-parse', '--verify', '--quiet', `refs/remotes/origin/${item.branch}`)
  if (!remoteTip) { done.push('no remote branch'); return { ok: true, done } }
  if (remoteTip !== item.head) { done.push('remote branch kept: it points at a different commit'); return { ok: true, done } }
  const pushed = git(repoPath, 'push', '--quiet', 'origin', '--delete', item.branch)
  done.push(pushed.ok ? 'remote branch deleted' : `remote branch kept (${pushed.err.split('\n')[0]})`)
  return { ok: true, done }
}

const scope = branches ? '--branch' : all ? '--all' : 'report'
const inScope = (item) => !branches || (item.branch !== null && branches.has(item.branch))
const outOfScope = (item) => ({ ...item, action: 'keep', reason: `merged, but not in this run's scope; name it with --branch ${item.branch ?? '<detached>'} or use --all`, outOfScope: true })
const seenBranches = new Set()
const results = []
const errors = []

function cleanRepository(ctx) {
  const name = ctx.slug ?? ctx.repo
  const worktrees = listWorktrees(ctx.repo)
  if (worktrees === null) { errors.push(`${name}: git worktree list failed`); return }
  if (!worktrees.length) return
  const fetched = git(ctx.repo, 'fetch', '--prune', '--quiet', 'origin')
  const remoteMain = gitOut(ctx.repo, 'rev-parse', '--verify', '--quiet', `refs/remotes/origin/${ctx.main}`)
  if (!fetched.ok || !remoteMain) {
    errors.push(`${name}: ${fetched.ok ? `origin/${ctx.main} not found` : `fetch failed: ${fetched.err.split('\n')[0]}`}`)
    for (const wt of worktrees) results.push({ repository: name, path: wt.path, branch: wt.branch ?? null, head: wt.head, action: 'keep', reason: 'not assessed: fetch failed' })
    return
  }
  for (const wt of worktrees) {
    if (wt.branch && branches?.has(wt.branch)) seenBranches.add(wt.branch)
    let item = { repository: name, ...assess(ctx, wt, remoteMain) }
    if (!inScope(item) && item.action === 'remove') item = outOfScope(item)
    if (remove && item.broken) {
      const repaired = git(ctx.repo, 'worktree', 'repair', wt.path)
      item = repaired.ok && !linkBroken(wt.path)
        ? { repository: name, ...assess(ctx, wt, remoteMain), repaired: true }
        : { ...item, reason: `link broken and git worktree repair failed: ${repaired.err.split('\n')[0]}` }
      if (!inScope(item) && item.action === 'remove') item = outOfScope(item)
    }
    if (remove && item.action === 'remove') {
      const outcome = removeOne(ctx.repo, item)
      item.outcome = outcome.done
      if (!outcome.ok) { item.action = 'keep'; item.reason = outcome.error; errors.push(`${item.path}: ${outcome.error}`) }
      else item.action = 'removed'
    } else if (remove && item.action === 'prune') {
      const pruned = git(ctx.repo, 'worktree', 'prune')
      item.action = pruned.ok ? 'pruned' : 'prune'
    }
    results.push(item)
  }
}

const repositories = [home, ...registeredRepositories(home)].map(repositoryContext)
for (const ctx of repositories) cleanRepository(ctx)
const names = repositories.map((ctx) => ctx.slug ?? ctx.repo)

for (const branch of branches ?? []) {
  if (!seenBranches.has(branch)) errors.push(`--branch ${branch} matched no worktree of ${names.join(', ')}; it may already be cleaned, or named differently`)
}

if (json) {
  console.log(JSON.stringify({ root, remove, scope, branches: branches ? [...branches] : null, repositories: names, worktrees: results, errors }, null, 2))
} else {
  const scopeNote = scope === '--branch'
    ? `scope: --branch ${[...branches].join(',')}`
    : scope === '--all' ? 'scope: --all (every worktree of these repositories under the root)' : 'report only; add --remove with --branch <name> or --all'
  console.log(`worktree root: ${root} (${scopeNote})`)
  console.log(`repositories: ${names.join(', ')}`)
  const label = { remove: 'DONE ', removed: 'GONE ', prune: 'STALE', pruned: 'GONE ', keep: 'KEEP ' }
  for (const item of results) {
    const where = item.path.startsWith(root + sep) ? `~${sep}${relative(homedir(), item.path)}` : item.path
    const what = item.branch ? item.branch : `detached ${item.head?.slice(0, 9) ?? ''}`
    const verdict = item.action === 'remove'
      ? `merged (${item.reason}); --remove with --branch ${item.branch} or --all will delete it`
      : item.reason
    console.log(`  ${label[item.action] ?? item.action}  ${where}  [${what}]  ${verdict}`)
    if (item.repaired) console.log('         link repaired with git worktree repair')
    if (item.outcome) console.log(`         ${item.outcome.join(', ')}`)
  }
  if (!results.length) console.log('  no task worktrees found')
  for (const error of errors) console.log(`  ERROR ${error}`)
  const counts = results.reduce((acc, item) => ({ ...acc, [item.action]: (acc[item.action] ?? 0) + 1 }), {})
  console.log(`\n${Object.entries(counts).map(([key, value]) => `${value} ${key}`).join(', ') || 'nothing to do'}`)
}
process.exit(errors.length ? 1 : 0)
