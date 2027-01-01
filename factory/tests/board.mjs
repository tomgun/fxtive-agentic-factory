import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { trustStore } from '../ledger.mjs'
import { project } from '../project.mjs'
import { store as chats } from '../store.mjs'
import { createEngine } from '../commands.mjs'
import { snapshot } from '../verify.mjs'

const register = {
  schema: 1,
  project: 'retki',
  requirements: [
    { id: 'R-1', text: 'Kartta näyttää reitin.', criteria: [{ id: 'C-1', text: 'Reitti piirtyy.', checks: [] }, { id: 'C-2', text: 'Reitin pituus näkyy.', checks: [] }] },
    { id: 'R-2', text: 'Reppu painaa.', criteria: [{ id: 'C-1', text: 'Paino lasketaan.', checks: [] }] },
  ],
}
test('a requirement that waits is put in the queue from the board without opening a conversation, and taken back, and the board only arranges: the project and its approvals stay as they were', async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fx-board-')))
  const dir = path.join(home, 'retki')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'fxtive.requirements.json'), JSON.stringify(register))
  const p = project(dir),
    db = chats(':memory:')
  const trust = trustStore(path.join(home, '.fxtive', 'trust'))
  const engine = createEngine({ projects: [p], db, edit: true, trust, models: ['manual', 'vm-fable'], work: async () => ({ ok: true, stopped: '', summary: 'Valmis.' }) })
  const bare = createEngine({ projects: [p], db })
  t.after(async () => {
    await engine.close()
    await bare.close()
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  await assert.rejects(bare.execute({ v: 1, project: p.id, op: 'board' }), /estetty/)
  await run('baseline', { confirm: (await run('baseline')).token, reason: 'alku' })
  const before = { digest: snapshot(p).digest, trust: fs.readFileSync(path.join(home, '.fxtive', 'trust', p.id + '.json'), 'utf8') }
  const col = (b, id) => b.columns.find((x) => x.id === id).cards
  let b = await run('board')
  assert.deepEqual([col(b, 'todo').map((x) => [x.key, x.open]), col(b, 'queued'), b.can], [[['R-1', 2], ['R-2', 1]], [], { queue: true, start: true }])
  // Into the queue: a task is made for exactly the criteria that are not shown yet, named after the requirement.
  b = await run('board', { queue: 'R-1' })
  const card = col(b, 'queued')[0]
  assert.deepEqual([col(b, 'todo').map((x) => x.key), col(b, 'queued').map((x) => [x.key, x.ids, x.title])], [['R-2'], [['R-1', ['R-1'], 'Kartta näyttää reitin.']]])
  const made = await run('get', { id: card.chat })
  assert.deepEqual([made.title, made.body.map((m) => m.scope)], ['R-1 · Kartta näyttää reitin.', [['R-1/C-1', 'R-1/C-2']]])
  // Only a card that is not started can be queued: not one that is queued already, and nothing that is not on the board.
  for (const bad of ['R-1', 'R-9', '', 7]) await assert.rejects(run('board', { queue: bad }), /Valitse kortti sarakkeesta Aloittamatta/, String(bad))
  // It is the same waiting task that the run of tasks takes, in the order it was queued.
  b = await run('board', { queue: 'R-2' })
  assert.deepEqual([(await run('series')).queue.map((q) => q.ids), col(b, 'queued').map((x) => x.key)], [[['R-1'], ['R-2']], ['R-1', 'R-2']])
  // Only a task that waits in the queue can be taken back.
  await assert.rejects(run('board', { unqueue: 'ei-ole' }), /Valitse kortti sarakkeesta Jonossa/)
  // Taken back: the task is put away, not removed, and the requirement waits again.
  b = await run('board', { unqueue: card.chat })
  assert.deepEqual([col(b, 'todo').map((x) => x.key), col(b, 'queued').map((x) => x.key), (await run('get', { id: card.chat }).catch(() => ({}))).archived], [['R-1'], ['R-2'], 1])
  // Arranging changed nothing that is trusted.
  assert.deepEqual({ digest: snapshot(p).digest, trust: fs.readFileSync(path.join(home, '.fxtive', 'trust', p.id + '.json'), 'utf8') }, before)
})
