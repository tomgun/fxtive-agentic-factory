import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { commit, start, review, drop } from '../vcs.mjs'
import { project } from '../project.mjs'
import { store } from '../store.mjs'
import { trustStore } from '../ledger.mjs'
import { createEngine } from '../commands.mjs'

const git = (dir, ...args) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
// A test identity that lives only in the test repository.
const repo = (dir) => {
  git(dir, 'init', '-q')
  git(dir, 'config', 'user.name', 'Testi')
  git(dir, 'config', 'user.email', 'testi@example.invalid')
  git(dir, 'config', 'commit.gpgsign', 'false')
}
const tmp = (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-vcs-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  return home
}

test('a commit takes exactly the named files, leaves other work alone, and a folder without a repository gets nothing', (t) => {
  const dir = tmp(t)
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text)
  put('a.mjs', 'export const a = 1\n')
  // No repository: nothing happens and nothing is created.
  assert.equal(commit(dir, ['a.mjs'], 'x'), undefined)
  assert.equal(fs.existsSync(path.join(dir, '.git')), false)
  repo(dir)
  put('oma.txt', 'kesken\n')
  put('b.mjs', 'export const b = 1\n')
  git(dir, 'add', 'oma.txt')
  // The first commit of a repository, a new file, and a name that does not exist anywhere.
  const first = commit(dir, ['a.mjs', 'puuttuu.mjs'], 'Ensimmäinen\n\nR-1')
  assert.deepEqual([first.files, /^[0-9a-f]{7,}$/.test(first.id)], [['a.mjs'], true])
  assert.equal(git(dir, 'show', '--name-only', '--format=%s', 'HEAD').stdout, 'Ensimmäinen\n\na.mjs\n')
  // The person's own staged and unstaged work is where it was.
  assert.equal(git(dir, 'status', '--porcelain').stdout, 'A  oma.txt\n?? b.mjs\n')
  // A change and a removal in one commit. Unchanged names make no empty commit.
  put('a.mjs', 'export const a = 2\n')
  git(dir, 'add', 'b.mjs')
  git(dir, 'commit', '-q', '-m', 'b', '--', 'b.mjs')
  fs.rmSync(path.join(dir, 'b.mjs'))
  assert.deepEqual(commit(dir, ['a.mjs', 'b.mjs'], 'Toinen').files, ['a.mjs', 'b.mjs'])
  assert.equal(git(dir, 'show', '--name-status', '--format=', 'HEAD').stdout, 'M\ta.mjs\nD\tb.mjs\n')
  assert.equal(commit(dir, ['a.mjs'], 'Tyhjä'), undefined)
  assert.equal(git(dir, 'rev-list', '--count', 'HEAD').stdout, '3\n')
  // Control characters never reach the history, and a refused commit is told, not thrown.
  put('a.mjs', 'export const a = 3\n')
  commit(dir, ['a.mjs'], 'Otsikko\x1b[31m\u202e')
  assert.equal(git(dir, 'log', '-1', '--format=%s').stdout, 'Otsikko[31m\n')
  put('a.mjs', 'export const a = 4\n')
  fs.mkdirSync(path.join(dir, '.git', 'hooks'), { recursive: true })
  fs.writeFileSync(path.join(dir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\necho ei käy >&2\nexit 1\n', { mode: 0o755 })
  assert.match(commit(dir, ['a.mjs'], 'Estetty').note, /ei käy/)
})

test('a new project starts as a repository with one commit of exactly its first files', (t) => {
  const dir = path.join(tmp(t), 'uusi')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'README.md'), '# uusi\n')
  const env = { GIT_AUTHOR_NAME: 'Testi', GIT_AUTHOR_EMAIL: 'testi@example.invalid', GIT_COMMITTER_NAME: 'Testi', GIT_COMMITTER_EMAIL: 'testi@example.invalid' }
  const made = start(dir, ['README.md'], 'Uusi projekti', env)
  assert.deepEqual(made.files, ['README.md'])
  assert.equal(git(dir, 'log', '--format=%s').stdout, 'Uusi projekti\n')
  // A folder that already is inside a repository is never initialised again.
  fs.mkdirSync(path.join(dir, 'ali'))
  assert.equal(start(path.join(dir, 'ali'), [], 'x', env), undefined)
  assert.equal(fs.existsSync(path.join(dir, 'ali', '.git')), false)
})

test('saving a task commits the files it wrote under the task title and its requirements, and nothing else', async (t) => {
  const home = tmp(t)
  const dir = path.join(home, 'projekti')
  const put = (name, text, root = dir) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), typeof text === 'string' ? text : JSON.stringify(text, null, 2) + '\n')
  }
  const head = "import {test} from 'node:test';import assert from 'node:assert/strict';import {limit} from '../src/limits.mjs'\n"
  put('src/limits.mjs', 'export const limit = 100\n')
  put('tests/limit.test.mjs', head + "test('R-1/C-1 limit holds',()=>assert.equal(limit,100))\n")
  put('fxtive.tests.json', { schema: 1, node: ['tests/limit.test.mjs'], minTests: 1 })
  put('fxtive.requirements.json', { schema: 1, project: 'p', requirements: [{ id: 'R-1', text: 'Tuonnilla on yläraja.', criteria: [{ id: 'C-1', text: 'Raja on 100.', checks: ['tests/limit.test.mjs#R-1/C-1 limit holds'] }] }] })
  repo(dir)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'alku')
  put('oma.txt', 'kesken\n')
  const p = project(dir)
  const db = store(':memory:')
  const engine = createEngine({ projects: [p], db, edit: true, allowNode: true, trust: trustStore(path.join(home, '.fxtive', 'trust')), operator: 't', vcs: { commit, review, drop } })
  t.after(async () => {
    await engine.close()
    db.close()
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  await run('baseline', { confirm: (await run('baseline')).token, reason: 'alku' })
  await run('verify')
  let chat = await run('new')
  chat = await run('rename', { id: chat.id, rev: chat.rev, title: 'Raja 200' })
  const proposal = { format: 'fxtive-proposal', version: 1, request: 'Raja 200', items: [{ key: 'a', by: 'user', op: 'change', ref: 'R-1/C-1', text: 'Raja on 200.' }] }
  await run('propose', { id: chat.id, proposal, confirm: (await run('propose', { id: chat.id, proposal })).token })
  const copy = path.join(home, 'kopio')
  fs.cpSync(dir, copy, { recursive: true, filter: (f) => !f.includes('.git') })
  put('src/limits.mjs', 'export const limit = 200\n', copy)
  put('tests/limit.test.mjs', head + "test('R-1/C-1 limit holds',()=>assert.equal(limit,200))\n", copy)
  // A picture comes along as bytes that are not text, and is in the branch and the commit exactly as it was.
  const mark = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x00, 0xff, 0xfe, 0x80])
  fs.writeFileSync(path.join(copy, 'src/mark.png'), mark)
  const blob = (rev) => spawnSync('git', ['-C', dir, 'cat-file', 'blob', rev + ':src/mark.png']).stdout
  chat = await run('get', { id: chat.id })
  chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy, changes: ['R-1'] })
  // Before anything is saved the open change sets can be looked at as a branch. The project folder does not move.
  const name = 'fxtive/tehtava-' + chat.id
  const shown = await run('branch', { id: chat.id })
  assert.deepEqual([shown.review.branch, shown.review.files, shown.review.onto], [name, ['src/limits.mjs', 'src/mark.png', 'tests/limit.test.mjs'], git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()])
  assert.ok(blob(name).equals(mark))
  assert.equal(fs.existsSync(path.join(dir, 'src/mark.png')), false)
  assert.equal(git(dir, 'log', '-1', '--format=%B', name).stdout.trim(), 'Raja 200\n\nEhdotus katselmoitavaksi, ei vielä testattu eikä tallennettu.\nVaatimukset: R-1')
  assert.equal(git(dir, 'show', name + ':src/limits.mjs').stdout, 'export const limit = 200\n')
  assert.equal(fs.readFileSync(path.join(dir, 'src/limits.mjs'), 'utf8'), 'export const limit = 100\n')
  assert.equal(git(dir, 'rev-list', '--count', 'HEAD').stdout, '1\n')
  const seen = await run('land', { id: chat.id })
  const done = await run('land', { id: chat.id, confirm: seen.token })
  assert.equal(done.stopped, undefined)
  // Saved: the main line has one new commit for the task, and the branch that showed it is gone.
  assert.equal(git(dir, 'rev-list', '--count', 'HEAD').stdout, '2\n')
  assert.equal(git(dir, 'branch', '--list', 'fxtive/*').stdout, '')
  await assert.rejects(run('branch', { id: chat.id }), /ei ole avoimia muutosjoukkoja/)
  assert.deepEqual(done.commit?.files, ['fxtive.requirements.json', 'src/limits.mjs', 'src/mark.png', 'tests/limit.test.mjs'])
  assert.ok(blob('HEAD').equals(mark) && fs.readFileSync(path.join(dir, 'src/mark.png')).equals(mark))
  assert.equal(git(dir, 'log', '-1', '--format=%B').stdout.trim(), 'Raja 200\n\nVaatimukset: R-1\nTallennettu Fxtivellä: 2 muutosjoukkoa')
  assert.equal(git(dir, 'status', '--porcelain').stdout, '?? oma.txt\n')
})

test('fxtive new tells that the repository and the first commit were made', (t) => {
  const dir = path.join(tmp(t), 'peli')
  const entry = fileURLToPath(new URL('../scaffold.mjs', import.meta.url))
  const r = spawnSync(process.execPath, [entry, dir], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'Testi', GIT_AUTHOR_EMAIL: 'testi@example.invalid', GIT_COMMITTER_NAME: 'Testi', GIT_COMMITTER_EMAIL: 'testi@example.invalid' } })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Git: repo luotu ja ensimmäinen commit tehty \([0-9a-f]{7,}\)\.\n/)
  assert.equal(git(dir, 'status', '--porcelain').stdout, '')
  assert.equal(git(dir, 'show', '--name-only', '--format=%s', 'HEAD').stdout, 'Uusi projekti peli\n\nAGENTS.md\nREADME.md\nfxtive.tests.json\npackage.json\n')
})

test('a review branch shows proposed files as one commit on the present state without touching the folder, the index or the checked-out branch', (t) => {
  const dir = tmp(t)
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text)
  const files = [
    { name: 'a.mjs', text: 'export const a = 2\n' },
    { name: 'uusi/c.mjs', text: 'export const c = 1\n' },
    { name: 'b.mjs', text: null },
  ]
  assert.equal(review(dir, 'fxtive/t-1', files, 'x'), undefined)
  repo(dir)
  assert.match(review(dir, 'fxtive/t-1', files, 'x').note, /ei ole vielä yhtään committia/)
  put('a.mjs', 'export const a = 1\n')
  put('b.mjs', 'export const b = 1\n')
  fs.chmodSync(path.join(dir, 'a.mjs'), 0o755)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'alku')
  put('oma.txt', 'kesken\n')
  git(dir, 'add', 'oma.txt')
  put('a.mjs', 'export const a = 1 // kesken\n')
  const before = [git(dir, 'status', '--porcelain').stdout, git(dir, 'rev-parse', 'HEAD', '--abbrev-ref', 'HEAD').stdout]
  const made = review(dir, 'fxtive/t-1', files, 'Otsikko\x1b\n\nSelitys')
  assert.deepEqual([made.branch, made.files, made.onto], ['fxtive/t-1', ['a.mjs', 'b.mjs', 'uusi/c.mjs'], before[1].split('\n')[1]])
  assert.deepEqual([git(dir, 'status', '--porcelain').stdout, git(dir, 'rev-parse', 'HEAD', '--abbrev-ref', 'HEAD').stdout], before)
  assert.equal(git(dir, 'log', '--format=%s', 'HEAD..fxtive/t-1').stdout, 'Otsikko\n')
  assert.equal(git(dir, 'diff', '--name-status', 'HEAD', 'fxtive/t-1').stdout, 'M\ta.mjs\nD\tb.mjs\nA\tuusi/c.mjs\n')
  // The file keeps its mode, and the person's unfinished edit is not in the branch.
  assert.match(git(dir, 'ls-tree', 'fxtive/t-1', 'a.mjs').stdout, /^100755 /)
  assert.equal(git(dir, 'show', 'fxtive/t-1:a.mjs').stdout, 'export const a = 2\n')
  // Shown again after a correction: the new state is one more commit on the branch, so comments made on the earlier one keep their place.
  const fixed = [files[0], { name: 'uusi/c.mjs', text: 'export const c = 2\n' }, files[2]]
  const first = git(dir, 'rev-parse', 'fxtive/t-1').stdout.trim()
  const second = review(dir, 'fxtive/t-1', fixed, 'Otsikko', {}, 'Korjaukset')
  assert.equal(git(dir, 'log', '--format=%s', 'HEAD..fxtive/t-1').stdout, 'Korjaukset\nOtsikko\n')
  assert.equal(git(dir, 'rev-parse', 'fxtive/t-1~1').stdout.trim(), first)
  assert.equal(git(dir, 'diff', '--name-only', first, 'fxtive/t-1').stdout, 'uusi/c.mjs\n')
  // The same state again adds nothing.
  assert.deepEqual([review(dir, 'fxtive/t-1', fixed, 'Otsikko', {}, 'Korjaukset').id, git(dir, 'rev-list', '--count', 'HEAD..fxtive/t-1').stdout], [second.id, '2\n'])
  // After the main line moved the branch takes it in as a merge and is never rebuilt, so it can be pushed again without force.
  git(dir, 'commit', '-q', '-m', 'oma', '--', 'oma.txt')
  review(dir, 'fxtive/t-1', fixed, 'Otsikko', {}, 'Korjaukset')
  assert.equal(git(dir, 'merge-base', '--is-ancestor', 'HEAD', 'fxtive/t-1').status, 0)
  assert.equal(git(dir, 'merge-base', '--is-ancestor', second.id, 'fxtive/t-1').status, 0)
  assert.equal(git(dir, 'diff', '--name-status', 'HEAD', 'fxtive/t-1').stdout, 'M\ta.mjs\nD\tb.mjs\nA\tuusi/c.mjs\n')
  assert.equal(git(dir, 'show', 'fxtive/t-1:oma.txt').stdout, 'kesken\n')
  // Only Fxtive's own branches are written or removed, never a path outside the repository, and nothing identical is a branch.
  assert.match(review(dir, 'main', files, 'x').note, /vain fxtive\/-alkuisen/)
  assert.match(review(dir, 'fxtive/t-2', [{ name: '../ulos.mjs', text: 'x' }], 'x').note, /Virheellinen tiedostonimi/)
  assert.match(review(dir, 'fxtive/t-2', [{ name: 'a.mjs', text: 'export const a = 1\n' }], 'x').note, /ei ole muutoksia/)
  assert.equal(git(dir, 'branch', '--list', 'fxtive/t-2').stdout, '')
  const main = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()
  git(dir, 'branch', 'oma')
  drop(dir, 'oma')
  drop(dir, 'fxtive/t-1')
  assert.deepEqual(git(dir, 'branch', '--format=%(refname:short)').stdout.trim().split('\n').sort(), [main, 'oma'].sort())
})
