import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { commit, start, review, drop, outgoing, push, pull, request, retract, has, compare } from '../vcs.mjs'
import { project, readable } from '../project.mjs'
import { store } from '../store.mjs'
import { trustStore, projectPrefs } from '../ledger.mjs'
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
  // The branch is named so that a person can tell what it is: the requirement, the conversation's name and a short mark of the conversation.
  const name = 'fxtive/R-1-raja-200-' + chat.id.slice(0, 8)
  const shown = await run('branch', { id: chat.id })
  assert.deepEqual([shown.review.branch, shown.review.files, shown.review.onto], [name, ['src/limits.mjs', 'src/mark.png', 'tests/limit.test.mjs'], git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()])
  assert.ok(blob(name).equals(mark))
  assert.equal(fs.existsSync(path.join(dir, 'src/mark.png')), false)
  assert.equal(git(dir, 'log', '-1', '--format=%B', name).stdout.trim(), 'Raja 200\n\nEhdotus katselmoitavaksi, ei vielä testattu eikä tallennettu.\nVaatimukset: R-1')
  assert.equal(git(dir, 'show', name + ':src/limits.mjs').stdout, 'export const limit = 200\n')
  assert.equal(fs.readFileSync(path.join(dir, 'src/limits.mjs'), 'utf8'), 'export const limit = 100\n')
  assert.equal(git(dir, 'rev-list', '--count', 'HEAD').stdout, '1\n')
  // The name is fixed when the branch is made: renaming the conversation does not move it.
  chat = await run('get', { id: chat.id })
  chat = await run('rename', { id: chat.id, rev: chat.rev, title: 'Ihan muu nimi' })
  assert.deepEqual([(await run('branch', { id: chat.id })).review.branch, git(dir, 'branch', '--list', 'fxtive/*').stdout.trim()], [name, name])
  chat = await run('rename', { id: chat.id, rev: (await run('get', { id: chat.id })).rev, title: 'Raja 200' })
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
  // After the main line moved the branch is rebuilt on top of it: every round stays a commit of its own, in order, and no merge commit is made.
  git(dir, 'commit', '-q', '-m', 'oma', '--', 'oma.txt')
  const moved = review(dir, 'fxtive/t-1', fixed, 'Otsikko', {}, 'Korjaukset')
  assert.deepEqual([moved.rebased, moved.squashed], [true, undefined])
  assert.equal(git(dir, 'log', '--format=%s', 'HEAD..fxtive/t-1').stdout, 'Korjaukset\nOtsikko\n')
  assert.equal(git(dir, 'rev-list', '--merges', '--count', 'HEAD..fxtive/t-1').stdout, '0\n')
  assert.equal(git(dir, 'rev-parse', 'fxtive/t-1~2').stdout, git(dir, 'rev-parse', 'HEAD').stdout)
  assert.equal(git(dir, 'merge-base', '--is-ancestor', second.id, 'fxtive/t-1').status, 1)
  assert.equal(git(dir, 'diff', '--name-only', 'fxtive/t-1~1', 'fxtive/t-1').stdout, 'uusi/c.mjs\n')
  assert.equal(git(dir, 'diff', '--name-status', 'HEAD', 'fxtive/t-1').stdout, 'M\ta.mjs\nD\tb.mjs\nA\tuusi/c.mjs\n')
  assert.equal(git(dir, 'show', 'fxtive/t-1:oma.txt').stdout, 'kesken\n')
  // Shown again on the same main line it stays as it is.
  assert.deepEqual([review(dir, 'fxtive/t-1', fixed, 'Otsikko', {}, 'Korjaukset').same, git(dir, 'rev-parse', '--short=7', 'fxtive/t-1').stdout.trim()], [true, moved.id])
  // A correction after that is again one more commit on top.
  const third = review(dir, 'fxtive/t-1', [fixed[0], { name: 'uusi/c.mjs', text: 'export const c = 3\n' }, fixed[2]], 'Otsikko', {}, 'Kolmas kierros')
  assert.deepEqual([third.rebased, git(dir, 'log', '--format=%s', 'HEAD..fxtive/t-1').stdout], [undefined, 'Kolmas kierros\nKorjaukset\nOtsikko\n'])
  // A round that no longer fits the main line as it was made cannot be replayed: the proposal becomes one commit on the new main line, with exactly the proposed content.
  put('a.mjs', 'export const a = 5\n')
  git(dir, 'commit', '-q', '-m', 'päähaara muutti samaa riviä', '--', 'a.mjs')
  const flat = review(dir, 'fxtive/t-1', fixed, 'Otsikko', {}, 'Korjaukset')
  assert.deepEqual([flat.rebased, flat.squashed, git(dir, 'log', '--format=%s', 'HEAD..fxtive/t-1').stdout, git(dir, 'rev-list', '--merges', '--count', 'HEAD..fxtive/t-1').stdout], [true, true, 'Otsikko\n', '0\n'])
  assert.deepEqual([git(dir, 'show', 'fxtive/t-1:a.mjs').stdout, git(dir, 'show', 'fxtive/t-1:uusi/c.mjs').stdout], ['export const a = 2\n', 'export const c = 2\n'])
  // Still nothing of the person's own is touched: no checkout, no index, no current branch.
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout, before[1].split('\n')[1] + '\n')
  // Only Fxtive's own branches are written or removed, never a path outside the repository, and nothing identical is a branch.
  assert.match(review(dir, 'main', files, 'x').note, /vain fxtive\/-alkuisen/)
  assert.match(review(dir, 'fxtive/t-2', [{ name: '../ulos.mjs', text: 'x' }], 'x').note, /Virheellinen tiedostonimi/)
  assert.match(review(dir, 'fxtive/t-2', [{ name: 'a.mjs', text: 'export const a = 5\n' }], 'x').note, /ei ole muutoksia/)
  assert.equal(git(dir, 'branch', '--list', 'fxtive/t-2').stdout, '')
  const main = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()
  git(dir, 'branch', 'oma')
  drop(dir, 'oma')
  drop(dir, 'fxtive/t-1')
  assert.deepEqual(git(dir, 'branch', '--format=%(refname:short)').stdout.trim().split('\n').sort(), [main, 'oma'].sort())
})

test("a push sends exactly the shown commits of one branch to the configured remote and tells what leaves before anything does: never forced, except a rebuilt branch of Fxtive's own, and that only over the state that was seen", (t) => {
  const home = tmp(t)
  const dir = path.join(home, 'projekti'),
    far = path.join(home, 'etä.git')
  fs.mkdirSync(dir)
  assert.equal(outgoing(dir), undefined)
  repo(dir)
  fs.writeFileSync(path.join(dir, 'a.txt'), '1\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'alku')
  const main = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()
  // Nothing is guessed: without a remote of the person's own there is nowhere to push.
  assert.match(outgoing(dir).note, /ei ole määritetty etärepoa/)
  spawnSync('git', ['init', '-q', '--bare', far])
  git(dir, 'remote', 'add', 'origin', 'https://kayttaja:salainen@example.invalid/x.git')
  git(dir, 'remote', 'set-url', '--push', 'origin', far)
  git(dir, 'remote', 'add', 'toinen', far)
  assert.match(outgoing(dir, 'puuttuu').note, /Haaraa ei ole/)
  const first = outgoing(dir)
  assert.deepEqual([first.remote, first.url, first.branch, first.fresh, first.commits.map((c) => c.subject)], ['origin', far, main, true, ['alku']])
  assert.match(first.tip, /^[0-9a-f]{40}$/)
  // A password written into the address is never shown.
  git(dir, 'remote', 'set-url', '--push', 'origin', 'https://kayttaja:salainen@example.invalid/x.git')
  assert.equal(outgoing(dir).url, 'https://example.invalid/x.git')
  git(dir, 'remote', 'set-url', '--push', 'origin', far)
  const there = (ref) => spawnSync('git', ['-C', far, 'rev-parse', '-q', '--verify', ref], { encoding: 'utf8' }).stdout.trim()
  // Only a full commit id to a plainly named branch of a plainly named remote: nothing that git could read as something else.
  for (const bad of [['-origin', main, first.tip], ['origin', main, 'HEAD'], ['origin', main, main], ['origin', main, ''], ['origin', '', first.tip], ['origin', '-f', first.tip], ['puuttuu', main, first.tip]])
    assert.ok(push(dir, ...bad).note, JSON.stringify(bad))
  assert.equal(there('refs/heads/' + main), '')
  assert.equal(push(dir, 'origin', main, first.tip).ok, true)
  assert.equal(there('refs/heads/' + main), first.tip)
  assert.deepEqual(outgoing(dir).commits, [])
  // Exactly the commit that was shown leaves: one made after the look stays behind.
  fs.writeFileSync(path.join(dir, 'a.txt'), '2\n')
  git(dir, 'commit', '-q', '-am', 'toinen')
  const second = outgoing(dir)
  fs.writeFileSync(path.join(dir, 'a.txt'), '3\n')
  git(dir, 'commit', '-q', '-am', 'kolmas')
  assert.equal(push(dir, 'origin', main, second.tip).ok, true)
  assert.equal(there('refs/heads/' + main), second.tip)
  assert.deepEqual(outgoing(dir).commits.map((c) => c.subject), ['kolmas'])
  // History the remote has is never overwritten, and a branch there is never removed.
  git(dir, 'reset', '-q', '--hard', first.tip)
  fs.writeFileSync(path.join(dir, 'a.txt'), 'toisin\n')
  git(dir, 'commit', '-q', '-am', 'haarautui')
  const split = outgoing(dir)
  assert.match(push(dir, 'origin', main, split.tip).note, /rejected|hylä|non-fast-forward|fetch first/)
  assert.equal(there('refs/heads/' + main), second.tip)
  assert.equal(split.rewrite, undefined)
  // A review branch of Fxtive's own that was rebuilt on a moved main line replaces what the remote has, and says so before it leaves.
  git(dir, 'branch', '-q', 'fxtive/t-9', second.tip)
  const shown = outgoing(dir, 'fxtive/t-9')
  assert.deepEqual([shown.fresh, shown.rewrite, push(dir, 'origin', 'fxtive/t-9', shown.tip).ok], [true, undefined, true])
  git(dir, 'branch', '-q', '-f', 'fxtive/t-9', split.tip)
  const rebuilt = outgoing(dir, 'fxtive/t-9')
  assert.deepEqual([rebuilt.rewrite, rebuilt.commits.map((c) => c.subject)], [true, ['haarautui']])
  assert.equal(push(dir, 'origin', 'fxtive/t-9', rebuilt.tip).ok, true)
  assert.equal(there('refs/heads/fxtive/t-9'), split.tip)
  // Only over the state that was seen here: a branch somebody else moved at the remote is left as it is.
  spawnSync('git', ['-C', far, 'update-ref', 'refs/heads/fxtive/t-9', first.tip])
  git(dir, 'branch', '-q', '-f', 'fxtive/t-9', second.tip)
  assert.match(push(dir, 'origin', 'fxtive/t-9', second.tip).note, /rejected|stale|hylä/)
  assert.equal(there('refs/heads/fxtive/t-9'), first.tip)
})
test('the way of working is chosen per project outside the project: review by default with the branch made at once, direct on request, and a push only with permission and a confirmed look', async (t) => {
  const home = tmp(t)
  const dir = path.join(home, 'projekti'),
    far = path.join(home, 'etä.git')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 42')
  // The project has one test, so a proposal can be shown to work before it leaves the machine.
  fs.mkdirSync(path.join(dir, 'tests'))
  fs.writeFileSync(path.join(dir, 'tests/on.test.mjs'), "import { test } from 'node:test'\ntest('on', () => {})\n")
  fs.writeFileSync(path.join(dir, 'fxtive.tests.json'), JSON.stringify({ schema: 1, node: ['tests/on.test.mjs'], minTests: 1 }))
  repo(dir)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'alku')
  spawnSync('git', ['init', '-q', '--bare', far])
  git(dir, 'remote', 'add', 'origin', far)
  const main = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()
  const p = project(dir)
  const db = store(':memory:')
  const prefs = projectPrefs(path.join(home, 'asetukset'))
  const made = [],
    asked = []
  const options = {
    projects: [p],
    db,
    edit: true,
    allowNode: true,
    prefs,
    operator: 't',
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, at) => {
      fs.writeFileSync(path.join(at, 'example.js'), 'const number = ' + (made.push(at) + 6))
      return { ok: true, stopped: '', summary: 'Valmis.' }
    },
    create: (name) => {
      const at = path.join(home, name)
      fs.mkdirSync(at)
      fs.writeFileSync(path.join(at, 'README.md'), '# ' + name + '\n')
      return { dir: at, files: ['README.md'], repo: { id: 'abc1234' } }
    },
    root: home,
  }
  const engine = createEngine({ ...options, vcs: { commit, review, drop, has, outgoing, push, retract, request: (root, ask) => (asked.push(ask), { url: 'https://github.com/oma/repo/pull/8' }) } })
  const bare = createEngine({ ...options, projects: [p], vcs: { commit, review, drop } })
  t.after(async () => {
    await engine.close()
    await bare.close()
    db.close()
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  const ops = (await run('init')).operations
  assert.deepEqual([ops.includes('policy'), ops.includes('push'), (await bare.execute({ v: 1, op: 'init' })).operations.includes('push')], [true, true, false])
  // Until the person says otherwise: reviewed work, and nothing leaves the machine.
  assert.deepEqual(await run('policy'), { mode: 'review', push: false })
  assert.deepEqual(prefs.load(p), {})
  for (const bad of [{ mode: 'nopea' }, { push: 'kyllä' }, { mode: 7 }, { push: 1 }]) await assert.rejects(run('policy', bad), /Työtapa on|Push-lupa on/, JSON.stringify(bad))
  await assert.rejects(run('push'), /ei ole annettu push-lupaa/)
  await assert.rejects(run('push', { confirm: 'x' }), /ei ole annettu push-lupaa/)
  // Reviewed: the worker's proposal is on its branch as soon as it arrives, and the folder is as it was.
  let chat = await run('new')
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', dir: path.join(home, 'w1') })
  const branch = 'fxtive/vaihda-luku-' + chat.id.slice(0, 8)
  assert.match(chat.body.at(-1).text, new RegExp('Katselmointihaara ' + branch))
  assert.equal(git(dir, 'show', branch + ':example.js').stdout, 'const number = 7')
  assert.deepEqual([fs.readFileSync(path.join(dir, 'example.js'), 'utf8'), git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()], ['const number = 42', main])
  // With permission the branch of the conversation is shown first and pushed only as shown.
  assert.deepEqual(await run('policy', { push: true }), { mode: 'review', push: true })
  assert.deepEqual(prefs.load(p).work, { mode: 'review', push: true })
  // A conversation's branch leaves only after its tests were run here and passed.
  await assert.rejects(run('push', { id: chat.id }), /vasta, kun ehdotuksen testit on ajettu ja ne menevät läpi/)
  chat = await run('verify', { id: chat.id, rev: chat.rev, index: chat.body.findIndex((m) => m.batch) })
  assert.equal(chat.body.find((m) => m.batch).report.ok, true)
  const seen = await run('push', { id: chat.id })
  assert.deepEqual([seen.remote, seen.url, seen.branch, seen.commits.map((c) => c.subject).length, seen.pushed], ['origin', far, branch, 2, undefined])
  const there = (ref) => spawnSync('git', ['-C', far, 'rev-parse', '-q', '--verify', ref], { encoding: 'utf8' }).stdout.trim()
  assert.equal(there('refs/heads/' + branch), '')
  await assert.rejects(run('push', { id: chat.id, confirm: 'väärä' }), /Lähtevä sisältö muuttui/)
  const sent = await run('push', { id: chat.id, confirm: seen.token })
  assert.deepEqual([sent.pushed, there('refs/heads/' + branch)], [2, seen.tip])
  // The pull request is opened with the confirmed push of a conversation's branch, and never for a plain push.
  assert.deepEqual([seen.pr, sent.pr, asked.length, asked[0].branch, asked[0].title], [true, { url: 'https://github.com/oma/repo/pull/8' }, 1, branch, 'Vaihda luku'])
  // What was pushed is beyond Fxtive's reach, and both ways of dropping the work say so before anything goes: the local branch goes, the remote one and its pull request stay.
  for (const op of ['discard', 'erase']) {
    const fate = await run(op, { id: chat.id, rev: (await run('get', { id: chat.id })).rev })
    assert.ok(fate.removes.includes('Paikallinen katselmointihaara ' + branch), op)
    assert.deepEqual(fate.keeps.filter((x) => /etärepossa/.test(x)), ['Haara ' + branch + ' etärepossa origin ja sen mahdollinen pull request: Fxtive ei poista niitä. Sulje pull request ja poista haara itse, esimerkiksi GitHubissa.'], op)
  }
  // The same look does not confirm a later state, and with nothing new nothing is pushed.
  await assert.rejects(run('push', { id: chat.id, confirm: seen.token }), /Lähtevä sisältö muuttui|Ei puskettavaa/)
  assert.equal((await run('push', { id: chat.id })).commits.length, 0)
  // With the permission standing, the next proposal's branch leaves by itself with its pull request. Nothing else does.
  let auto = await run('new')
  auto = await run('delegate', { id: auto.id, rev: auto.rev, model: 'vm-fable', text: 'Vaihda luku', dir: path.join(home, 'w3') })
  assert.match(auto.body.at(-1).text, /Katselmointihaara fxtive\/vaihda-luku-[\s\S]*\nPushattu origin \(.*\) · PR avattu: https:\/\/github\.com\/oma\/repo\/pull\/8$/)
  const autoBranch = 'fxtive/vaihda-luku-' + auto.id.slice(0, 8)
  assert.deepEqual([there('refs/heads/' + autoBranch), asked.length, asked[1].branch], [git(dir, 'rev-parse', autoBranch).stdout.trim(), 2, autoBranch])
  // A pushed change the person does not want can be taken back whole: the look offers, in words, to remove the
  // branch at the remote with its pull request and to put the conversation away. Without the ticks neither happens.
  const fateAuto = await run('discard', { id: auto.id })
  assert.deepEqual(fateAuto.options, [{ key: 'remote', on: true, label: 'Sulje myös pull request ja poista haara ' + autoBranch + ' etärepossa origin' }, { key: 'archive', on: true, label: 'Siirrä keskustelu arkistoon' }])
  assert.notEqual(there('refs/heads/' + autoBranch), '')
  await assert.rejects(run('discard', { id: auto.id, confirm: fateAuto.token, remote: 'kyllä' }), /Tuntematon valinta/)
  const goneAuto = await run('discard', { id: auto.id, confirm: fateAuto.token, remote: true, archive: true })
  assert.deepEqual([there('refs/heads/' + autoBranch), has(dir, autoBranch), goneAuto.archived], ['', false, 1])
  assert.match(goneAuto.body.at(-1).text, /^Hylkäsit muutoksen: 1 tiedosto\..* Haara fxtive\/vaihda-luku-\S+ poistettiin etärepossa origin\. Keskustelu siirrettiin arkistoon\.$/)
  // A conversation whose branch was made under the old kind of name keeps that branch, so an open pull request is not left behind.
  let old = await run('new')
  git(dir, 'branch', '-q', 'fxtive/tehtava-' + old.id, 'HEAD')
  old = await run('delegate', { id: old.id, rev: old.rev, model: 'vm-fable', text: 'Ääkköset: Öljy & Åke!', dir: path.join(home, 'w4') })
  assert.match(old.body.at(-1).text, new RegExp('haara(an)? fxtive/tehtava-' + old.id))
  assert.equal(git(dir, 'branch', '--list', 'fxtive/aakkoset*').stdout, '')
  // Without a conversation it is the checked-out branch.
  const whole = await run('push')
  // A branch the remote does not have yet is told as new, also when its commits are already there under another branch.
  assert.deepEqual([whole.branch, whole.fresh, (await run('push', { id: chat.id })).fresh], [main, true, false])
  assert.deepEqual([whole.pr, asked.length], [false, 3])
  // Direct: no branch is made for the next proposal. Taking the permission away stops a push at once.
  assert.deepEqual(await run('policy', { mode: 'direct', push: false }), { mode: 'direct', push: false })
  await assert.rejects(run('push', { confirm: whole.token }), /ei ole annettu push-lupaa/)
  assert.equal(there('refs/heads/' + main), '')
  let other = await run('new')
  other = await run('delegate', { id: other.id, rev: other.rev, model: 'vm-fable', text: 'Vaihda luku', dir: path.join(home, 'w2') })
  assert.ok(other.body.some((m) => m.batch))
  assert.equal(other.body.some((m) => /Katselmointihaara/.test(m.text)), false)
  assert.equal(git(dir, 'branch', '--list', 'fxtive/*' + other.id.slice(0, 8)).stdout, '')
  // The choice is made when the project is created, and it is the new project's own.
  const fresh = await run('create', { name: 'kokeilu', mode: 'direct', push: true })
  assert.deepEqual(await engine.execute({ v: 1, op: 'policy', project: fresh.project.id }), { mode: 'direct', push: true })
  await assert.rejects(run('create', { name: 'huono', mode: 'nopea' }), /Työtapa on/)
  assert.equal(fs.existsSync(path.join(home, 'huono')), false)
  const plain = await run('create', { name: 'tavallinen' })
  assert.deepEqual(await engine.execute({ v: 1, op: 'policy', project: plain.project.id }), { mode: 'review', push: false })
  // Nothing of this is in the project, so no change set can alter it.
  assert.deepEqual(fs.readdirSync(dir).sort(), ['.git', 'example.js', 'fxtive.tests.json', 'tests'])
})

test('one change has one approval: its branch leaves only with passing tests, saving it here takes the pushed branch back, and a change merged at the remote is noticed once the main line is fetched', async (t) => {
  const home = tmp(t)
  const dir = path.join(home, 'projekti'),
    far = path.join(home, 'etarepo.git')
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 42')
  // The one test of the project refuses one value, so a worker can be made to fail it.
  fs.writeFileSync(path.join(dir, 'tests/on.test.mjs'), "import { test } from 'node:test'\nimport fs from 'node:fs'\ntest('ei kolmetoista', () => { if (/= 13$/.test(fs.readFileSync(new URL('../example.js', import.meta.url), 'utf8'))) throw new Error('kolmetoista') })\n")
  fs.writeFileSync(path.join(dir, 'fxtive.tests.json'), JSON.stringify({ schema: 1, node: ['tests/on.test.mjs'], minTests: 1 }))
  repo(dir)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'alku')
  spawnSync('git', ['init', '-q', '--bare', far])
  git(dir, 'remote', 'add', 'origin', far)
  const main = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()
  git(dir, 'push', '-q', '-u', 'origin', main)
  const p = project(dir)
  const db = store(':memory:')
  const prefs = projectPrefs(path.join(home, 'asetukset'))
  let value = 7
  const asked = []
  const engine = createEngine({
    projects: [p],
    db,
    edit: true,
    allowNode: true,
    prefs,
    operator: 't',
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, at) => {
      fs.writeFileSync(path.join(at, 'example.js'), 'const number = ' + value)
      return { ok: true, stopped: '', summary: 'Luku on nyt ' + value + '.' }
    },
    vcs: { commit, review, drop, has, outgoing, push, retract, pull, request: (root, ask) => (asked.push(ask), { url: 'https://github.com/oma/repo/pull/8' }) },
  })
  t.after(async () => {
    await engine.close()
    db.close()
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  const there = (ref) => spawnSync('git', ['-C', far, 'rev-parse', '-q', '--verify', ref], { encoding: 'utf8' }).stdout.trim()
  const start = async (text, n) => {
    value = n
    const c = await run('new')
    return run('delegate', { id: c.id, rev: c.rev, model: 'vm-fable', text, talk: true })
  }
  await run('policy', { push: true })
  // Failing tests: the branch stays on this machine and no pull request is asked for. The reason is said in the conversation.
  const bad = await start('Huono luku', 13)
  const badBranch = 'fxtive/huono-luku-' + bad.id.slice(0, 8)
  assert.match(bad.body.at(-1).text, /Katselmointihaara fxtive\/huono-luku-[\s\S]*\nHaaraa ei pushattu: Testit eivät menneet läpi: [^\n]+\. Pull request avataan, kun testit menevät läpi$/)
  assert.deepEqual([there('refs/heads/' + badBranch), asked.length, bad.body.find((m) => m.batch).report.ok], ['', 0, false])
  await run('discard', { id: bad.id, confirm: (await run('discard', { id: bad.id })).token })
  // Passing tests: pushed with its pull request, whose name is what was asked and whose text is the worker's own description.
  const good = await start('Hyvä luku', 8)
  const goodBranch = 'fxtive/hyva-luku-' + good.id.slice(0, 8)
  assert.match(good.body.at(-1).text, /Pushattu origin .* · PR avattu: https:\/\/github\.com\/oma\/repo\/pull\/8$/)
  assert.deepEqual([there('refs/heads/' + goodBranch) !== '', asked.length, asked[0].title, asked[0].body.split('\n')[0]], [true, 1, 'Hyvä luku', 'Luku on nyt 8.'])
  // Saved here: the change is in the main line, so its branch at the remote is taken back and nothing waits there to be approved twice.
  const saved = await run('land', { id: good.id, confirm: (await run('land', { id: good.id })).token })
  assert.deepEqual([saved.stopped, saved.applied.length, saved.retracted, there('refs/heads/' + goodBranch), fs.readFileSync(path.join(dir, 'example.js'), 'utf8')], [undefined, 1, { branch: goodBranch, remote: 'origin', closed: false, removed: true }, '', 'const number = 8'])
  git(dir, 'push', '-q', 'origin', main)
  // Merged at the remote instead: here nothing is known of it until the main line is fetched, and then the conversation has nothing left to review.
  const later = await start('Myöhempi luku', 9)
  const laterBranch = 'fxtive/myohempi-luku-' + later.id.slice(0, 8)
  spawnSync('git', ['-C', far, 'update-ref', 'refs/heads/' + main, there('refs/heads/' + laterBranch)])
  const look = await run('sync')
  assert.deepEqual([look.prs, look.lines.at(-1), fs.readFileSync(path.join(dir, 'example.js'), 'utf8'), (await run('home')).waiting.length], [[], 'Hae päähaara: nykyinen haara tuodaan etärepon tasalle vain eteenpäin (git pull --ff-only). Jos se ei onnistu, mitään ei muuteta.', 'const number = 8', 1])
  await assert.rejects(run('sync', { confirm: 'muu' }), /Katso tilanne uudelleen/)
  const synced = await run('sync', { confirm: look.token })
  assert.deepEqual([synced.settled, synced.lines.at(-1), fs.readFileSync(path.join(dir, 'example.js'), 'utf8')], [['Myöhempi luku'], 'Merkitty tallennetuksi, koska muutos on nyt projektissa: Myöhempi luku', 'const number = 9'])
  const after = await run('get', { id: later.id })
  assert.deepEqual([after.body.some((m) => m.batch && !m.batch.applied && !m.superseded), after.body.filter((m) => m.merged && m.role === 'note').length, has(dir, laterBranch), (await run('home')).waiting.length], [false, 1, false, 0])
  // A main line that went its own way is not forced: the refusal is told and nothing changes.
  fs.writeFileSync(path.join(dir, 'oma.txt'), 'oma\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'oma')
  const own = git(dir, 'rev-parse', 'HEAD').stdout.trim()
  spawnSync('git', ['-C', far, 'update-ref', 'refs/heads/' + main, there('refs/heads/' + main + '~1')])
  const side = spawnSync('git', ['-C', far, 'commit-tree', '-m', 'muu', '-p', there('refs/heads/' + main), there('refs/heads/' + main + '^{tree}')], { encoding: 'utf8' }).stdout.trim()
  spawnSync('git', ['-C', far, 'update-ref', 'refs/heads/' + main, side])
  await assert.rejects(run('sync', { confirm: (await run('sync')).token }), /Päähaaraa ei voitu hakea/)
  assert.equal(git(dir, 'rev-parse', 'HEAD').stdout.trim(), own)
})

test('a pull request is opened for a pushed review branch by one fixed command, once, and only at GitHub', (t) => {
  const home = tmp(t)
  const dir = path.join(home, 'projekti'),
    bin = path.join(home, 'bin'),
    log = path.join(home, 'gh.log')
  fs.mkdirSync(dir)
  fs.mkdirSync(bin)
  // A stand-in for the GitHub tool: it writes down what it was asked and answers like the real one.
  fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "' + log + '"\nif [ "$2" = view ]; then [ -f "' + home + '/on" ] && echo https://github.com/oma/repo/pull/7 && exit 0; exit 1; fi\n[ -f "' + home + '/rikki" ] && echo "pull request create failed" >&2 && exit 1\necho "Creating pull request"\necho https://github.com/oma/repo/pull/8\n', { mode: 0o755 })
  const env = { PATH: bin + ':' + process.env.PATH }
  const ask = { branch: 'fxtive/tehtava-1', title: 'Otsikko\ntoinen rivi', body: 'Vaatimukset: R-1' }
  assert.equal(request(dir, ask, env), undefined)
  repo(dir)
  fs.writeFileSync(path.join(dir, 'a.txt'), '1\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'alku')
  const main = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()
  // Somewhere else than GitHub nothing is asked of the tool.
  git(dir, 'remote', 'add', 'origin', path.join(home, 'muu.git'))
  assert.equal(request(dir, ask, env), undefined)
  assert.equal(fs.existsSync(log), false)
  git(dir, 'remote', 'set-url', 'origin', 'git@github.com:oma/repo.git')
  for (const bad of [{ ...ask, branch: 'main' }, { ...ask, branch: '--web' }, { ...ask, title: '' }]) assert.match(request(dir, bad, env).note, /Virheellinen/, JSON.stringify(bad))
  assert.equal(fs.existsSync(log), false)
  const made = request(dir, ask, env)
  assert.deepEqual(made, { url: 'https://github.com/oma/repo/pull/8' })
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n'), ['pr view fxtive/tehtava-1 --json url --jq .url', 'pr create --head fxtive/tehtava-1 --base ' + main + ' --title Otsikko --body Vaatimukset: R-1'])
  // One that is open already is pointed to, and gets the present name and description: no second one is made.
  fs.writeFileSync(path.join(home, 'on'), '')
  assert.deepEqual(request(dir, { ...ask, title: 'Uusi otsikko', body: 'Mitä tehtiin' }, env), { url: 'https://github.com/oma/repo/pull/7', existing: true })
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n').slice(2), ['pr view fxtive/tehtava-1 --json url --jq .url', 'pr edit fxtive/tehtava-1 --title Uusi otsikko --body Mitä tehtiin'])
  // Taking a branch back closes its pull request by one fixed command, and only for a branch Fxtive made.
  const before = fs.readFileSync(log, 'utf8').trim().split('\n').length
  assert.deepEqual([retract(dir, 'origin', 'main', env).removed, fs.readFileSync(log, 'utf8').trim().split('\n').length], [false, before])
  const back = retract(dir, 'origin', 'fxtive/tehtava-1', env)
  assert.deepEqual([back.closed, back.removed, typeof back.note, fs.readFileSync(log, 'utf8').trim().split('\n').at(-1)], [true, false, 'string', 'pr close fxtive/tehtava-1'])
  // A refusal is told and nothing else is tried. Without the tool the person is told what is missing.
  fs.rmSync(path.join(home, 'on'))
  fs.writeFileSync(path.join(home, 'rikki'), '')
  assert.match(request(dir, ask, env).note, /pull request create failed/)
  assert.match(request(dir, ask, { PATH: path.dirname(spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim()) + ':' + home }).note, /gh/)
})

test('the project is compared with a branch by reading Git only: which files differ and how one of them differs, never a file Fxtive does not read, and nothing is changed', async (t) => {
  const home = tmp(t)
  const dir = path.join(home, 'projekti')
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  assert.equal(compare(dir), undefined)
  repo(dir)
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text)
  put('src/a.mjs', 'export const a = 1\nexport const b = 2\n')
  put('README.md', '# Projekti\n')
  put('secrets.json', '{"avain":"x"}\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'alku')
  const main = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()
  git(dir, 'checkout', '-q', '-b', 'tyo')
  put('src/a.mjs', 'export const a = 1\nexport const b = 3\nexport const c = 4\n')
  put('src/uusi.mjs', 'export const uusi = 1\n')
  put('secrets.json', '{"avain":"y"}\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'tyo')
  put('README.md', '# Projekti\n\nKesken.\n')
  const before = [git(dir, 'status', '--porcelain').stdout, git(dir, 'rev-parse', 'HEAD').stdout]
  // Against a branch: what is committed here and what is still only in the folder, file by file. A private name is not among them.
  const whole = compare(dir, { base: main, readable })
  assert.deepEqual([whole.base, whole.target, whole.branches.sort(), whole.files], [main, null, [main, 'tyo'].sort(), [{ name: 'README.md', added: 2, removed: 0 }, { name: 'src/a.mjs', added: 2, removed: 1 }, { name: 'src/uusi.mjs', added: 1, removed: 0 }]])
  // Without a base it is the branch the repository started on, when that can be told.
  assert.equal(compare(dir, { readable }).base, main)
  // One file: its changed lines, marked, and nothing of another file.
  const one = compare(dir, { base: main, file: 'src/a.mjs', readable })
  assert.deepEqual(one.lines.filter((l) => /^[+-]/.test(l.text) ).map((l) => [l.kind, l.text]), [['minus', '-export const b = 2'], ['plus', '+export const b = 3'], ['plus', '+export const c = 4']])
  assert.equal(one.lines.some((l) => /uusi|README/.test(l.text)), false)
  // Two branches against each other leave the folder out.
  assert.deepEqual(compare(dir, { base: main, target: 'tyo', readable }).files.map((f) => f.name), ['src/a.mjs', 'src/uusi.mjs'])
  // Only a plainly named branch or commit that exists, and only a file Fxtive reads.
  for (const bad of [{ base: '--output=/tmp/x' }, { base: 'puuttuu' }, { base: main + '~0' }, { base: main, target: 'tyo@{0}' }, { base: main, target: '-p' }, { base: main, file: 'secrets.json' }, { base: main, file: '../ulos.mjs' }, { base: main, file: '--help.mjs' }]) assert.ok(compare(dir, { ...bad, readable }).note, JSON.stringify(bad))
  assert.deepEqual([git(dir, 'status', '--porcelain').stdout, git(dir, 'rev-parse', 'HEAD').stdout], before)
})
