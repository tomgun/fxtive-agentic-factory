import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { project } from '../project.mjs'
import { store } from '../store.mjs'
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
  return { run, file, home, p, engine }
}
test('commands default to local project reads without storage', async (t) => {
  const { run, engine } = setup(t)
  assert.deepEqual((await run('init')).operations, [
    'init',
    'list',
    'read',
    'profile',
    'context',
    'verify',
  ])
  assert.deepEqual((await run('list')).files, ['example.js'])
  assert.equal((await run('context', { text: 'example.js' })).picks[0].name, 'example.js')
  for (const op of ['auth', 'apply', 'new', 'shell', 'send'])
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
