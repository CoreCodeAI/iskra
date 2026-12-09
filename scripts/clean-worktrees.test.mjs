import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./clean-worktrees.mjs', import.meta.url))
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
  CLEAN_WORKTREES_GH: 'false',
}

function git(cwd, ...args) {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: GIT_ENV })
  assert.equal(result.status, 0, `${args.join(' ')}\n${result.stderr}`)
  return result.stdout.trim()
}

function must(result, command) {
  assert.equal(result.status, 0, `${command}\n${result.stderr}`)
}

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'iskra-worktrees-'))
  t.after(() => {
    assert.equal(dirname(root), realpathSync(tmpdir()))
    assert.ok(root.startsWith(join(realpathSync(tmpdir()), 'iskra-worktrees-')))
    rmSync(root, { recursive: true, force: true })
  })
  const origin = join(root, 'origin.git')
  const repo = join(root, 'repo')
  const trees = join(root, 'trees')
  must(spawnSync('git', ['init', '--bare', '-b', 'main', origin], { encoding: 'utf8', env: GIT_ENV }), 'init --bare')
  must(spawnSync('git', ['init', '-b', 'main', repo], { encoding: 'utf8', env: GIT_ENV }), 'init')
  git(repo, 'commit', '--allow-empty', '-m', 'init')
  git(repo, 'remote', 'add', 'origin', origin)
  git(repo, 'push', '-u', 'origin', 'main')
  mkdirSync(trees)
  return { root, repo, trees }
}

function run(repo, trees, extra = []) {
  return spawnSync(process.execPath, [SCRIPT, '--repo', repo, '--root', trees, '--json', ...extra], { encoding: 'utf8', env: GIT_ENV })
}

function addWorktree(repo, trees, branch) {
  const path = join(trees, branch.replaceAll('/', '-'))
  git(repo, 'worktree', 'add', '-b', branch, path)
  return path
}

function merge(repo, branch) {
  git(repo, 'merge', '--no-ff', branch, '-m', `merge ${branch}`)
  git(repo, 'push', 'origin', 'main')
}

test('usage errors refuse before touching a checkout', () => {
  for (const args of [['--remove'], ['--remove', '--branch', 'a', '--all'], ['--nope']]) {
    const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
    assert.equal(result.status, 2, result.stderr)
  }
})

test('a dirty worktree is kept and --remove does not delete it', (t) => {
  const { repo, trees } = fixture(t)
  const path = addWorktree(repo, trees, 'fix/dirty')
  writeFileSync(join(path, 'scratch.txt'), 'local\n')
  const report = run(repo, trees, ['--remove', '--branch', 'fix/dirty'])
  assert.equal(report.status, 0, report.stderr)
  const body = JSON.parse(report.stdout)
  const item = body.worktrees.find((entry) => entry.branch === 'fix/dirty')
  assert.equal(item.action, 'keep')
  assert.match(item.reason, /uncommitted or untracked/)
  assert.equal(realpathSync(path), path)
})

test('an unmerged branch is kept', (t) => {
  const { repo, trees } = fixture(t)
  const path = addWorktree(repo, trees, 'fix/open')
  git(path, 'commit', '--allow-empty', '-m', 'open')
  const report = run(repo, trees)
  assert.equal(report.status, 0, report.stderr)
  const item = JSON.parse(report.stdout).worktrees.find((entry) => entry.branch === 'fix/open')
  assert.equal(item.action, 'keep')
  assert.match(item.reason, /not on origin\/main/)
})

test('a clean merged worktree is removed only when its branch is named', (t) => {
  const { root, repo, trees } = fixture(t)
  const path = addWorktree(repo, trees, 'docs/done')
  git(path, 'commit', '--allow-empty', '-m', 'done')
  merge(repo, 'docs/done')
  const outside = join(root, 'elsewhere')
  git(repo, 'worktree', 'add', '-b', 'docs/outside', outside)
  git(outside, 'commit', '--allow-empty', '-m', 'outside')
  merge(repo, 'docs/outside')

  const report = run(repo, trees)
  const body = JSON.parse(report.stdout)
  const done = body.worktrees.find((entry) => entry.branch === 'docs/done')
  const out = body.worktrees.find((entry) => entry.branch === 'docs/outside')
  assert.equal(done.action, 'remove', done.reason)
  assert.equal(out.action, 'keep')
  assert.match(out.reason, /outside/)

  const removed = run(repo, trees, ['--remove', '--branch', 'docs/done'])
  assert.equal(removed.status, 0, removed.stderr)
  const after = JSON.parse(removed.stdout).worktrees.find((entry) => entry.branch === 'docs/done')
  assert.equal(after.action, 'removed')
  assert.throws(() => realpathSync(path))
  assert.equal(realpathSync(outside), outside)
})

test('a repeated --branch adds to the scope instead of replacing it', (t) => {
  const { repo, trees } = fixture(t)
  const paths = ['docs/one', 'docs/two', 'docs/three'].map((branch) => {
    const path = addWorktree(repo, trees, branch)
    git(path, 'commit', '--allow-empty', '-m', branch)
    merge(repo, branch)
    return path
  })

  const removed = run(repo, trees, ['--remove', '--branch', 'docs/one', '--branch', 'docs/two,docs/three'])
  assert.equal(removed.status, 0, removed.stderr)
  const body = JSON.parse(removed.stdout)
  assert.deepEqual([...body.branches].sort(), ['docs/one', 'docs/three', 'docs/two'])
  for (const path of paths) assert.throws(() => realpathSync(path))
})

test('ignored build output does not block removal, and a local env file does', (t) => {
  const { repo, trees } = fixture(t)
  writeFileSync(join(repo, '.gitignore'), 'node_modules/\nnext-env.d.ts\n.env\n')
  git(repo, 'add', '.gitignore')
  git(repo, 'commit', '-m', 'ignore')
  git(repo, 'push', 'origin', 'main')

  const built = addWorktree(repo, trees, 'fix/built')
  git(built, 'commit', '--allow-empty', '-m', 'built')
  merge(repo, 'fix/built')
  mkdirSync(join(built, 'node_modules'))
  writeFileSync(join(built, 'node_modules', 'pkg.js'), 'x\n')
  // `next build` writes it beside the app; it is regenerated on the next build.
  writeFileSync(join(built, 'next-env.d.ts'), '/// <reference types="next" />\n')

  const secret = addWorktree(repo, trees, 'fix/secret')
  git(secret, 'commit', '--allow-empty', '-m', 'secret')
  merge(repo, 'fix/secret')
  writeFileSync(join(secret, '.env'), 'TOKEN=1\n')

  const report = run(repo, trees)
  const body = JSON.parse(report.stdout)
  assert.equal(body.worktrees.find((entry) => entry.branch === 'fix/built').action, 'remove')
  const kept = body.worktrees.find((entry) => entry.branch === 'fix/secret')
  assert.equal(kept.action, 'keep')
  assert.match(kept.reason, /\.env/)
})

test('a run from the registry repository also cleans registered repositories, and only those', (t) => {
  const { root, repo, trees } = fixture(t)
  mkdirSync(join(repo, '.corecode'))
  writeFileSync(join(repo, '.corecode', 'project-registry.yaml'), 'projects:\n  - id: app\n    repository: alphafoxai/corecode-app\n')
  git(repo, 'add', '.corecode')
  git(repo, 'commit', '-m', 'registry')
  git(repo, 'push', 'origin', 'main')

  // Each sibling's origin reads as a GitHub URL, rewritten to a local bare repository.
  const sibling = (name, slug) => {
    const origin = join(root, `${name}.git`)
    const checkout = join(root, name)
    must(spawnSync('git', ['init', '--bare', '-b', 'main', origin], { encoding: 'utf8', env: GIT_ENV }), 'init --bare')
    must(spawnSync('git', ['init', '-b', 'main', checkout], { encoding: 'utf8', env: GIT_ENV }), 'init')
    git(checkout, 'config', `url.${origin}.insteadOf`, `https://github.com/${slug}.git`)
    git(checkout, 'remote', 'add', 'origin', `https://github.com/${slug}.git`)
    git(checkout, 'commit', '--allow-empty', '-m', 'init')
    git(checkout, 'push', '-u', 'origin', 'main')
    mkdirSync(join(trees, name))
    const path = join(trees, name, 'task')
    git(checkout, 'worktree', 'add', '-b', 'feat/task', path)
    git(path, 'commit', '--allow-empty', '-m', 'task')
    merge(checkout, 'feat/task')
    return path
  }
  const app = sibling('corecode-app', 'alphafoxai/corecode-app')
  const other = sibling('other', 'someone/other')

  const report = JSON.parse(run(repo, trees).stdout)
  assert.deepEqual(report.repositories.slice(1), ['alphafoxai/corecode-app'])
  const found = report.worktrees.find((entry) => entry.path === app)
  assert.equal(found?.repository, 'alphafoxai/corecode-app')
  assert.equal(found.action, 'remove', found.reason)
  assert.equal(report.worktrees.find((entry) => entry.path === other), undefined, 'an unregistered repository is not touched')

  const removed = run(repo, trees, ['--remove', '--branch', 'feat/task'])
  assert.equal(removed.status, 0, removed.stdout)
  assert.equal(JSON.parse(removed.stdout).worktrees.find((entry) => entry.path === app).action, 'removed')
  assert.throws(() => realpathSync(app))
  assert.equal(realpathSync(other), other)
})
