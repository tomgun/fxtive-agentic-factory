import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { project } from '../project.mjs'
import { store } from '../store.mjs'
import { mediaStore, feedbackBox, projectPrefs } from '../ledger.mjs'
import { createEngine } from '../commands.mjs'
import { fileURLToPath } from 'node:url'

function setup(t, options = {}) {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-commands-'))
  const dir = path.join(home, 'project')
  fs.mkdirSync(dir)
  const file = path.join(dir, 'example.js')
  fs.writeFileSync(file, 'const number = 42')
  const p = project(dir)
  const db = options.history ? store(':memory:') : undefined
  const engine = createEngine({ projects: [p], db, ...options })
  t.after(async () => {
    await engine.close()
    db?.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  return { run, file, home, p, engine, db }
}
test('commands default to local project reads without storage', async (t) => {
  const { run, engine } = setup(t)
  assert.deepEqual((await run('init')).operations, [
    'init',
    'list',
    'read',
    'tree',
    'flow',
    'profile',
    'context',
    'verify',
    'status',
    'home',
    'req',
    'impact',
    'brief',
    'export',
    'adopt',
    'propose',
  ])
  assert.deepEqual((await run('list')).files, ['example.js'])
  // The start view is a read like the others: without storage it has no tasks and still names a next step.
  assert.deepEqual((({ name, waiting, next }) => [name, waiting, next.action])(await run('home')), ['project', [], { do: 'write' }])
  assert.equal((await run('context', { text: 'example.js' })).picks[0].name, 'example.js')
  for (const op of ['auth', 'apply', 'new', 'shell', 'send', 'draft', 'link', 'approve', 'baseline', 'manual', 'probe', 'covers', 'scope', 'done'])
    await assert.rejects(run(op, { edit: true, history: true }), /estetty/)
  await assert.rejects(run('init', { v: 2 }), /versio/)
  await assert.rejects(run('list', { project: 'elsewhere' }))
  await engine.close()
  await assert.rejects(run('init'), /suljettu/)
})
test('commands reject stale revision, replaced preview and changed files', async (t) => {
  const { run, file } = setup(t, { history: true })
  const { id, rev } = await run('new')
  const data = {
    id,
    rev,
    model: 'manual',
    mode: 'talk',
    files: [{ name: 'example.js' }],
    text: 'why',
    answer: 'yes',
  }
  const { digest } = await run('preview', data)
  await assert.rejects(run('send', { ...data, digest, text: 'other' }), /Esikatsele/)
  fs.appendFileSync(file, ';')
  await assert.rejects(run('send', { ...data, digest }), /Esikatsele/)
  await run('rename', { id, rev, title: 'updated' })
  await assert.rejects(run('rename', { id, rev, title: 'lost update' }), /muuttui/)
  assert.equal((await run('get', { id })).title, 'updated')
})
test('commands enforce quota before a provider invocation', async (t) => {
  let calls = 0
  const { run } = setup(t, {
    history: true,
    models: ['manual', 'fake'],
    invoke: async () => {
      calls++
      return { text: 'test' }
    },
  })
  const c = await run('new')
  const { id, rev } = await run('quota', { id: c.id, rev: c.rev, amount: 0 })
  const args = { id, rev, model: 'fake', mode: 'talk', files: [], text: 'question' }
  const { digest } = await run('preview', args)
  await assert.rejects(run('send', { ...args, digest }), /Kutsuraja/)
  assert.equal(calls, 0)
})
test('commands bind approval to proposal, opt-in and explicit untested confirmation', async (t) => {
  const { run, file } = setup(t, { history: true, edit: true })
  const { id, rev } = await run('new')
  const args = {
    id,
    rev,
    model: 'manual',
    mode: 'edit',
    text: 'change',
    files: [{ name: 'example.js' }],
  }
  const { digest } = await run('preview', args)
  const sent = await run('send', {
    ...args,
    digest,
    answer: '~~~fxtive\n{"file":"example.js","before":"42","after":"43"}\n~~~',
  })
  const tested = await run('verify', { id, index: 1, rev: sent.rev })
  const accept = { id, index: 1, rev: tested.rev, digest: tested.body[1].batch.id }
  await assert.rejects(run('apply', { ...accept, digest: 'wrong', untested: true }), /ehdotus/)
  await assert.rejects(run('apply', accept), /Vahvista/)
  const applied = await run('apply', { ...accept, untested: true })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 43')
  assert.equal(applied.body[1].batch.changes[0].old, undefined)
  await run('undo', { ...accept, rev: applied.rev })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
})
test('stdio frames are bounded, versioned and recover after errors', async (t) => {
  const { home, p, run } = setup(t)
  const cli = fileURLToPath(new URL('../stdio.mjs', import.meta.url))
  const input = [
    '{',
    '{"op":"init"}',
    ' '.repeat(650001) + '{}',
    '{"v":1,"op":"new"}',
    '{"v":1,"op":"context","request":"42","text":"example.js"}',
  ].join('\n')
  const r = spawnSync(process.execPath, [cli, p.root], {
    env: { HOME: home },
    input,
    encoding: 'utf8',
    timeout: 10000,
  })
  assert.equal(r.status, 0, r.stderr)
  const replies = r.stdout
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.deepEqual(
    replies.map((x) => x.ok),
    [false, false, false, false, true],
  )
  assert.equal(replies.at(-1).request, '42')
  assert.deepEqual(replies.at(-1).result, await run('context', { text: 'example.js' }))
  assert.ok(!fs.existsSync(path.join(home, '.fxtive')))
})
test('history access does not imply write permission or remote model access', async (t) => {
  const { run } = setup(t, { history: true })
  const { id, rev } = await run('new')
  const info = await run('init')
  assert.equal(info.edit, false)
  assert.ok(!info.operations.includes('apply'))
  await assert.rejects(run('apply', { id, rev, edit: true }), /estetty/)
  await assert.rejects(run('preview', { id, rev, model: 'fable', files: [], mode: 'talk', text: 'hi' }))
  const chat = await run('import', {
    data: {
      format: 'fxtive-chat-v1',
      title: 'safe',
      messages: [{ role: 'assistant', at: 10, text: 'x', batch: { id: 'fake' }, report: { ok: true } }],
    },
  })
  assert.equal(chat.body[0].batch, undefined)
  assert.equal(chat.body[0].report, undefined)
})
test('a change set from another working copy enters the same verify and approval path, protected files rejected', async (t) => {
  const { run, file, home, p } = setup(t, { history: true, edit: true })
  const copy = path.join(home, 'copy'),
    extra = path.join(p.root, 'lib/extra.js')
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
  }
  fresh()
  fs.writeFileSync(path.join(copy, 'example.js'), 'const number = 43')
  fs.mkdirSync(path.join(copy, 'lib'))
  fs.writeFileSync(path.join(copy, 'lib/extra.js'), 'export const extra = 1\n')
  fs.writeFileSync(path.join(copy, 'notes.bin'), 'ignored')
  const { id, rev } = await run('new')
  const taken = await run('candidate', { id, rev, dir: copy })
  const d = taken.body.at(-1).batch
  assert.match(taken.body.at(-1).text, /on 1 uutta tiedostoa, joita Fxtive ei lue/)
  assert.deepEqual(d.changes.map((f) => [f.name, f.created === true]), [['example.js', false], ['lib/extra.js', true]])
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  const accept = { id, index: 0, digest: d.id }
  await assert.rejects(run('apply', { ...accept, rev: taken.rev }), /Vahvista/)
  const tested = await run('verify', { id, index: 0, rev: taken.rev })
  const applied = await run('apply', { ...accept, rev: tested.rev, untested: true })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 43')
  assert.equal(fs.readFileSync(extra, 'utf8'), 'export const extra = 1\n')
  const undone = await run('undo', { ...accept, rev: applied.rev })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  assert.equal(fs.existsSync(extra), false)
  const refuse = (pattern) => assert.rejects(run('candidate', { id, rev: undone.rev, dir: copy }), pattern)
  fs.writeFileSync(path.join(copy, 'example.test.js'), 'export {}\n')
  await refuse(/Uusi tiedosto ei kelpaa/)
  fresh()
  await refuse(/ei sisällä muutoksia/)
  await assert.rejects(run('candidate', { id, rev: undone.rev, dir: p.root }), /eri kansio/)
  assert.equal((await run('get', { id })).body.length, 1)
  const reader = setup(t, { history: true })
  await assert.rejects(reader.run('candidate', { dir: copy }), /estetty/)
})
test('an existing test changes only for a named requirement, is approved separately and must fail on the old code', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true, allowNode: true })
  const write = (dir, name, text) => fs.writeFileSync(path.join(dir, name), text)
  const check = (name, call, want) =>
    `import {test} from 'node:test';import assert from 'node:assert/strict';import {${name}} from './${name}.mjs';test('${name}',()=>assert.equal(${call},${want}))\n`
  write(p.root, 'score.mjs', 'export const score = (n) => n * 2\n')
  write(p.root, 'other.mjs', 'export const other = 1\n')
  write(p.root, 'score.test.mjs', check('score', 'score(2)', 4))
  write(p.root, 'other.test.mjs', check('other', 'other', 1))
  const links = { 'REQ-1': ['score.test.mjs'], 'REQ-2': ['other.test.mjs'] }
  write(p.root, 'fxtive.tests.json', JSON.stringify({ schema: 1, node: ['score.test.mjs', 'other.test.mjs'], requirements: links }))
  const copy = path.join(home, 'copy')
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
    write(copy, 'score.mjs', 'export const score = (n) => n * 3\n')
  }
  const text = (name) => fs.readFileSync(path.join(p.root, name), 'utf8')
  let chat = await run('new')
  const take = (changes) => run('candidate', { id: chat.id, rev: chat.rev, dir: copy, changes })
  fresh()
  write(copy, 'score.test.mjs', check('score', 'score(2)', 6))
  await assert.rejects(take(), /toteutustiedosto/)
  await assert.rejects(take(['REQ-2']), /toteutustiedosto/)
  await assert.rejects(take(['REQ-9']), /Tuntematon vaatimus/)
  chat = await take(['REQ-1'])
  assert.deepEqual(
    chat.body.map((m) => [m.batch.accept, m.batch.changes.map((f) => f.name)]),
    [[['REQ-1'], ['score.test.mjs']], [undefined, ['score.mjs']]],
  )
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  await step('verify', 1)
  assert.equal(chat.body[1].report.ok, false)
  await assert.rejects(step('apply', 1), /Aja testit/)
  await assert.rejects(step('apply', 0), /Aja testit/)
  await step('verify', 0)
  assert.equal(chat.body[0].report.ok, true)
  assert.equal(chat.body[0].report.red, true)
  assert.deepEqual(chat.body[0].report.stages.map((s) => [s.name, s.ok]), [['Muut testit', true], ['Muutetut testit epäonnistuvat vanhalla koodilla', true]])
  await step('apply', 0)
  assert.match(text('score.test.mjs'), /score\(2\),6/)
  assert.match(text('score.mjs'), /n \* 2/)
  await step('verify', 1)
  assert.equal(chat.body[1].report.ok, true)
  await step('apply', 1)
  assert.match(text('score.mjs'), /n \* 3/)
  fresh()
  write(copy, 'score.test.mjs', check('score', 'score(2)', 'score(2)'))
  chat = await take(['REQ-1'])
  await step('verify', 2)
  assert.equal(chat.body[2].report.ok, false)
  await assert.rejects(step('apply', 2), /Aja testit/)
  assert.match(text('score.test.mjs'), /score\(2\),6/)
})
test('a named new requirement may add its own test file and widen the profile, never remove, relink or weaken existing checks', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true, allowNode: true })
  const write = (dir, name, text) => fs.writeFileSync(path.join(dir, name), text)
  const check = (name, want) =>
    `import {test} from 'node:test';import assert from 'node:assert/strict';import {${name}} from './${name}.mjs';test('${name}',()=>assert.equal(${name},${want}))\n`
  const base = { schema: 1, node: ['other.test.mjs'], minTests: 1, requirements: { 'REQ-2': ['other.test.mjs'] } }
  write(p.root, 'other.mjs', 'export const other = 1\n')
  write(p.root, 'other.test.mjs', check('other', 1))
  write(p.root, 'fxtive.tests.json', JSON.stringify(base))
  const copy = path.join(home, 'copy')
  const fresh = (profile) => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
    write(copy, 'bonus.mjs', 'export const bonus = 5\n')
    write(copy, 'bonus.test.mjs', check('bonus', 5))
    write(copy, 'fxtive.tests.json', JSON.stringify({ ...base, ...profile }))
  }
  const wider = { node: ['other.test.mjs', 'bonus.test.mjs'], requirements: { ...base.requirements, 'REQ-3': ['bonus.test.mjs'] } }
  let chat = await run('new')
  const take = (changes) => run('candidate', { id: chat.id, rev: chat.rev, dir: copy, changes })
  fresh(wider)
  await assert.rejects(take())
  await assert.rejects(take(['REQ-2']), /laajentaa/)
  for (const attack of [
    { ...wider, node: ['bonus.test.mjs'] },
    { ...wider, minTests: 0 },
    { ...wider, requirements: { 'REQ-3': ['bonus.test.mjs'] } },
    { ...wider, requirements: { ...base.requirements, 'REQ-3': ['bonus.test.mjs', 'other.test.mjs'] } },
    { ...wider, requirements: { 'REQ-2': ['other.test.mjs', 'bonus.test.mjs'], 'REQ-3': ['bonus.test.mjs'] } },
  ]) {
    fresh(attack)
    await assert.rejects(take(['REQ-3']), /Testiprofiili|testiprofiili/, JSON.stringify(attack))
  }
  fresh(wider)
  write(copy, 'other.test.mjs', check('other', 'other'))
  await assert.rejects(take(['REQ-3']), /toteutustiedosto/)
  fresh(wider)
  chat = await take(['REQ-3'])
  assert.deepEqual(
    chat.body.map((m) => [m.batch.accept, m.batch.changes.map((f) => f.name)]),
    [[['REQ-3'], ['bonus.test.mjs', 'fxtive.tests.json']], [undefined, ['bonus.mjs']]],
  )
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  await step('verify', 0)
  assert.deepEqual(chat.body[0].report.stages.map((s) => s.ok), [true, true])
  await step('apply', 0)
  await step('verify', 1)
  await step('apply', 1)
  const whole = await run('verify')
  assert.equal(whole.ok, true)
  assert.equal(whole.stages[0].count, 2)
})
test('a work copy holds only the files Fxtive reads and its changes return through the candidate path', async (t) => {
  const { run, file, home, p } = setup(t, { history: true, edit: true })
  fs.writeFileSync(path.join(p.root, 'secret.js'), 'key')
  fs.writeFileSync(path.join(p.root, '.env'), 'TOKEN=1')
  fs.mkdirSync(path.join(p.root, '.git'))
  fs.writeFileSync(path.join(p.root, '.git/config'), 'x')
  const dir = path.join(home, 'work')
  const made = await run('workcopy', { dir })
  assert.equal(made.files, 1)
  assert.deepEqual(fs.readdirSync(dir), ['example.js'])
  await assert.rejects(run('workcopy', { dir }), /uusi kansio/)
  await assert.rejects(run('workcopy', { dir: path.join(p.root, 'inside') }), /ulkopuolelta/)
  await assert.rejects(run('workcopy', { dir: 'relative' }), /uusi kansio/)
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  const { id, rev } = await run('new')
  const taken = await run('candidate', { id, rev, dir })
  const tested = await run('verify', { id, index: 0, rev: taken.rev })
  await run('apply', { id, index: 0, rev: tested.rev, digest: taken.body[0].batch.id, untested: true })
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 7')
  const reader = setup(t, { history: true })
  await assert.rejects(reader.run('workcopy', { dir: path.join(home, 'other') }), /estetty/)
})
test('status lists requirements with their spec, linked tests and gaps, and says whether the last test run still describes the project', async (t) => {
  const { run, p } = setup(t, { allowNode: true })
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(p.root, name)), { recursive: true })
    fs.writeFileSync(path.join(p.root, name), text)
  }
  const pass = "import {test} from 'node:test';test('ok',()=>{})\n"
  write('docs/specs/a.md', '# REQ-1 · Ensimmäinen sääntö\n\nteksti\n\n## REQ-10 · Kymmenes\n\n# REQ-2: Toinen\n')
  write('docs/notes.md', '# REQ-1 · Kaksoiskappale\n\nRivin sisällä REQ-7 · ei otsikko\n')
  write('one.test.mjs', pass)
  write('loose.test.mjs', pass)
  write('fxtive.tests.json', JSON.stringify({ schema: 1, node: ['one.test.mjs', 'loose.test.mjs'], requirements: { 'REQ-1': ['one.test.mjs'], 'REQ-3': ['one.test.mjs'] } }))
  const before = await run('status')
  assert.deepEqual(
    before.requirements.map((r) => [r.id, r.title, r.spec, r.tests, r.state]),
    [
      ['REQ-1', 'Ensimmäinen sääntö', 'docs/specs/a.md', ['one.test.mjs'], 'linkitetty'],
      ['REQ-2', 'Toinen', 'docs/specs/a.md', [], 'ei testiä'],
      ['REQ-3', undefined, undefined, ['one.test.mjs'], 'speksi puuttuu'],
      ['REQ-10', 'Kymmenes', 'docs/specs/a.md', [], 'ei testiä'],
    ],
  )
  assert.deepEqual(before.loose, ['loose.test.mjs'])
  assert.equal(before.last, undefined)
  await run('verify')
  const after = await run('status')
  assert.deepEqual([after.last.ok, after.last.current], [true, true])
  write('one.test.mjs', pass + '\n')
  assert.deepEqual((await run('status')).last.current, false)
})
test('a work copy may remove an implementation file with undo and bring a larger bounded set, never remove a protected file', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true })
  const at = (name) => path.join(p.root, name)
  fs.writeFileSync(at('old.js'), 'export const old = 1\n')
  fs.writeFileSync(at('keep.test.js'), 'export {}\n')
  const copy = path.join(home, 'copy')
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
  }
  let chat = await run('new')
  const take = async () => (chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy }))
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  fresh()
  fs.rmSync(path.join(copy, 'old.js'))
  await take()
  assert.deepEqual(chat.body[0].batch.changes.map((f) => [f.name, f.removed]), [['old.js', true]])
  await step('verify', 0)
  await step('apply', 0, { untested: true })
  assert.equal(fs.existsSync(at('old.js')), false)
  await step('undo', 0)
  assert.equal(fs.readFileSync(at('old.js'), 'utf8'), 'export const old = 1\n')
  await take()
  fs.writeFileSync(at('old.js'), 'export const old = 2\n')
  await step('verify', 1)
  await assert.rejects(step('apply', 1, { untested: true }), /muuttunut/)
  assert.equal(fs.readFileSync(at('old.js'), 'utf8'), 'export const old = 2\n')
  fresh()
  fs.rmSync(path.join(copy, 'keep.test.js'))
  await assert.rejects(take(), /toteutustiedosto/)
  fresh()
  for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(copy, 'part' + i + '.js'), 'export {}\n')
  await take()
  assert.equal(chat.body.at(-1).batch.changes.length, 20)
  for (let i = 20; i < 65; i++) fs.writeFileSync(path.join(copy, 'part' + i + '.js'), 'export {}\n')
  await assert.rejects(take(), /1–64/)
})
test('a work copy brings a new asset file bound to its bytes, written on approval and removed on undo, never replacing or unlocking anything', async (t) => {
  // The size limits are the person's own setting. Small ones here keep the test files small.
  const { run, home, p } = setup(t, { history: true, edit: true, assets: { file: 2000, total: 3000 } })
  const at = (name) => path.join(p.root, name)
  const copy = path.join(home, 'copy')
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255, 254])
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
    fs.mkdirSync(path.join(copy, 'art'), { recursive: true })
  }
  let chat = await run('new')
  const take = async () => (chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy }))
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  fresh()
  fs.writeFileSync(path.join(copy, 'art/logo.png'), png)
  fs.writeFileSync(path.join(copy, 'art/use.js'), 'export const logo = "art/logo.png"\n')
  await take()
  const digest = createHash('sha256').update(png).digest('hex')
  assert.deepEqual(
    chat.body[0].batch.changes.map((f) => [f.name, f.created, f.asset?.size, f.result === digest]),
    [['art/logo.png', true, 9, true], ['art/use.js', true, undefined, false]],
  )
  assert.doesNotMatch(chat.body[0].text, /ei lue/)
  assert.equal(fs.existsSync(at('art/logo.png')), false)
  await step('verify', 0)
  // The approval is for the bytes that were shown. Other bytes under the same name are refused whole.
  fs.writeFileSync(path.join(copy, 'art/logo.png'), Buffer.from([1, 2, 3]))
  await assert.rejects(step('apply', 0, { untested: true }), /Resurssi on muuttunut/)
  assert.deepEqual([fs.existsSync(at('art/logo.png')), fs.existsSync(at('art/use.js'))], [false, false])
  fs.writeFileSync(path.join(copy, 'art/logo.png'), png)
  await step('apply', 0, { untested: true })
  assert.ok(fs.readFileSync(at('art/logo.png')).equals(png))
  await step('undo', 0)
  assert.deepEqual([fs.existsSync(at('art/logo.png')), fs.existsSync(at('art/use.js'))], [false, false])
  // Undo never removes a file that no longer holds what was written.
  await take()
  await step('verify', 1)
  await step('apply', 1, { untested: true })
  fs.writeFileSync(at('art/logo.png'), Buffer.from([7, 7]))
  await assert.rejects(step('undo', 1), /muuttunut/)
  assert.ok(fs.readFileSync(at('art/logo.png')).equals(Buffer.from([7, 7])))
  // An asset that is already in the project is never replaced, and the same bytes are no change.
  fs.rmSync(at('art/use.js'))
  fresh()
  fs.writeFileSync(path.join(copy, 'art/logo.png'), png)
  await assert.rejects(take(), /Resurssin korvaamista/)
  fs.writeFileSync(path.join(copy, 'art/logo.png'), Buffer.from([7, 7]))
  await assert.rejects(take(), /ei sisällä muutoksia/)
  // No asset enters a protected path, an empty or oversized one is refused, and links are not followed.
  const refused = async (name, make, why) => {
    fresh()
    fs.mkdirSync(path.dirname(path.join(copy, name)), { recursive: true })
    make(path.join(copy, name))
    await assert.rejects(take(), why, name)
  }
  await refused('test/shot.png', (f) => fs.writeFileSync(f, png), /resurssi ei kelpaa/)
  await refused('art/empty.png', (f) => fs.writeFileSync(f, ''), /Resurssi ei kelpaa/)
  await refused('art/big.glb', (f) => fs.writeFileSync(f, Buffer.alloc(2001, 1)), /art\/big\.glb on 1 Mt.*assets\.fileMb/)
  fresh()
  fs.writeFileSync(path.join(copy, 'art/fits.glb'), Buffer.alloc(2000, 1))
  await take()
  assert.equal(chat.body.at(-1).batch.changes[0].asset.size, 2000)
  fs.writeFileSync(path.join(copy, 'art/second.glb'), Buffer.alloc(1001, 2))
  await assert.rejects(take(), /yhteensä.*assets\.totalMb/)
  // Without a setting the defaults are roomy: one file up to 100 MiB, a change set up to 512 MiB.
  const spare = store(':memory:')
  const plain = createEngine({ projects: [p], db: spare, edit: true })
  assert.deepEqual((await plain.execute({ v: 1, op: 'init' })).assets, { file: 100 * 1024 * 1024, total: 512 * 1024 * 1024 })
  await plain.close()
  spare.close()
  fs.writeFileSync(path.join(home, 'outside.png'), png)
  fresh()
  fs.symlinkSync(path.join(home, 'outside.png'), path.join(copy, 'art/link.png'))
  await assert.rejects(take(), /ei sisällä muutoksia/)
})
test('screenshots in a work copy come along as evidence beside the change set, are kept outside the project and never become project files', async (t) => {
  const mediaDir = fs.mkdtempSync(path.join(tmpdir(), 'fx-media-'))
  t.after(() => fs.rmSync(mediaDir, { recursive: true, force: true }))
  const { run, home, p, db } = setup(t, { history: true, edit: true, media: mediaStore(mediaDir) })
  const copy = path.join(home, 'copy')
  const png = (n) => Buffer.from([0x89, 0x50, 0x4e, 0x47, n, 255, 254])
  const fresh = () => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
    fs.mkdirSync(path.join(copy, 'fxtive-shots'), { recursive: true })
    fs.writeFileSync(path.join(copy, 'example.js'), 'const number = 43')
  }
  let chat = await run('new')
  const take = async () => (chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: copy }))
  fresh()
  fs.writeFileSync(path.join(copy, 'fxtive-shots/mobile.png'), png(1))
  fs.writeFileSync(path.join(copy, 'fxtive-shots/desktop.png'), png(2))
  fs.writeFileSync(path.join(copy, 'fxtive-shots/notes.txt'), 'ei kuva')
  fs.writeFileSync(path.join(copy, 'fxtive-shots/model.glb'), png(3))
  await take()
  const m = chat.body[0]
  // The change set holds the code alone. The pictures are listed beside it by name, size and digest.
  assert.deepEqual(m.batch.changes.map((f) => f.name), ['example.js'])
  // The copy sits beside the project, so the message names it and the preview can show it before anything is saved.
  assert.equal(m.copy, 'copy')
  assert.deepEqual(m.shots.map((s) => [s.name, s.size, /^[0-9a-f]{64}$/.test(s.digest)]), [['desktop.png', 7, true], ['mobile.png', 7, true]])
  const got = await run('shot', { id: chat.id, index: 0, name: 'mobile.png' })
  assert.deepEqual([got.type, Buffer.from(got.data, 'base64').equals(png(1))], ['image/png', true])
  await assert.rejects(run('shot', { id: chat.id, index: 0, name: 'muu.png' }), /Kuvaa ei ole/)
  // They stay readable after the work copy is gone, and saving the change set writes no picture into the project.
  fs.rmSync(copy, { recursive: true, force: true })
  assert.ok(Buffer.from((await run('shot', { id: chat.id, index: 0, name: 'desktop.png' })).data, 'base64').equals(png(2)))
  chat = await run('verify', { id: chat.id, rev: chat.rev, index: 0 })
  chat = await run('apply', { id: chat.id, rev: chat.rev, index: 0, digest: chat.body[0].batch.id, untested: true })
  assert.deepEqual([fs.existsSync(path.join(p.root, 'fxtive-shots')), fs.readFileSync(path.join(p.root, 'example.js'), 'utf8')], [false, 'const number = 43'])
  // At most twelve pictures of at most five megabytes each. What is left out is said.
  fresh()
  fs.writeFileSync(path.join(copy, 'example.js'), 'const number = 44')
  for (let i = 10; i < 24; i++) fs.writeFileSync(path.join(copy, 'fxtive-shots/s' + i + '.png'), png(i))
  fs.writeFileSync(path.join(copy, 'fxtive-shots/a-huge.png'), Buffer.alloc(5 * 1024 * 1024 + 1, 1))
  await take()
  const last = chat.body.at(-1)
  assert.deepEqual([last.shots.length, last.shots[0].name, last.shots.at(-1).name], [12, 's10.png', 's21.png'])
  assert.match(last.text, /Kuvia 12, jätetty pois 3/)
  // A folder of pictures alone is not a change, and without a place to keep pictures they are simply left out.
  fresh()
  fs.writeFileSync(path.join(copy, 'fxtive-shots/only.png'), png(9))
  await assert.rejects(take(), /ei sisällä muutoksia/)
  const bare = createEngine({ projects: [p], db, edit: true })
  fs.writeFileSync(path.join(copy, 'example.js'), 'const number = 45')
  const plain = await bare.execute({ v: 1, project: p.id, op: 'candidate', id: chat.id, rev: chat.rev, dir: copy })
  assert.deepEqual([plain.body.at(-1).shots, plain.body.at(-1).batch.changes.map((f) => f.name), (await bare.execute({ v: 1, op: 'init' })).operations.includes('shot')], [undefined, ['example.js'], false])
  await bare.close()
  // Removing the pictures of a project removes them all and nothing of another project.
  const store2 = mediaStore(mediaDir)
  assert.ok(fs.readdirSync(path.join(mediaDir, p.id)).length >= 14)
  store2.drop(p)
  assert.equal(fs.existsSync(path.join(mediaDir, p.id)), false)
  assert.throws(() => store2.get(p, '../x'), /Kuvaa ei ole/)
})
test('a message whose words match no file still brings the project\'s main source files, so nobody has to know the files to ask', async (t) => {
  const { run, p } = setup(t, { history: true })
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(p.root, name)), { recursive: true })
    fs.writeFileSync(path.join(p.root, name), text)
  }
  fs.rmSync(path.join(p.root, 'example.js'))
  put('index.html', '<!doctype html><title>Demo</title><canvas></canvas>')
  put('style.css', 'canvas { width: 100% }\n')
  put('src/scene.mjs', 'export const scene = 1\n')
  put('src/deep/part.mjs', 'export const part = 1\n')
  put('README.md', '# Demo\n')
  put('package.json', '{"type":"module"}')
  put('tests/scene.test.mjs', 'export {}\n')
  put('fxtive.tests.json', JSON.stringify({ schema: 1, node: ['tests/scene.test.mjs'], minTests: 1 }))
  // Nothing in the request names a file or a word in one: the shallowest source files come along, with the reason.
  const none = await run('context', { text: 'Tee siitä paljon näyttävämpi ja sujuvampi.', files: [] })
  assert.deepEqual(none.picks.map((f) => [f.name, f.reason]), [
    ['README.md', 'Projektin yleiskuva'],
    ['package.json', 'Projektin yleiskuva'],
    ['index.html', 'Viestin sanoilla ei löytynyt tiedostoa: projektin päätason lähdetiedosto'],
    ['style.css', 'Viestin sanoilla ei löytynyt tiedostoa: projektin päätason lähdetiedosto'],
    ['src/scene.mjs', 'Viestin sanoilla ei löytynyt tiedostoa: projektin päätason lähdetiedosto'],
  ])
  // A request that does match is answered by the match alone, and the person's own choice is never added to.
  assert.deepEqual((await run('context', { text: 'scene.mjs', files: [] })).picks.map((f) => f.name).includes('index.html'), false)
  assert.deepEqual((await run('context', { text: 'Tee siitä paljon näyttävämpi.', files: [{ name: 'README.md' }] })).picks, [])
  // Never a test, a setting or a document, and nothing at all in a project without source files.
  for (const name of ['index.html', 'style.css', 'src/scene.mjs', 'src/deep/part.mjs']) fs.rmSync(path.join(p.root, name))
  assert.deepEqual((await run('context', { text: 'Tee siitä paljon näyttävämpi.', files: [] })).picks.map((f) => f.name), ['README.md', 'package.json'])
})
test('an idea about Fxtive itself is written down from any interface, kept outside every project and read by the maintainer', async (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx-feedback-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'feedback.jsonl')
  const { run, p } = setup(t, { history: true, feedback: feedbackBox(file) })
  assert.ok((await run('init')).operations.includes('feedback'))
  const first = await run('feedback', { text: '  Esikatselun linkki voisi näkyä myös kännykän aloitusnäkymässä.  ' })
  assert.deepEqual([first.saved, first.waiting], [true, 1])
  assert.equal((await run('feedback', { text: 'Toinen idea\nkahdella rivillä' })).waiting, 2)
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual(rows.map((r) => [r.project, r.text, typeof r.at]), [[p.name, 'Esikatselun linkki voisi näkyä myös kännykän aloitusnäkymässä.', 'number'], [p.name, 'Toinen idea\nkahdella rivillä', 'number']])
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  // Nothing empty, nothing huge, and the project is not touched.
  for (const bad of ['', '   ', 'x'.repeat(4001), 7, undefined]) await assert.rejects(run('feedback', { text: bad }), /Kirjoita idea/)
  assert.deepEqual(fs.readdirSync(p.root), ['example.js'])
  // A full box says so instead of growing without end.
  fs.appendFileSync(file, 'x'.repeat(2e6) + '\n')
  await assert.rejects(run('feedback', { text: 'vielä yksi' }), /täynnä/)
  // Without a box the command is not offered.
  const plain = setup(t, { history: true })
  assert.equal((await plain.run('init')).operations.includes('feedback'), false)
  // The maintainer's launcher lists what waits and puts it aside when it has been recorded.
  const dev = fileURLToPath(new URL('../../dev', import.meta.url))
  fs.mkdirSync(path.join(dir, '.fxtive'))
  fs.writeFileSync(path.join(dir, '.fxtive', 'feedback.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\nrikki\n')
  const maint = (...args) => spawnSync('python3', [dev, 'feedback', ...args], { encoding: 'utf8', env: { HOME: dir, PATH: process.env.PATH } })
  const listed = maint()
  assert.equal(listed.status, 0, listed.stderr)
  assert.match(listed.stdout, /2 kehitysideaa odottaa[\s\S]*project[\s\S]*Esikatselun linkki voisi näkyä[\s\S]*Toinen idea/)
  assert.match(maint('--done').stdout, /Siirretty 2 ideaa/)
  assert.deepEqual([fs.existsSync(path.join(dir, '.fxtive', 'feedback.jsonl')), fs.readFileSync(path.join(dir, '.fxtive', 'feedback.done.jsonl'), 'utf8').trim().split('\n').length], [false, 3])
  assert.match(maint().stdout, /Ei odottavia kehitysideoita/)
})
test('the project\'s own server is started by the person\'s saved command from the saved state or a work copy, one at a time, and stopped on request', async (t) => {
  const state = fs.mkdtempSync(path.join(tmpdir(), 'fx-prefs-'))
  t.after(() => fs.rmSync(state, { recursive: true, force: true }))
  const calls = [],
    stops = []
  let fail
  const runner = {
    async start(a) {
      if (fail) throw Error(fail)
      calls.push(a)
      let end
      const exited = new Promise((done) => (end = done))
      const n = calls.length
      return { port: 4180 + n, minutes: 120, remote: 'https://kone.ts.net:' + (4180 + n) + '/', notes: ['välitys lisätty'], exited, stop: async () => (stops.push(n), end()), log: () => 'kuuntelee' }
    },
  }
  const prefs = projectPrefs(state)
  const { run, home, p, engine } = setup(t, { history: true, edit: true, runner, prefs })
  const closed = setup(t, { history: true, edit: false, runner, prefs })
  assert.equal((await closed.run('init')).operations.includes('server'), false)
  // The interfaces are told when a newer build of the program exists than the one that is running.
  let newer = false
  const aged = setup(t, { history: true, stale: () => newer })
  assert.equal((await aged.run('init')).stale, false)
  newer = true
  assert.deepEqual([(await aged.run('init')).stale, (await closed.run('init')).stale], [true, false])
  // Which build runs and since when is told as it was given, so a person can see it without guessing.
  const dated = setup(t, { history: true, build: { built: 5000, started: 9000 } })
  assert.deepEqual([(await dated.run('init')).build, (await closed.run('init')).build], [{ built: 5000, started: 9000 }, undefined])
  assert.ok((await run('init')).operations.includes('server'))
  // Nothing runs and nothing is saved yet. Without a command there is nothing to start.
  assert.deepEqual(await run('server'), { running: null, saved: null, copies: [] })
  await assert.rejects(run('server', { start: true }), /Anna käynnistyskomento/)
  for (const bad of [{ command: '', port: 3000 }, { command: 'x'.repeat(501), port: 3000 }, { command: 'node a.mjs\nrm x', port: 3000 }, { command: 'node a.mjs', port: 0 }, { command: 'node a.mjs', port: 70000 }, { command: 'node a.mjs', port: '3000' }])
    await assert.rejects(run('server', { start: true, ...bad }), /käynnistyskomento|portti/, JSON.stringify(bad))
  assert.deepEqual([calls.length, prefs.load(p)], [0, {}])
  // The first start names the command and the port the server listens on. They are remembered outside the project.
  const up = await run('server', { start: true, command: 'node server.mjs --port $PORT', port: 3000 })
  // What the server last printed is shown with it.
  assert.deepEqual(up.running.log, ['kuuntelee'])
  assert.deepEqual([up.running.port, up.running.remote, up.running.from, up.running.notes, up.saved], [4181, 'https://kone.ts.net:4181/', null, ['välitys lisätty'], { command: 'node server.mjs --port $PORT', port: 3000 }])
  assert.deepEqual([calls[0].source.root, calls[0].command, calls[0].guest], [p.root, 'node server.mjs --port $PORT', 3000])
  assert.deepEqual([prefs.load(p).run, fs.readdirSync(p.root)], [{ command: 'node server.mjs --port $PORT', port: 3000 }, ['example.js']])
  // One at a time for a project. Stopping ends it, and the next start needs no command.
  await assert.rejects(run('server', { start: true }), /on jo käynnissä/)
  assert.deepEqual([(await run('server', { stop: true })).running, stops], [null, [1]])
  // A work copy beside the project can be started instead, to try a change before it is saved. Nothing else can.
  const copy = path.join(home, 'project-tyo-abc')
  fs.cpSync(p.root, copy, { recursive: true })
  await assert.rejects(run('server', { start: true, copy: 'project-tyo-abc' }), /ei ole työkopio/)
  fs.writeFileSync(copy + '.fxtive-base.json', JSON.stringify({ schema: 1, files: {} }))
  runner.copies = () => ['project-tyo-abc', 'puuttuu', '../project']
  for (const bad of ['../project', '.', 'project', 'puuttuu', 'a/b']) await assert.rejects(run('server', { start: true, copy: bad }), /työkopio/, bad)
  const tried = await run('server', { start: true, copy: 'project-tyo-abc' })
  assert.deepEqual([tried.running.from, calls[1].source.root, calls[1].command, tried.copies], ['project-tyo-abc', fs.realpathSync(copy), 'node server.mjs --port $PORT', ['project-tyo-abc']])
  // A server that ends by itself is no longer shown as running.
  await calls.length
  await run('server', { stop: true })
  // A failed start says why and leaves nothing running or saved anew.
  fail = 'Palvelin sammui heti käynnistyksen jälkeen. Tuloste: Error'
  await assert.rejects(run('server', { start: true, command: 'node muu.mjs', port: 3001 }), /sammui heti/)
  assert.deepEqual([(await run('server')).running, prefs.load(p).run.command], [null, 'node server.mjs --port $PORT'])
  fail = undefined
  // Closing the engine stops what runs.
  await run('server', { start: true })
  await engine.close()
  assert.deepEqual(stops, [1, 2, 3])
})
test('work without a named requirement may bring new test files, first and failing on the old code, and never touches an existing test, a link or the rest of the profile', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true, allowNode: true })
  const write = (dir, name, text) => fs.writeFileSync(path.join(dir, name), text)
  const check = (name, want) =>
    `import {test} from 'node:test';import assert from 'node:assert/strict';import {${name}} from './${name}.mjs';test('${name}',()=>assert.equal(${name},${want}))\n`
  const base = { schema: 1, node: ['other.test.mjs'], minTests: 1, requirements: { 'REQ-2': ['other.test.mjs'] } }
  write(p.root, 'other.mjs', 'export const other = 1\n')
  write(p.root, 'other.test.mjs', check('other', 1))
  write(p.root, 'fxtive.tests.json', JSON.stringify(base))
  const copy = path.join(home, 'copy')
  const fresh = (profile) => {
    fs.rmSync(copy, { recursive: true, force: true })
    fs.cpSync(p.root, copy, { recursive: true })
    write(copy, 'bonus.mjs', 'export const bonus = 5\n')
    write(copy, 'bonus.test.mjs', check('bonus', 5))
    write(copy, 'fxtive.tests.json', JSON.stringify({ ...base, ...profile }))
  }
  const wider = { node: ['other.test.mjs', 'bonus.test.mjs'] }
  let chat = await run('new')
  const take = () => run('candidate', { id: chat.id, rev: chat.rev, dir: copy })
  // Only a new file may join the selection. Nothing is linked, removed or weakened, and no existing test changes.
  for (const attack of [
    { node: ['bonus.test.mjs'] },
    { ...wider, minTests: 0 },
    { ...wider, node: ['other.test.mjs', 'bonus.test.mjs', 'other.mjs'] },
    { ...wider, requirements: { 'REQ-2': ['other.test.mjs', 'bonus.test.mjs'] } },
    { ...wider, requirements: { ...base.requirements, 'REQ-3': ['bonus.test.mjs'] } },
  ]) {
    fresh(attack)
    await assert.rejects(take(), /Testiprofiili|testiprofiili/, JSON.stringify(attack))
  }
  fresh(wider)
  write(copy, 'other.test.mjs', check('other', 'other'))
  await assert.rejects(take(), /toteutustiedosto/)
  // A new test that the selection does not name would never run, so it is refused with what to do.
  fresh({})
  await assert.rejects(take(), /Uusi tiedosto ei kelpaa: bonus\.test\.mjs on testi tai suojattu tiedosto\. Lisää uusi testitiedosto testiprofiilin fxtive\.tests\.json listaan node/)
  // The tests come first as their own change set and must fail on the code as it is. Then the implementation.
  fresh(wider)
  chat = await take()
  assert.deepEqual(
    chat.body.map((m) => [m.batch.accept, m.batch.changes.map((f) => f.name)]),
    [[[], ['bonus.test.mjs', 'fxtive.tests.json']], [undefined, ['bonus.mjs']]],
  )
  assert.match(chat.body[0].text, /^Uudet testit työkopiosta/)
  const step = async (op, index, extra = {}) =>
    (chat = await run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch.id, ...extra }))
  await step('verify', 0)
  assert.deepEqual(chat.body[0].report.stages.map((s) => s.ok), [true, true])
  await step('apply', 0)
  await step('verify', 1)
  await step('apply', 1)
  const whole = await run('verify')
  assert.deepEqual([whole.ok, whole.stages[0].count], [true, 2])
  // A new test that already passes shows nothing: it is not accepted as a test written first.
  fs.rmSync(copy, { recursive: true, force: true })
  fs.cpSync(p.root, copy, { recursive: true })
  write(copy, 'again.test.mjs', check('other', 1).replace("test('other'", "test('again'"))
  write(copy, 'fxtive.tests.json', JSON.stringify({ ...base, node: ['other.test.mjs', 'bonus.test.mjs', 'again.test.mjs'] }))
  chat = await take()
  await step('verify', chat.body.length - 1)
  assert.equal(chat.body.at(-1).report.ok, false)
})
test('tests added by a work copy never run without the explicit permission to run project code', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true })
  const copy = path.join(home, 'copy')
  fs.cpSync(p.root, copy, { recursive: true })
  const marker = path.join(home, 'ran')
  fs.writeFileSync(path.join(copy, 'bonus.test.mjs'), `import fs from 'node:fs';fs.writeFileSync(${JSON.stringify(marker)},'x')\n`)
  fs.writeFileSync(path.join(copy, 'fxtive.tests.json'), JSON.stringify({ schema: 1, node: ['bonus.test.mjs'], requirements: { 'REQ-3': ['bonus.test.mjs'] } }))
  const { id, rev } = await run('new')
  const taken = await run('candidate', { id, rev, dir: copy, changes: ['REQ-3'] })
  assert.deepEqual(taken.body[0].batch.changes.map((f) => f.name), ['bonus.test.mjs', 'fxtive.tests.json'])
  await assert.rejects(run('verify', { id, index: 0, rev: taken.rev }), /--node-tests/)
  assert.equal(fs.existsSync(marker), false)
})
test('a work copy remembers its starting point, so later project edits are neither reverted nor removed and overlapping edits stop the import', async (t) => {
  const { run, file, home, p } = setup(t, { history: true, edit: true })
  const at = (name) => path.join(p.root, name)
  fs.writeFileSync(at('keep.js'), 'export const keep = 1\n')
  const dir = path.join(home, 'work')
  await run('workcopy', { dir })
  fs.writeFileSync(at('keep.js'), 'export const keep = 2\n')
  fs.writeFileSync(at('mine.js'), 'export const mine = 1\n')
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  let chat = await run('new')
  const take = async () => (chat = await run('candidate', { id: chat.id, rev: chat.rev, dir }))
  await take()
  assert.deepEqual(chat.body[0].batch.changes.map((f) => f.name), ['example.js'])
  assert.match(chat.body[0].text, /lähtötilaan/)
  fs.writeFileSync(path.join(dir, 'keep.js'), 'export const keep = 3\n')
  await assert.rejects(take(), /muuttunut työkopion teon jälkeen: keep\.js/)
  fs.writeFileSync(at('keep.js'), 'export const keep = 3\n')
  await take()
  assert.deepEqual(chat.body[1].batch.changes.map((f) => f.name), ['example.js'])
  fs.rmSync(dir + '.fxtive-base.json')
  await take()
  assert.deepEqual(chat.body[2].batch.changes.map((f) => [f.name, f.removed]), [['example.js', undefined], ['mine.js', true]])
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
})
test('a Git worktree serves as a work copy on its own branch and returns only its own changes', async (t) => {
  const { run, home, p } = setup(t, { history: true, edit: true })
  const git = (...args) =>
    assert.equal(spawnSync('git', ['-C', p.root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args]).status, 0)
  const dir = path.join(home, 'tree')
  await assert.rejects(run('worktree', { dir, branch: 'try' }), /Git/)
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-q', '-m', 'start')
  fs.writeFileSync(path.join(p.root, 'mine.js'), 'export const mine = 1\n')
  await assert.rejects(run('worktree', { dir, branch: '--force' }), /haaran nimi/)
  const made = await run('worktree', { dir, branch: 'try' })
  assert.deepEqual([made.files, made.branch], [1, 'try'])
  assert.ok(fs.existsSync(path.join(dir, '.git')))
  fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  const { id, rev } = await run('new')
  const chat = await run('candidate', { id, rev, dir })
  assert.deepEqual(chat.body[0].batch.changes.map((f) => [f.name, f.removed]), [['example.js', undefined]])
})
test('a second process cannot start another model call in a chat while a recent call is still pending', async (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-pending-'))
  fs.writeFileSync(path.join(home, 'example.js'), 'const number = 42')
  const p = project(home),
    db = store(':memory:')
  let calls = 0
  const make = (invoke) => createEngine({ projects: [p], db, models: ['manual', 'fake'], invoke })
  const first = make(() => new Promise(() => calls++)),
    second = make(async () => (calls++, { text: 'second' }))
  t.after(() => {
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const run = (engine, op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  const chat = await run(first, 'new')
  const args = { id: chat.id, model: 'fake', mode: 'talk', files: [], text: 'question' }
  const ask = async (engine) => {
    const { rev } = await run(engine, 'get', { id: chat.id })
    const { digest } = await run(engine, 'preview', { ...args, rev })
    return run(engine, 'send', { ...args, rev, digest })
  }
  await ask(first)
  assert.equal(calls, 1)
  await assert.rejects(ask(second), /kesken toisessa ikkunassa/)
  assert.equal(calls, 1)
  const stale = db.get(p, chat.id)
  stale.body.at(-1).at = Date.now() - 16 * 60000
  db.save(stale)
  await ask(second)
  assert.equal(calls, 2)
})
test('a project with tests and no requirements is led to adoption first, and looking writes nothing', async (t) => {
  const { run, file } = setup(t, { history: true, edit: true })
  const dir = path.dirname(file)
  assert.deepEqual((await run('home')).next.action, { do: 'write' })
  fs.mkdirSync(path.join(dir, 'tests'))
  fs.writeFileSync(path.join(dir, 'tests', 'a.test.mjs'), "import { test } from 'node:test'\ntest('adds', () => {})\n")
  fs.writeFileSync(path.join(dir, 'test_b.py'), 'import unittest\n')
  const view = await run('home')
  assert.deepEqual(view.next.action, { do: 'adopt' })
  assert.match(view.next.text, /on jo 2 testitiedostoa/)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['example.js', 'test_b.py', 'tests'])
})

test('agent work can run in the background: the start returns at once, a stop imports nothing and lost work is said once', async (t) => {
  let release, started
  const gate = () => new Promise((done) => (release = done))
  const { run, home, p, db } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir, limits, signal) => {
      started?.()
      await gate()
      if (signal.aborted) throw Error('keskeytetty')
      fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
      return { ok: true, stopped: '', summary: 'Muutin luvun.' }
    },
  })
  let chat = await run('new')
  const begin = () => new Promise((done) => (started = done))
  const settled = async () => {
    for (let i = 0; i < 200 && (await run('get', { id: chat.id })).busy; i++) await new Promise((r) => setTimeout(r, 5))
    return (chat = await run('get', { id: chat.id }))
  }
  let up = begin()
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', background: true })
  // The request is back before the worker ends, and the conversation is held until it does.
  assert.deepEqual([chat.busy, chat.body.length, chat.body[0].work.resume], [true, 1, false])
  assert.ok(chat.body[0].work.dir.startsWith(p.root + '-tyo-'))
  await up
  await assert.rejects(run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Toinen' }), /Vastaus on kesken/)
  release()
  await settled()
  assert.deepEqual(chat.body.map((m) => [m.role, !!m.batch]), [['user', false], ['assistant', false], ['assistant', true]])
  // A stop ends the work, and what the copy holds is not brought in.
  up = begin()
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda taas', background: true })
  await up
  await run('stop', { id: chat.id })
  release()
  await settled()
  assert.deepEqual([chat.body.at(-1).role, chat.body.at(-1).batch], ['error', undefined])
  assert.match(chat.body.at(-1).text, /pysäytettiin\. Mitään ei tuotu/)
  assert.equal(chat.body.filter((m) => m.batch).length, 1)
  // Work that no process holds, well past its limit, is named once when the conversation is read.
  const lost = db.get(p, chat.id)
  lost.body.push({ role: 'user', text: 'Kadonnut työ', model: 'vm-fable', at: Date.now() - 19 * 60000, charged: true, work: { dir: home, turns: 20, minutes: 15, resume: true } })
  db.save(lost)
  assert.equal((await run('get', { id: chat.id })).body.at(-1).role, 'user')
  const old = db.get(p, chat.id)
  old.body.at(-1).at = Date.now() - 21 * 60000
  db.save(old)
  const seen = await run('get', { id: chat.id })
  assert.match(seen.body.at(-1).text, /Työtä ei jatketa eikä uusita/)
  assert.equal((await run('get', { id: chat.id })).body.length, seen.body.length)
})

test('agent work continues once after the five-hour limit resets, only with the permission given at the start and only if every condition still holds', async (t) => {
  const hour = 3600000
  const make = (week = 0.4) => {
    const log = []
    const calls = [],
      naps = []
    let wake = () => {}
    const reported = (five, status, w = week) => ({ status, five: { used: five, resets: Date.now() + hour }, week: { used: w, resets: Date.now() + 100 * hour } })
    const x = setup(t, {
      history: true,
      edit: true,
      models: ['manual', 'vm-fable'],
      meter: { read: () => log, add: (e) => log.push(e) },
      sleep: async (ms) => (naps.push(ms), wake()),
      work: async (model, prompt, dir) => {
        calls.push(prompt)
        if (calls.length === 1) {
          log.push({ at: Date.now(), provider: 'claude', probe: true, reported: reported(1, 'rejected') })
          throw Error('Claude usage limit reached')
        }
        fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
        return { ok: true, stopped: '', summary: 'Valmis.' }
      },
    })
    return { ...x, log, calls, naps, reported, onWake: (f) => (wake = f) }
  }
  const give = async (x, extra) => {
    const chat = await x.run('new')
    return x.run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', ...extra })
  }
  // Without the permission a spent allowance ends the work, as before.
  let x = make()
  let chat = await give(x)
  assert.deepEqual([x.calls.length, x.naps.length, chat.body.at(-1).role], [1, 0, 'error'])
  assert.match(chat.body.at(-1).text, /Työtä ei uusita automaattisesti/)
  // With it: the wait is said with its time, the allowance is read again, and the work runs once more in the same copy.
  x = make()
  x.onWake(() => x.log.push({ at: Date.now(), provider: 'claude', probe: true, reported: x.reported(0.02, 'allowed') }))
  chat = await give(x, { resume: true })
  assert.equal(x.calls.length, 2)
  assert.ok(x.naps[0] > 50 * 60000 && x.naps[0] <= hour + 120000)
  assert.match(x.calls[1], /Continue the unfinished task[\s\S]*Vaihda luku/)
  assert.deepEqual(chat.body.map((m) => [m.role, !!m.waiting, !!m.resumed, !!m.batch]), [
    ['user', false, false, false],
    ['note', true, false, false],
    ['user', false, true, false],
    ['assistant', false, false, false],
    ['assistant', false, false, true],
  ])
  assert.match(chat.body[1].text, /Antamallasi luvalla työ jatkuu kerran/)
  assert.deepEqual([chat.body[0].work.resume, chat.body[2].work.dir, chat.used], [true, chat.body[0].work.dir, 2])
  // The words of a failure are not proof: the provider's report must show the window as spent.
  x = make()
  const soft = x.log.push.bind(x.log)
  x.log.push = (e) => soft(e.reported ? { ...e, reported: { ...e.reported, five: { ...e.reported.five, used: 0.3 } } } : e)
  chat = await give(x, { resume: true })
  assert.deepEqual([x.calls.length, x.naps.length], [1, 0])
  assert.match(chat.body.at(-2).text, /ei näytä viiden tunnin rajan täyttyneen/)
  // A reset time that has already passed is not a time to wait for.
  x = make()
  const late = x.log.push.bind(x.log)
  x.log.push = (e) => late(e.reported ? { ...e, reported: { ...e.reported, five: { used: 1, resets: Date.now() - 1000 } } } : e)
  chat = await give(x, { resume: true })
  assert.deepEqual([x.calls.length, x.naps.length], [1, 0])
  // Still shown as full when the wait ends: nothing is run.
  x = make()
  chat = await give(x, { resume: true })
  assert.deepEqual([x.calls.length, x.naps.length], [1, 1])
  assert.match(chat.body.at(-2).text, /yhä täyttyneen/)
  // The week filled up during the wait: nothing is run.
  x = make()
  x.onWake(() => x.log.push({ at: Date.now(), provider: 'claude', probe: true, reported: x.reported(0.02, 'allowed', 0.95) }))
  chat = await give(x, { resume: true })
  assert.deepEqual([x.calls.length, x.naps.length], [1, 1])
  assert.match(chat.body.at(-2).text, /Jatko peruttu: viikon käyttöaste/)
  // Without the provider's own reset time nothing is waited for.
  x = make()
  const plain = x.log.push.bind(x.log)
  x.log.push = (e) => plain(e.reported ? { ...e, reported: undefined, probe: undefined, limited: true } : e)
  chat = await give(x, { resume: true })
  assert.deepEqual([x.calls.length, x.naps.length], [1, 0])
  assert.match(chat.body.at(-2).text, /nollausaikaa ei ole/)
  // A week that is nearly spent is never waited for.
  x = make(0.93)
  chat = await give(x, { resume: true })
  assert.deepEqual([x.calls.length, x.naps.length], [1, 0])
  assert.match(chat.body.at(-2).text, /Työtä ei jatketa itsestään/)
  // The second run is a call like any other: without room in the conversation it does not start.
  x = make()
  x.onWake(() => x.log.push({ at: Date.now(), provider: 'claude', probe: true, reported: x.reported(0.02, 'allowed') }))
  let c = await x.run('new')
  c = await x.run('quota', { id: c.id, rev: c.rev, amount: 1 })
  chat = await x.run('delegate', { id: c.id, rev: c.rev, model: 'vm-fable', text: 'Vaihda luku', resume: true })
  assert.equal(x.calls.length, 1)
  assert.match(chat.body.at(-2).text, /Jatko peruttu: keskustelun kutsuraja on täynnä/)
  // A second refusal is final: one continuation, never a loop.
  x = make()
  x.onWake(() => x.log.push({ at: Date.now(), provider: 'claude', probe: true, reported: x.reported(0.02, 'allowed') }))
  const fail = x.calls
  fail.push = function (v) {
    Array.prototype.push.call(this, v)
    if (this.length === 2) throw Error('Claude usage limit reached')
    return this.length
  }
  chat = await give(x, { resume: true })
  assert.deepEqual([x.calls.length, x.naps.length, chat.body.at(-1).role], [2, 1, 'error'])
  // A full subscription starts no agent work unless the person says so for this start.
  await assert.rejects(give(x), /raja on täynnä/)
})

test('delegated work runs in a fresh copy within limits and comes back only as proposals to verify and approve', async (t) => {
  const seen = []
  let act = (dir) => fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
  const { run, file, home } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir, limits) => {
      seen.push({ model, prompt, dir, limits })
      act(dir)
      return { ok: true, stopped: '', summary: 'Muutin luvun.' }
    },
  })
  let chat = await run('new')
  const give = async (extra = {}) =>
    (chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', dir: path.join(home, 'w' + seen.length), ...extra }))
  await assert.rejects(give({ turns: 41 }), /Rajat/)
  await assert.rejects(give({ minutes: 0 }), /Rajat/)
  await assert.rejects(give({ model: 'manual' }), /virtuaalikone/)
  assert.equal(seen.length, 0)
  await give({ changes: ['REQ-1'] })
  assert.deepEqual([seen[0].model, seen[0].limits], ['fable', { turns: 20, minutes: 15 }])
  assert.match(seen[0].prompt, /Vaihda luku/)
  assert.match(seen[0].prompt, /REQ-1/)
  assert.match(seen[0].prompt, /Start the name of each test you add/)
  assert.doesNotMatch(seen[0].prompt, /write its tests first, in a new test file/)
  assert.doesNotMatch(seen[0].prompt, /fxtive-draft\.json/)
  // The worker is told the rules the import enforces, with the size limit that is in force.
  assert.match(seen[0].prompt, /new asset files \(pictures, .*at most 100 MiB each\)/)
  assert.match(seen[0].prompt, /A browser is installed .* screenshots into fxtive-shots\/ here/)
  assert.deepEqual(chat.body.map((m) => [m.role, m.model, !!m.batch]), [
    ['user', 'vm-fable', false],
    ['assistant', 'vm-fable', false],
    ['assistant', 'työkopio', true],
  ])
  assert.match(chat.body[1].text, /Muutin luvun/)
  assert.equal(chat.used, 1)
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  assert.ok(!fs.existsSync(path.join(seen[0].dir, '.git')))
  act = (dir) => fs.writeFileSync(path.join(dir, 'example.test.js'), 'export {}\n')
  await give()
  // What is refused is named with its reason, in words a person can act on.
  assert.match(chat.body.at(-1).text, /Tuonti ei onnistunut: Uusi tiedosto ei kelpaa: example\.test\.js on testi tai suojattu tiedosto\. Lisää uusi testitiedosto testiprofiilin fxtive\.tests\.json listaan node/)
  assert.equal(chat.body.at(-1).batch, undefined)
  act = () => {
    throw Error('VM ei vastaa')
  }
  await give()
  assert.deepEqual([chat.body.at(-1).role, chat.used], ['error', 3])
  await run('quota', { id: chat.id, rev: chat.rev, amount: 0 }).then((c) => (chat = c))
  await assert.rejects(give(), /Kutsuraja/)
  const plain = setup(t, { history: true, edit: true, models: ['manual', 'vm-fable'] })
  await assert.rejects(plain.run('delegate', {}), /estetty/)
})
test('review comments send the worker back into the same copy, and the new round replaces the old proposal and tells what changed', async (t) => {
  const seen = []
  let act = (dir) => {
    fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
    fs.writeFileSync(path.join(dir, 'extra.js'), 'export const extra = 1\n')
  }
  const { run, file, home } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir, limits) => {
      seen.push({ prompt, dir, limits })
      act(dir)
      return { ok: true, stopped: '', summary: 'Valmis.' }
    },
  })
  let chat = await run('new')
  const comment = async (comments, extra = {}) => (chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', comments, ...extra }))
  await assert.rejects(comment([{ file: 'example.js', text: 'Käytä lukua 8' }]), /Katselmoitavaa agentin muutosjoukkoa ei ole/)
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', dir: path.join(home, 'w') })
  const first = chat.body.findIndex((m) => m.batch)
  await assert.rejects(comment([]), /Kommentteja 1–20/)
  await assert.rejects(comment([{ file: 'muu.js', text: 'Korjaa' }]), /Kommentteja 1–20/)
  await assert.rejects(comment([{ file: 'example.js', line: 0, text: 'Korjaa' }]), /Kommentteja 1–20/)
  await assert.rejects(comment([{ file: 'example.js', text: ' ' }]), /Kommentteja 1–20/)
  assert.equal(seen.length, 1)
  act = (dir) => fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 8')
  await comment([{ file: 'example.js', line: 1, text: 'Käytä lukua 8' }, { text: 'Älä koske muuhun' }])
  assert.equal(seen.length, 2)
  assert.equal(seen[1].dir, seen[0].dir)
  assert.match(seen[1].prompt, /example\.js:1 · Käytä lukua 8/)
  assert.match(seen[1].prompt, /Älä koske muuhun/)
  assert.match(seen[1].prompt, /Original task:\nVaihda luku/)
  assert.equal(chat.body[first].superseded, true)
  const open = chat.body.filter((m) => m.batch && !m.superseded)
  assert.equal(open.length, 1)
  assert.deepEqual(open[0].batch.changes.map((f) => f.name).sort(), ['example.js', 'extra.js'])
  assert.deepEqual(open[0].round, { n: 1, changed: ['example.js'] })
  assert.match(chat.body.at(-1).text, /Katselmointikierros 1: muuttui example\.js · ennallaan 1 tiedosto\./)
  assert.equal(chat.body.find((m) => m.review).review.length, 2)
  assert.equal(chat.used, 2)
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  // A comment that is only a question changes nothing: the answer is the reply, and the proposal under review stays where it was instead of being shown a second time.
  act = () => {}
  const stood = chat.body.filter((m) => m.batch).length
  chat = await run('quota', { id: chat.id, rev: chat.rev, amount: 8 })
  await comment([{ text: 'Missä voin kokeilla tätä?' }])
  assert.deepEqual([chat.body.at(-1).role, chat.body.at(-1).text, chat.body.filter((m) => m.batch).length, chat.body.filter((m) => m.batch && !m.superseded).map((m) => m.round)], ['assistant', 'Valmis.', stood, [{ n: 1, changed: ['example.js'] }]])
  assert.equal(chat.body.filter((m) => /Katselmointikierros 2/.test(m.text)).length, 0)
  // One plain comment is kept in the conversation in the person's own words. The worker still gets it as a comment on its work, and is told that a question is answered without a change and that it is not the one to say where the result is tried.
  assert.equal(chat.body.findLast((m) => m.review).text, 'Missä voin kokeilla tätä?')
  assert.match(seen.at(-1).prompt, /If a comment only asks something, change nothing and answer it in your summary\..*Do not tell the person where or how to open the result[^\n]*\nKatselmoinnin kommentit:\n- Missä voin kokeilla tätä\?\n\nOriginal task:\nVaihda luku/)
  assert.match(chat.body.find((m) => m.review).text, /^Katselmoinnin kommentit:\n- example\.js:1 · Käytä lukua 8\n- Älä koske muuhun$/)
  // A round that fails leaves the proposal under review as it was.
  act = () => {
    throw Error('VM ei vastaa')
  }
  await comment([{ text: 'Vielä kerran' }])
  assert.equal(chat.body.at(-1).role, 'error')
  assert.equal(chat.body.filter((m) => m.batch && !m.superseded).length, 1)
  // So does a round whose result cannot be brought in.
  act = (dir) => fs.writeFileSync(path.join(dir, 'example.test.js'), 'export {}\n')
  await comment([{ text: 'Ja vielä' }])
  assert.match(chat.body.at(-1).text, /Tuonti ei onnistunut/)
  assert.equal(chat.body.filter((m) => m.batch && !m.superseded).length, 1)
})

test('a conversation is removed for good only after what goes with it was shown and confirmed, never while work runs in it, and nothing else is touched', async (t) => {
  let release, started
  const { run, file, p, db, home } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      started()
      await new Promise((done) => (release = done))
      fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
      return { ok: true, stopped: '', summary: 'Muutin luvun.' }
    },
  })
  const ids = async () => (await run('list')).chats.map((c) => c.id).sort()
  let a = await run('new'),
    b = await run('new')
  a = await run('rename', { id: a.id, rev: a.rev, title: 'Kokeilu' })
  // While work runs in the conversation it stays.
  const up = new Promise((done) => (started = done))
  b = await run('delegate', { id: b.id, rev: b.rev, model: 'vm-fable', text: 'Vaihda luku', background: true })
  await up
  const held = await run('erase', { id: b.id, rev: b.rev }).catch((e) => e)
  release()
  assert.match(held.message || '', /Vastaus on kesken/)
  for (let i = 0; i < 200 && (b = await run('get', { id: b.id })).busy; i++) await new Promise((r) => setTimeout(r, 5))
  // First what would go: the name, how much was said and what waits unsaved. Nothing is removed yet.
  const seen = await run('erase', { id: b.id, rev: b.rev })
  assert.deepEqual([seen.title, seen.messages, seen.open, seen.removed], ['Vaihda luku', 3, 1, undefined])
  assert.deepEqual(await ids(), [a.id, b.id].sort())
  await assert.rejects(run('erase', { id: b.id, rev: b.rev, confirm: 'muu' }), /Keskustelu muuttui/)
  // A conversation that changed after it was shown is shown again.
  await assert.rejects(run('erase', { id: a.id, rev: a.rev, confirm: seen.token }), /Keskustelu muuttui/)
  const stale = await run('erase', { id: a.id, rev: a.rev })
  a = await run('rename', { id: a.id, rev: a.rev, title: 'Kokeilu 2' })
  await assert.rejects(run('erase', { id: a.id, rev: a.rev, confirm: stale.token }), /Keskustelu muuttui/)
  assert.deepEqual(await ids(), [a.id, b.id].sort())
  // The confirmed one goes, with its unsaved proposal. The other conversation and the project stay.
  // The copy Fxtive made for the work is shown as going too, and goes with its remembered start. A folder the person named stays.
  const beside = () => fs.readdirSync(home).filter((n) => n !== 'project').sort()
  fs.mkdirSync(path.join(home, 'oma'))
  assert.deepEqual([seen.copies, beside().length], [1, 3])
  assert.deepEqual([seen.removes, seen.keeps], [['Keskustelu ja sen 3 viestiä, pysyvästi', 'Tallentamaton muutosehdotus: 1 tiedosto (example.js)', 'Työkopio projektin vierestä'], ['Projektin tiedostot: niihin ei kosketa']])
  assert.deepEqual(await run('erase', { id: b.id, rev: b.rev, confirm: seen.token }), { removed: true })
  assert.deepEqual(beside(), ['oma'])
  assert.deepEqual(await ids(), [a.id])
  await assert.rejects(run('get', { id: b.id }))
  assert.equal(db.get(p, a.id).title, 'Kokeilu 2')
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  const plain = setup(t)
  await assert.rejects(plain.run('erase', {}), /estetty/)
})

test('waiting tasks run one after another on one confirmed start: each result waits in its own conversation, nothing is saved, and a cap, a failure, a stop or a nearly spent subscription ends the run', async (t) => {
  const hour = 3600000
  const log = [],
    seen = []
  let act = () => {},
    started
  const { run, file, p, db } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    meter: { read: () => log, add: (e) => log.push(e) },
    work: async (model, prompt, dir, limits, signal) => {
      seen.push(prompt)
      started?.()
      await act(dir, signal)
      fs.writeFileSync(path.join(dir, 'made' + seen.length + '.js'), 'export const n = ' + seen.length + '\n')
      return { ok: true, stopped: '', summary: 'Tehty.' }
    },
  })
  // A task that waits for work: a conversation whose accepted criteria are not yet worked on.
  const task = async (id) => {
    const chat = await run('new')
    const c = db.get(p, chat.id)
    c.body.push({ role: 'note', model: 'manual', text: 'Tehtävän kriteerit: ' + id + '/C-1', at: Date.now(), scope: [id + '/C-1'] })
    db.save(c)
    return chat.id
  }
  const ended = async () => {
    let v
    for (let i = 0; i < 400 && (v = await run('series')).run?.active; i++) await new Promise((r) => setTimeout(r, 5))
    return v
  }
  const open = async (id) => (await run('get', { id })).body.filter((m) => m.batch && !m.batch.applied).length
  const a = await task('REQ-1'),
    b = await task('REQ-2'),
    c = await task('REQ-3')
  let view = await run('series')
  assert.deepEqual([view.queue.map((q) => q.chat).sort(), view.run], [[a, b, c].sort(), undefined])
  assert.deepEqual(view.queue.find((q) => q.chat === b).ids, ['REQ-2'])
  // Only the list that was shown starts, only in the virtual machine and never past ten tasks.
  await assert.rejects(run('series', { model: 'vm-fable', confirm: 'muu' }), /Tehtävälista muuttui/)
  await assert.rejects(run('series', { model: 'manual', confirm: view.token }), /virtuaalikone/)
  await assert.rejects(run('series', { model: 'vm-fable', confirm: view.token, max: 11 }), /enintään 10/)
  assert.equal(seen.length, 0)
  // The cap of this start ends the run with the rest still waiting.
  const first = await run('series', { model: 'vm-fable', confirm: view.token, max: 2 })
  assert.equal(first.run.active, true)
  await assert.rejects(run('series', { model: 'vm-fable', confirm: view.token }), /Ajo on jo käynnissä/)
  view = await ended()
  assert.deepEqual([seen.length, view.run.done.map((d) => d.ok), view.queue.length], [2, [true, true], 1])
  assert.match(view.run.stopped, /Katto täyttyi: 2 tehtävää/)
  assert.match(seen[0], /Toteuta hyväksytyt vaatimukset REQ-\d\./)
  // Every result waits as a proposal in its own conversation. The project is as it was.
  for (const d of view.run.done) assert.equal(await open(d.chat), 1)
  assert.deepEqual([fs.readFileSync(file, 'utf8'), fs.readdirSync(p.root)], ['const number = 42', ['example.js']])
  // The next start takes what is left and says when nothing waits any more.
  await run('series', { model: 'vm-fable', confirm: view.token })
  view = await ended()
  assert.deepEqual([seen.length, view.queue.length, view.run.done.length], [3, 0, 1])
  assert.match(view.run.stopped, /Kaikki odottavat tehtävät on annettu/)
  // A task that fails ends the run: the ones after it are not started.
  const d = await task('REQ-4'),
    e = await task('REQ-5')
  act = () => {
    throw Error('VM ei vastaa')
  }
  view = await run('series')
  await run('series', { model: 'vm-fable', confirm: view.token })
  view = await ended()
  assert.deepEqual([seen.length, view.run.done.map((x) => x.ok), view.queue.length], [4, [false], 2])
  assert.match(view.run.stopped, /Pysähtyi tehtävään .*VM ei vastaa/)
  // A stop ends the task that runs, brings nothing in and starts nothing more.
  let release
  act = () => new Promise((done) => (release = done))
  const up = new Promise((done) => (started = done))
  await run('series', { model: 'vm-fable', confirm: view.token })
  await up
  assert.equal((await run('series', { stop: true })).run.active, true)
  release()
  view = await ended()
  assert.deepEqual([seen.length, view.run.done.map((x) => x.ok), view.queue.length], [5, [false], 2])
  assert.match(view.run.stopped, /Pysäytit ajon/)
  assert.equal((await open(d)) + (await open(e)), 0)
  // The subscription's own latest report decides before every task: five hours 80 % or the week 90 % used starts nothing.
  act = () => {}
  started = undefined
  const told = (five, week) => log.push({ at: Date.now(), provider: 'claude', probe: true, reported: { status: 'allowed', five: { used: five, resets: Date.now() + hour }, week: { used: week, resets: Date.now() + 100 * hour } } })
  for (const [five, week, words] of [[0.8, 0.1, /viiden tunnin rajasta on käytetty 80 %/], [0.1, 0.9, /viikon rajasta on käytetty 90 %/]]) {
    told(five, week)
    await run('series', { model: 'vm-fable', confirm: view.token })
    view = await ended()
    assert.deepEqual([seen.length, view.run.done.length], [5, 0])
    assert.match(view.run.stopped, words)
  }
  told(0.79, 0.89)
  await run('series', { model: 'vm-fable', confirm: view.token, max: 1 })
  view = await ended()
  assert.deepEqual([seen.length, view.run.done.map((x) => x.ok)], [6, [true]])
  // Without agent work there is nothing to run in a row.
  const plain = setup(t, { history: true, edit: true, models: ['manual', 'vm-fable'] })
  await assert.rejects(plain.run('series'), /estetty/)
})

test('a message goes straight to the isolated worker, which reads the project itself: an answer leaves no copy behind, a change comes back as a proposal, and nothing is attached', async (t) => {
  const seen = []
  let act = () => {}
  const { run, file, home, db, p } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      seen.push({ prompt, dir, had: fs.readdirSync(dir).sort() })
      act(dir)
      return { ok: true, stopped: '', summary: 'Luku on 42.' }
    },
  })
  const copies = () => fs.readdirSync(home).filter((n) => n !== 'project').sort()
  let chat = await run('new')
  const say = async (text, extra = {}) => (chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text, talk: true, ...extra }))
  // A question: the worker gets the whole project to read and the message as it was written. Its answer is the reply.
  await say('Mikä luku tiedostossa on?')
  assert.deepEqual([seen[0].had, chat.body.at(-1).role, chat.body.at(-1).text, chat.body.some((m) => m.batch)], [['example.js'], 'assistant', 'Luku on 42.', false])
  assert.match(seen[0].prompt, /If it only asks or discusses, change no file[\s\S]*Message:\nMikä luku tiedostossa on\?$/)
  assert.match(seen[0].prompt, /Do not tell the person where or how to open the result: Fxtive shows them a link for trying a change before it is saved\./)
  assert.doesNotMatch(seen[0].prompt, /Earlier in the conversation/)
  // Without a named requirement a test file is refused on the way back, so the worker is told not to write one.
  assert.match(seen[0].prompt, /write its tests first, in a new test file, and add that file to "node" in fxtive\.tests\.json/)
  // It also says in its own words what the change is for, as data beside the work and with no identifier of its own.
  assert.match(seen[0].prompt, /write fxtive-draft\.json here as \{"requirement": .*"tests": \["path\/of\/test\/file#exact test name"\]\}\]\}.*Give no identifier\./)
  assert.match(seen[0].prompt, /must fail before your change and pass after it/)
  assert.doesNotMatch(seen[0].prompt, /Start the name of each test you add/)
  assert.deepEqual([chat.body.find((m) => m.role === 'user').files, chat.used], [[], 1])
  // The conversation is named after its first message, as with any other model, so it can be found again.
  assert.deepEqual([chat.title, db.get(p, chat.id).title], ['Mikä luku tiedostossa on?', 'Mikä luku tiedostossa on?'])
  // Nothing changed, so the copy has done its work and is gone with its remembered start.
  assert.deepEqual(copies(), [])
  // The next message carries what was said before, shortened, so the worker can follow the conversation.
  act = (dir) => fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 43')
  await say('Nosta sitä yhdellä. ' + 'x'.repeat(900))
  assert.match(seen[1].prompt, /Earlier in the conversation:\nPerson: Mikä luku tiedostossa on\?\nAssistant: Luku on 42\.\n\nMessage:\nNosta sitä yhdellä\./)
  assert.equal(chat.title, 'Mikä luku tiedostossa on?')
  // A change is a proposal like any other: the project is as it was, and the copy stays for trying and review.
  const open = chat.body.filter((m) => m.batch)
  assert.deepEqual([open.length, open[0].batch.changes.map((f) => f.name), fs.readFileSync(file, 'utf8'), copies().length], [1, ['example.js'], 'const number = 42', 2])
  // A long message of an earlier turn is cut, and only the latest turns are carried.
  act = () => {}
  chat = await run('quota', { id: chat.id, rev: chat.rev, amount: 8 })
  for (let i = 0; i < 4; i++) await say('Kysymys ' + i)
  const told = seen.at(-1).prompt.split('Earlier in the conversation:\n')[1].split('\n\nMessage:')[0].split('\n')
  assert.deepEqual([told.length, told.every((l) => l.length <= 620), told.some((l) => l.includes('Mikä luku'))], [6, true, false])
  const cut = seen[2].prompt.split('Earlier in the conversation:\n')[1].split('\n\nMessage:')[0].split('\n').find((l) => l.includes('Nosta sitä'))
  assert.equal(cut.length, 'Person: '.length + 600)
  // The plain choice cannot be combined with named requirements or a review round, and is nothing but true or false.
  await assert.rejects(say('x', { changes: ['R-1'] }), /Tuntematon valinta/)
  await assert.rejects(say('x', { talk: 'kyllä' }), /Tuntematon valinta/)
  await assert.rejects(run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', talk: true, comments: [{ text: 'x' }] }), /Tuntematon valinta/)
  // A copy the person named is theirs and is never removed.
  await say('Vielä yksi kysymys', { dir: path.join(home, 'oma') })
  assert.ok(copies().includes('oma'))
})

test('the copy Fxtive made for a worker is removed once everything from it is saved, and a copy the person named is left alone', async (t) => {
  const { run, file, home } = setup(t, {
    history: true,
    edit: true,
    allowNode: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      fs.writeFileSync(path.join(dir, 'example.js'), 'const number = ' + prompt.match(/luvuksi (\d+)/)[1])
      return { ok: true, stopped: '', summary: 'Vaihdoin luvun.' }
    },
  })
  fs.mkdirSync(path.join(home, 'project', 'tests'))
  fs.writeFileSync(path.join(home, 'project', 'tests', 'ok.test.mjs'), "import { test } from 'node:test'\ntest('ok', () => {})\n")
  fs.writeFileSync(path.join(home, 'project', 'fxtive.tests.json'), JSON.stringify({ schema: 1, node: ['tests/ok.test.mjs'], minTests: 1 }))
  const beside = () => fs.readdirSync(home).filter((n) => n !== 'project').sort()
  let chat = await run('new')
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luvuksi 7', talk: true })
  assert.equal(beside().length, 2)
  // Looking at what would be saved removes nothing.
  const seen = await run('land', { id: chat.id })
  assert.equal(beside().length, 2)
  const done = await run('land', { id: chat.id, confirm: seen.token })
  assert.deepEqual([done.applied.length, done.stopped, done.cleared, fs.readFileSync(file, 'utf8'), beside()], [1, undefined, 1, 'const number = 7', []])
  // A folder the person chose for the work is theirs, also after the save.
  chat = await run('new')
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luvuksi 8', talk: true, dir: path.join(home, 'project-tyo-oma') })
  const own = await run('land', { id: chat.id, confirm: (await run('land', { id: chat.id })).token })
  assert.deepEqual([own.applied.length, own.cleared, fs.readFileSync(file, 'utf8'), beside().includes('project-tyo-oma')], [1, undefined, 'const number = 8', true])
})

test('a conversation left with the placeholder name is shown by its first message, in the list and when opened, without being rewritten', async (t) => {
  const { run, p, db } = setup(t, { history: true })
  const old = db.create(p, 'Uusi keskustelu', [{ role: 'user', model: 'manual', text: '  Haluaisin nähdä vettä\nja muuta ' + 'x'.repeat(80), at: 1 }])
  const named = db.create(p, 'Oma nimi', [{ role: 'user', model: 'manual', text: 'Jotain muuta', at: 1 }])
  const empty = await run('new')
  const titles = Object.fromEntries((await run('list')).chats.map((c) => [c.id, c.title]))
  assert.deepEqual([titles[old.id], titles[named.id], titles[empty.id]], ['Haluaisin nähdä vettä', 'Oma nimi', 'Uusi keskustelu'])
  assert.deepEqual([(await run('get', { id: old.id })).title, (await run('get', { id: empty.id })).title], ['Haluaisin nähdä vettä', 'Uusi keskustelu'])
  assert.equal(db.get(p, old.id).title, 'Uusi keskustelu')
  // Only the person's own first message names it: a conversation that starts with something brought in keeps its name.
  const brought = db.create(p, 'Uusi keskustelu', [{ role: 'assistant', model: 'työkopio', text: 'Muutosjoukko työkopiosta', at: 1 }])
  assert.deepEqual([(await run('get', { id: brought.id })).title, (await run('list')).chats.find((c) => c.id === brought.id).title], ['Uusi keskustelu', 'Uusi keskustelu'])
  // A long first line is cut like a name given at the start.
  const long = db.create(p, 'Uusi keskustelu', [{ role: 'user', model: 'manual', text: 'y'.repeat(90), at: 1 }])
  assert.equal((await run('get', { id: long.id })).title.length, 60)
})

test('a new piece of work does not start silently beside unsaved work of another conversation: the person is told it would not see that work, and decides', async (t) => {
  const seen = []
  const { run } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      seen.push(dir)
      if (/Vaihda/.test(prompt)) fs.writeFileSync(path.join(dir, 'example.js'), 'const number = ' + (50 + seen.length))
      return { ok: true, stopped: '', summary: 'Valmis.' }
    },
  })
  const say = async (chat, text, extra = {}) => run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text, talk: true, ...extra })
  let first = await run('new')
  first = await say(first, 'Vaihda luku ensimmäisen kerran')
  assert.ok(first.body.some((m) => m.batch))
  // Another conversation: the unsaved change is named, and no worker is started and no call is spent.
  let second = await run('new')
  await assert.rejects(say(second, 'Vaihda luku toisin'), /Keskustelussa "Vaihda luku ensimmäisen kerran" on tallentamaton muutos\. Uusi työ alkaisi projektin tallennetusta tilasta eikä näkisi sitä\./)
  assert.deepEqual([seen.length, (await run('get', { id: second.id })).body.length], [1, 0])
  await assert.rejects(say(second, 'x', { apart: 'kyllä' }), /Tuntematon valinta/)
  // The person may start it anyway, knowingly.
  second = await say(second, 'Vaihda luku toisin', { apart: true })
  assert.deepEqual([seen.length, second.body.some((m) => m.batch)], [2, true])
  // A third one names both, and an archived or removed conversation no longer counts.
  let third = await run('new')
  await assert.rejects(say(third, 'Kysymys'), /Keskusteluissa "Vaihda luku toisin" ja "Vaihda luku ensimmäisen kerran" on tallentamaton muutos/)
  first = await run('get', { id: first.id })
  await run('archive', { id: first.id, rev: first.rev })
  second = await run('get', { id: second.id })
  await run('erase', { id: second.id, rev: second.rev, confirm: (await run('erase', { id: second.id, rev: second.rev })).token })
  third = await say(third, 'Kysymys').catch((e) => e)
  assert.equal(third.body?.at(-1).text, 'Valmis.', third.message)
})

test('new work can continue on top of the unsaved change of another conversation: its proposal then holds both, and saving it settles the other one', async (t) => {
  const seen = []
  const { run, file, home } = setup(t, {
    history: true,
    edit: true,
    allowNode: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      seen.push({ dir, number: fs.readFileSync(path.join(dir, 'example.js'), 'utf8') })
      const to = /luvuksi (\d+)/.exec(prompt.split('Original task:')[0])
      if (to) fs.writeFileSync(path.join(dir, 'example.js'), 'const number = ' + to[1])
      const add = /Lisää tiedosto (\w+)/.exec(prompt)
      if (add) fs.writeFileSync(path.join(dir, add[1] + '.js'), 'export const x = 1\n')
      return { ok: true, stopped: '', summary: 'Valmis.' }
    },
  })
  fs.mkdirSync(path.join(home, 'project', 'tests'))
  fs.writeFileSync(path.join(home, 'project', 'tests', 'ok.test.mjs'), "import { test } from 'node:test'\ntest('ok', () => {})\n")
  fs.writeFileSync(path.join(home, 'project', 'fxtive.tests.json'), JSON.stringify({ schema: 1, node: ['tests/ok.test.mjs'], minTests: 1 }))
  const beside = () => fs.readdirSync(home).filter((n) => n !== 'project').sort()
  const say = async (chat, text, extra = {}) => run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text, talk: true, ...extra })
  let a = await run('new')
  a = await say(a, 'Vaihda luvuksi 7')
  const first = a.body.find((m) => m.batch).batch.id
  // The new conversation starts from the project as it would be with that change, and says so.
  let b = await run('new')
  for (const bad of [{ onto: 'ei-ole' }, { onto: b.id }, { onto: 7 }]) await assert.rejects(say(b, 'x', bad), /Valitse keskustelu, jossa on tallentamaton agentin muutos|Tuntematon valinta/, JSON.stringify(bad))
  await assert.rejects(run('delegate', { id: b.id, rev: b.rev, model: 'vm-fable', text: 'x', onto: a.id }), /Tuntematon valinta/)
  b = await say(b, 'Lisää tiedosto extra', { onto: a.id })
  assert.equal(seen.at(-1).number, 'const number = 7')
  assert.match(b.body.find((m) => m.role === 'note').text, /Tämä työ jatkaa keskustelun "Vaihda luvuksi 7" tallentamattoman muutoksen päältä\. Ehdotus sisältää myös sen muutokset/)
  // Its proposal is an ordinary one against the saved project, with the other change in it.
  const open = b.body.filter((m) => m.batch && !m.superseded)
  assert.deepEqual([open.flatMap((m) => m.batch.changes.map((f) => f.name)).sort(), fs.readFileSync(file, 'utf8')], [['example.js', 'extra.js'], 'const number = 42'])
  // Saved: both changes are in the project, and the first conversation's proposal is marked as saved from here, with nothing of it left beside the project.
  const done = await run('land', { id: b.id, confirm: (await run('land', { id: b.id })).token })
  assert.deepEqual([done.stopped, done.absorbed, fs.readFileSync(file, 'utf8'), fs.existsSync(path.join(home, 'project', 'extra.js')), beside()], [undefined, ['Vaihda luvuksi 7'], 'const number = 7', true, []])
  a = await run('get', { id: a.id })
  assert.deepEqual([a.body.filter((m) => m.batch && !m.batch.applied && !m.superseded).length, /Tämä muutos tallennettiin keskustelusta "Lisää tiedosto extra"/.test(a.body.at(-1).text)], [0, true])
  // A conversation that moved on after the other one started keeps its newer proposal: only what was taken along is settled.
  let c = await run('new')
  c = await say(c, 'Vaihda luvuksi 8')
  let d = await run('new')
  d = await say(d, 'Lisää tiedosto more', { onto: c.id })
  c = await run('delegate', { id: c.id, rev: c.rev, model: 'vm-fable', comments: [{ text: 'Vaihda luvuksi 9' }] })
  const later = await run('land', { id: d.id, confirm: (await run('land', { id: d.id })).token })
  assert.deepEqual([later.stopped, later.absorbed, fs.readFileSync(file, 'utf8')], [undefined, undefined, 'const number = 8'])
  c = await run('get', { id: c.id })
  assert.equal(c.body.filter((m) => m.batch && !m.batch.applied && !m.superseded).length, 1)
  assert.ok(first)
})

test('what waits for review is given as a person reads a pull request: the worker\'s description, then every file with its changed lines against the saved project', async (t) => {
  const { run, file } = setup(t, {
    history: true,
    edit: true,
    allowNode: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7\nconst other = 1\n')
      fs.writeFileSync(path.join(dir, 'uusi.js'), 'export const uusi = true\n')
      return { ok: true, stopped: '', summary: 'Luku on nyt 7.\n\n## Mitä muuttui\n- example.js: luku vaihdettu' }
    },
  })
  let chat = await run('new')
  await assert.rejects(run('changes', { id: chat.id }), /ei ole avoimia muutosjoukkoja/)
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', talk: true })
  const seen = await run('changes', { id: chat.id })
  assert.deepEqual(seen.summary, ['Luku on nyt 7.\n\n## Mitä muuttui\n- example.js: luku vaihdettu'])
  assert.deepEqual(seen.files.map((f) => [f.name, f.how, f.added, f.removed]), [['example.js', 'muuttuu', 2, 1], ['uusi.js', 'uusi tiedosto', 1, 0]])
  assert.deepEqual(seen.files[0].rows.map((r) => [r.kind, r.text]), [['hunk', '@@ rivi 1 @@'], ['minus', 'const number = 42'], ['plus', 'const number = 7'], ['plus', 'const other = 1']])
  // The same as lines for an interface that only prints: the description, the files, then each file's lines.
  assert.deepEqual(seen.lines, ['Luku on nyt 7.', '', '## Mitä muuttui', '- example.js: luku vaihdettu', '', 'Muuttuvat tiedostot: 2', '  example.js · muuttuu  +2 −1', '  uusi.js · uusi tiedosto  +1 −0', '', 'example.js · muuttuu', '@@ rivi 1 @@', '-const number = 42', '+const number = 7', '+const other = 1', '', 'uusi.js · uusi tiedosto', '@@ rivi 1 @@', '+export const uusi = true'])
  // A file of the open change can be read as it would be, also one that is not in the project yet. The saved one stays what it is.
  assert.deepEqual([(await run('read', { id: chat.id, name: 'uusi.js', proposed: true })).text, (await run('read', { id: chat.id, name: 'example.js', proposed: true })).text, (await run('read', { name: 'example.js' })).text], ['export const uusi = true\n', 'const number = 7\nconst other = 1\n', 'const number = 42'])
  await assert.rejects(run('read', { id: chat.id, name: 'muu.js', proposed: true }), /ei ole tämän keskustelun avoimessa muutoksessa/)
  await assert.rejects(run('read', { name: 'uusi.js' }))
  // Looking changes nothing.
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 42')
  assert.equal((await run('get', { id: chat.id })).rev, chat.rev)
})
test('a change that waits for review although the project already holds it is closed as saved elsewhere, said once, and its copy removed; one that is only partly there stays open', async (t) => {
  const { run, file, home } = setup(t, {
    history: true,
    edit: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
      fs.writeFileSync(path.join(dir, 'uusi.js'), 'export const uusi = true\n')
      return { ok: true, stopped: '', summary: 'Vaihdoin luvun.' }
    },
  })
  const beside = () => fs.readdirSync(home).filter((n) => n !== 'project')
  let chat = await run('new')
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', talk: true })
  const open = (c) => c.body.filter((m) => m.batch && !m.batch.applied && !m.superseded).length
  // Half of it arriving is not the change: it still waits.
  fs.writeFileSync(file, 'const number = 7')
  chat = await run('get', { id: chat.id })
  assert.deepEqual([open(chat), beside().length > 0, (await run('home')).waiting.length], [1, true, 1])
  // The whole of it is there, as after a merged pull request and a fetched main line: nothing is left to review here.
  fs.writeFileSync(path.join(path.dirname(file), 'uusi.js'), 'export const uusi = true\n')
  chat = await run('get', { id: chat.id })
  assert.equal((await run('home')).waiting.length, 0)
  const old = chat.body.find((m) => m.batch)
  assert.deepEqual([open(chat), old.superseded, old.merged, beside(), chat.body.filter((m) => m.merged && m.role === 'note').map((m) => m.text)], [0, true, true, [], ['Tämä muutos on jo projektissa: 2 tiedostoa vastaavat ehdotusta, esimerkiksi koska pull request yhdistettiin ja päähaara haettiin. Muutos merkittiin tallennetuksi, eikä sitä tarvitse enää katselmoida täällä.']])
  // Said once, and the project is what it was.
  assert.equal((await run('get', { id: chat.id })).body.length, chat.body.length)
  assert.equal(fs.readFileSync(file, 'utf8'), 'const number = 7')
  await assert.rejects(run('land', { id: chat.id }), /ei ole avoimia muutosjoukkoja/)
})
test('an agent change the person does not want is thrown away without removing the conversation, after a look at what goes, and a project without tests says what to do instead of only stopping', async (t) => {
  const { run, file, home } = setup(t, {
    history: true,
    edit: true,
    allowNode: true,
    models: ['manual', 'vm-fable'],
    work: async (model, prompt, dir) => {
      fs.writeFileSync(path.join(dir, 'example.js'), 'const number = 7')
      return { ok: true, stopped: '', summary: 'Vaihdoin luvun.' }
    },
  })
  const beside = () => fs.readdirSync(home).filter((n) => n !== 'project').sort()
  let chat = await run('new')
  await assert.rejects(run('discard', { id: chat.id }), /ei ole avoimia muutosjoukkoja/)
  chat = await run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: 'Vaihda luku', talk: true })
  // Without a single test nothing can be shown to work, and the stop says how to go on.
  const stuck = await run('land', { id: chat.id, confirm: (await run('land', { id: chat.id })).token })
  assert.deepEqual([stuck.applied, /^Projektissa ei ole yhtään ajettavaa testiä.*Pyydä tässä keskustelussa testi tälle muutokselle/.test(stuck.stopped)], [[], true])
  // The ways on are given as steps an interface can offer as they are: the request to the agent is written out, so nobody has to type it.
  assert.deepEqual((stuck.ways || []).map((n) => [n.do, n.label]), [['comment', 'Pyydä agentilta testi'], ['discard', 'Hylkää muutos']])
  assert.match(stuck.ways[0].text, /^Projektissa ei ole yhtään ajettavaa testiä.*Lisää tälle muutokselle ajettava testi/)
  // First what would go. Nothing is thrown away yet.
  const seen = await run('discard', { id: chat.id })
  assert.deepEqual([seen.files, seen.copies, beside().length], [['example.js'], 1, 2])
  // Nothing was pushed, so only putting the conversation away is offered, and it is not done unless asked.
  assert.deepEqual(seen.options, [{ key: 'archive', on: true, label: 'Siirrä keskustelu arkistoon' }])
  // Said in so many words, so nobody has to guess: what goes, and what does not.
  assert.deepEqual([seen.removes, seen.keeps], [['Tallentamaton muutosehdotus: 1 tiedosto (example.js)', 'Työkopio projektin vierestä'], ['Projektin tiedostot: niihin ei kosketa', 'Keskustelu ja sen viestit']])
  await assert.rejects(run('discard', { id: chat.id, confirm: 'muu' }), /Muutosjoukot muuttuivat/)
  // Thrown away: the proposal is closed and marked so, its copy is gone, and the project and the conversation are as they were.
  chat = await run('discard', { id: chat.id, confirm: seen.token })
  const old = chat.body.find((m) => m.batch)
  assert.deepEqual([old.superseded, old.discarded, beside(), fs.readFileSync(file, 'utf8'), chat.body.at(-1).text], [true, true, [], 'const number = 42', 'Hylkäsit muutoksen: 1 tiedosto. Projektiin ei tallennettu mitään, ja keskustelu jäi talteen.'])
  assert.equal(chat.body.some((m) => m.role === 'user' && m.text === 'Vaihda luku'), true)
  assert.equal(chat.archived, 0)
  await assert.rejects(run('discard', { id: chat.id }), /ei ole avoimia muutosjoukkoja/)
  await assert.rejects(run('land', { id: chat.id }), /ei ole avoimia muutosjoukkoja/)
  const plain = setup(t, { history: true })
  await assert.rejects(plain.run('discard', {}), /estetty/)
})
