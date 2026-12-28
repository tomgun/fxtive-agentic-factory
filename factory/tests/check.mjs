import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { project, list, read, change, apply } from '../project.mjs'
import { prepare } from '../chat.mjs'
import { store } from '../store.mjs'
const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx-spec-'))
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
const p = project(dir),
  filename = path.join(dir, 'sample.ts')
fs.writeFileSync(filename, 'one\ntwo\nthree\n')
const a = { model: 'fable', files: [], text: 'review', mode: 'talk' }
const c = {
  id: 'a',
  rev: 0,
  body: Array.from({ length: 10 }, (_, i) => ({ role: 'user', text: 'turn' + i })),
}
test('small budget omits old messages, selects lines', () => {
  const r = prepare(p, c, { ...a, files: [{ name: 'sample.ts', start: 2, end: 2 }] })
  assert.equal(r.sent, 4)
  assert(!r.prompt.includes('turn5'))
  assert(!r.prompt.includes('three'))
  assert(r.prompt.includes('two'))
  assert.throws(() => prepare(p, c, { ...a, text: '€'.repeat(5000) }))
  assert.throws(() => prepare(p, c, { ...a, files: [{ name: 'sample.ts', start: 2, end: 5 }] }))
})
test('pins, notes, no automatic code replay', () => {
  const chat = {
    ...c,
    body: [
      { role: 'note', pinned: true, text: 'policy' },
      { role: 'note', text: 'private' },
      { role: 'assistant', model: 'fable', patch: {}, text: 'plan~~~fxtive old code' },
    ],
  }
  const r = prepare(p, chat, a)
  assert(!r.prompt.includes('private'))
  assert(!r.prompt.includes('old code'))
  assert(r.prompt.includes('policy'))
  assert(!prepare(p, chat, { ...a, history: 'none' }).prompt.includes('policy'))
  assert(!prepare(p, chat, { ...a, history: 'pinned' }).prompt.includes('plan'))
})
test('context changes invalidate consent', () => {
  const files = [{ name: 'sample.ts', start: 1, end: 1 }]
  const r = prepare(p, c, { ...a, files })
  fs.appendFileSync(filename, 'four')
  assert.notEqual(prepare(p, c, { ...a, files }).digest, r.digest)
  assert.notEqual(prepare(p, c, { ...a, files, model: 'claude' }).digest, r.digest)
})
test('ignore private paths, traversal, links and control workspace', () => {
  for (const n of ['.env.md', 'secrets.json', 'token.txt'])
    fs.writeFileSync(path.join(dir, n), 'private')
  fs.symlinkSync(filename, path.join(dir, 'alias.ts'))
  assert.deepEqual(list(p).files, ['sample.ts'])
  for (const n of ['.env.md', 'alias.ts', '../x.ts', '/etc/passwd', 'auth.json'])
    assert.throws(() => read(p, n))
  assert.throws(() => project(new URL('../../', import.meta.url).pathname))
})
test('one reviewed replacement, undo and stale rejection', () => {
  const reply =
    '~~~fxtive\n' + JSON.stringify({ file: 'sample.ts', before: 'two', after: '$&' }) + '\n~~~'
  const patch = change(reply, [read(p, 'sample.ts')])
  patch.old = apply(p, patch)
  assert(read(p, 'sample.ts').text.includes('$&'))
  assert.throws(() => apply(p, patch))
  apply(p, patch, true)
  assert.equal(read(p, 'sample.ts').text, patch.old)
  assert.equal(change(reply.replace('two', 'e'), [read(p, 'sample.ts')]), undefined)
})
test('SQLite persists history, isolates projects and rejects stale updates', () => {
  const f = path.join(dir, 'test.sqlite')
  let db = store(f)
  const t = db.create(p, 'Testing'),
    other = db.get(p, t.id)
  t.body.push({ text: 'Haku' })
  db.save(t)
  assert.throws(() => db.save(other))
  db.close()
  db = store(f)
  assert.equal(db.get(p, t.id).quota, 4)
  assert.throws(() => db.get({ id: 'other' }, t.id))
  assert.deepEqual(db.search(p, 'haku'), [t.id])
  db.close()
})

test('switching models shares only pins by default', () => {
  const chat = {
    ...c,
    body: [
      { role: 'note', pinned: true, text: 'pinned rule' },
      { role: 'assistant', model: 'vm-codex', text: 'private discussion' },
    ],
  }
  const r = prepare(p, chat, a)
  assert.equal(r.sent, 0)
  assert(r.prompt.includes('pinned rule'))
  assert(!r.prompt.includes('private discussion'))
  assert(prepare(p, chat, { ...a, history: 'extended' }).prompt.includes('private discussion'))
})
test('a correction request carries the open proposal whole, an accepted one is ordinary history', () => {
  const long = 'Explanation.\n~~~fxtive-proposal\n{"items":"' + 'kohta r '.repeat(900) + 'viimeinen kohta y"}\n~~~'
  const open = { ...c, body: [{ role: 'user', text: 'pyyntö' }, { role: 'assistant', model: 'fable', proposal: {}, text: long }] }
  const ask = { ...a, mode: 'auto', text: 'Korjaa edellistä vaatimusehdotusta: ota mukaan r–y' }
  const r = prepare(p, open, ask)
  assert(r.prompt.includes('viimeinen kohta y'))
  assert.equal(r.prompt.split('viimeinen kohta y').length, 2)
  assert(prepare(p, open, { ...ask, mode: 'req' }).prompt.includes('viimeinen kohta y'))
  // Ordinary talk and a decided proposal stay inside the small history budget.
  assert(!prepare(p, open, { ...ask, mode: 'talk' }).prompt.includes('viimeinen kohta y'))
  assert(!prepare(p, open, { ...ask, history: 'none' }).prompt.includes('viimeinen kohta y'))
  const taken = { ...open, body: [open.body[0], { ...open.body[1], taken: [{ op: 'add', ref: 'R-1' }] }] }
  assert(!prepare(p, taken, ask).prompt.includes('viimeinen kohta y'))
  // Only the newest proposal is the open one.
  const two = { ...open, body: [...open.body, { role: 'user', text: 'korjaa' }, { role: 'assistant', model: 'fable', proposal: {}, text: 'uusi ehdotus' }] }
  assert(!prepare(p, two, ask).prompt.includes('viimeinen kohta y'))
  assert(JSON.parse(prepare(p, two, ask).prompt.slice(prepare(p, two, ask).prompt.indexOf('{"project"'))).proposal.text === 'uusi ehdotus')
})
