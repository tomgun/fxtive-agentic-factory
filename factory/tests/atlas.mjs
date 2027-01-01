import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { createAtlas } from '../atlas.mjs'
import { readSettings } from '../settings.mjs'
import { emptyPlan, valid } from '../plan.mjs'
import { planStore, trustStore } from '../ledger.mjs'
import { project } from '../project.mjs'
import { store as chats } from '../store.mjs'
import { createEngine } from '../commands.mjs'
import { snapshot } from '../verify.mjs'

// Stands in for the map program: it notes how it was started and answers at the address it prints.
const fake = `const fs = require('node:fs'), http = require('node:http')
const args = process.argv.slice(1), at = (flag) => args[args.indexOf(flag) + 1]
const log = (x) => fs.appendFileSync(process.env.FX_FAKE_LOG, JSON.stringify(x) + '\\n')
const focus = args.includes('--focus') ? at('--focus') : null
setTimeout(() => process.exit(0), 30000)
log({ args, cwd: process.cwd(), pid: process.pid, trace: fs.readFileSync(at('--trace'), 'utf8') })
if (focus === 'requirement:KAATUU') { console.error('Virhe: vientitiedostoa ei voi lukea'); process.exit(2) }
else if (focus === 'requirement:HILJAA') setInterval(() => {}, 1000)
else if (focus === 'requirement:VIERAS') { console.log('Software Atlas: http://example.com:8080/avain/'); setInterval(() => {}, 1000) }
else {
  const s = http.createServer((q, r) => r.end('kartta ' + q.url))
  s.listen(0, '127.0.0.1', () => console.log('Software Atlas: http://127.0.0.1:' + s.address().port + '/avain-1_x/\\nTyötila: ' + at('--workspace')))
}
`
const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
const gone = async (pid) => {
  for (let n = 0; n < 40 && alive(pid); n++) await new Promise((r) => setTimeout(r, 50))
  return !alive(pid)
}

test('the map program is opened on a freshly written view in a folder of its own outside the project, one per project, and a start that fails says why and leaves nothing running', async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fx-atlas-')))
  const program = path.join(home, 'atlas.pyz')
  fs.writeFileSync(program, fake)
  const log = path.join(home, 'log')
  process.env.FX_FAKE_LOG = log
  const rows = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const dir = path.join(home, 'atlas')
  const atlas = createAtlas({ program, dir, python: process.execPath, wait: 1500 })
  t.after(async () => {
    await atlas.close()
    delete process.env.FX_FAKE_LOG
    fs.rmSync(home, { recursive: true, force: true })
  })
  assert.equal(atlas.running('abc'), null)
  const first = await atlas.open({ key: 'abc', text: '{"n":1}', focus: 'requirement:R-17' })
  const work = path.join(dir, 'abc', 'work'),
    file = path.join(dir, 'abc', 'trace.json')
  assert.match(first.url, /^http:\/\/127\.0\.0\.1:\d+\/avain-1_x\/$/)
  assert.deepEqual([first.work, first.focus, atlas.running('abc')], [work, 'requirement:R-17', first])
  assert.equal(await (await fetch(first.url)).text(), 'kartta /avain-1_x/')
  // Started without a shell and without a browser of its own, in its own folder, on the file that was just written.
  const one = rows()[0]
  assert.deepEqual(one.args, [program, 'open', '--workspace', work, '--trace', file, '--focus', 'requirement:R-17', '--no-browser'])
  assert.deepEqual([one.cwd, one.trace], [work, '{"n":1}'])
  // The view is another person's to read no more than the plan is, and no half-written file is left beside it.
  assert.deepEqual(fs.readdirSync(path.join(dir, 'abc')).sort(), ['trace.json', 'work'])
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  assert.equal(fs.statSync(path.join(dir, 'abc')).mode & 0o777, 0o700)
  // Opening again replaces the one that ran: the new view is read and the old address answers no more.
  const again = await atlas.open({ key: 'abc', text: '{"n":2}' })
  assert.deepEqual([rows()[1].trace, rows()[1].args.includes('--focus'), again.focus], ['{"n":2}', false, null])
  assert.ok(await gone(one.pid))
  await assert.rejects(fetch(first.url))
  // Another project has its own folder and its own map beside this one.
  const other = await atlas.open({ key: 'toinen', text: '{}' })
  assert.equal(rows()[2].cwd, path.join(dir, 'toinen', 'work'))
  assert.equal((await fetch(again.url)).status, 200)
  await atlas.stop('toinen')
  assert.equal(atlas.running('toinen'), null)
  assert.ok(await gone(rows()[2].pid))
  await assert.rejects(fetch(other.url))
  assert.equal(atlas.running('abc'), again)
  // A start that ends at once says what the program said. Nothing stays running and nothing is shown as open.
  await assert.rejects(atlas.open({ key: 'abc', text: '{}', focus: 'requirement:KAATUU' }), /Atlas sammui heti käynnistyksen jälkeen\. Tuloste: Virhe: vientitiedostoa ei voi lukea/)
  assert.equal(atlas.running('abc'), null)
  // One that never gives an address is ended after the wait.
  await assert.rejects(atlas.open({ key: 'abc', text: '{}', focus: 'requirement:HILJAA' }), /Atlas ei antanut osoitetta 2 sekunnissa/)
  assert.ok(await gone(rows().at(-1).pid))
  // Only an address on this machine is passed on as a link.
  await assert.rejects(atlas.open({ key: 'abc', text: '{}', focus: 'requirement:VIERAS' }), /Atlas ei antanut osoitetta/)
  assert.ok(await gone(rows().at(-1).pid))
  assert.equal(atlas.running('abc'), null)
  // A key is one folder name, never a path.
  for (const key of ['../abc', 'a/b', '', '.'])
    await assert.rejects(atlas.open({ key, text: '{}' }), /Virheellinen projektin tunniste/)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['abc', 'toinen'])
  // Closing ends every map that is open.
  const a = await atlas.open({ key: 'abc', text: '{}' })
  const b = await atlas.open({ key: 'toinen', text: '{}' })
  const pids = rows().slice(-2).map((r) => r.pid)
  await atlas.close()
  assert.ok((await gone(pids[0])) && (await gone(pids[1])))
  await assert.rejects(fetch(a.url))
  await assert.rejects(fetch(b.url))
})

test('the place of the map program is the person\'s own setting: one absolute program file, and without it nothing is offered', () => {
  const env = { home: '/Users/x', has: () => false }
  const read = (o) => readSettings(JSON.stringify({ projects: ['p'], ...o }), env)
  assert.equal(read({}).atlas, undefined)
  assert.deepEqual(read({ atlas: { path: '~/tools/atlas.pyz' } }).atlas, { program: '/Users/x/tools/atlas.pyz' })
  assert.deepEqual(read({ atlas: { path: '/opt/atlas/atlas.pyz' } }).atlas, { program: '/opt/atlas/atlas.pyz' })
  for (const bad of [{ atlas: true }, { atlas: {} }, { atlas: { path: 'atlas.pyz' } }, { atlas: { path: '/opt/atlas' } }, { atlas: { path: '/opt/--x/atlas.pyz' } }, { atlas: { path: '/opt/atlas.pyz', args: ['--all'] } }, { atlas: { path: 7 } }])
    assert.throws(() => read(bad), /^Error: Asetustiedosto: atlas/, JSON.stringify(bad))
})

const register = {
  schema: 1,
  project: 'laskutus-esimerkki',
  requirements: [{ id: 'R-17', text: 'Laskurivien tuonnilla on kiinteä yläraja.', criteria: [{ id: 'C-1', text: 'Tuonti hyväksyy täsmälleen 100 riviä.', checks: ['manual:katsottu'] }] }],
}
test('opening the map from the project view sends exactly what the export gives, aimed only at a thing that exists, and changes nothing in the project or its approvals', async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fx-atlas-engine-')))
  const dir = path.join(home, 'laskutus')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'fxtive.requirements.json'), JSON.stringify(register))
  const p = project(dir),
    db = chats(':memory:')
  // The launcher is the adapter's. Here it only notes what it was asked.
  const calls = []
  let now = null
  const atlas = {
    open: async (o) => (calls.push(['open', o]), (now = { url: 'http://127.0.0.1:5555/avain/', work: '/tmp/work', focus: o.focus || null })),
    stop: async (key) => (calls.push(['stop', key]), (now = null)),
    running: () => now,
    close: async () => calls.push(['close']),
  }
  const stores = { trust: trustStore(path.join(home, '.fxtive', 'trust')), plans: planStore(path.join(home, '.fxtive', 'plan'), { emptyPlan, valid }) }
  const engine = createEngine({ projects: [p], db, edit: true, ...stores, atlas })
  const bare = createEngine({ projects: [p], db, edit: true, ...stores })
  t.after(async () => {
    await bare.close()
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const run = (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  // Without the person's setting there is no such command, and the interfaces are told so.
  assert.equal((await bare.execute({ v: 1, op: 'init' })).operations.includes('atlas'), false)
  await assert.rejects(bare.execute({ v: 1, project: p.id, op: 'atlas', open: true }), /estetty/)
  assert.ok((await run('init')).operations.includes('atlas'))
  let v = await run('plan')
  v = await run('plan', { rev: v.rev, change: { do: 'area', name: 'Tuonti' } })
  v = await run('plan', { rev: v.rev, change: { do: 'feature', name: 'Rivirajat', area: 'a1' } })
  v = await run('plan', { rev: v.rev, change: { do: 'link', feature: 'f2', requirement: 'R-17' } })
  const before = { digest: snapshot(p).digest, files: fs.readdirSync(dir), view: JSON.stringify(await run('export')) }
  assert.deepEqual(await run('atlas'), { running: null })
  assert.deepEqual(calls, [])
  // The whole project: the text is the export itself, with the arrangement, and no aim.
  assert.deepEqual(await run('atlas', { open: true }), { running: { url: 'http://127.0.0.1:5555/avain/', work: '/tmp/work', focus: null } })
  assert.deepEqual(calls, [['open', { key: p.id, text: before.view, focus: undefined }]])
  assert.ok(JSON.parse(calls[0][1].text).organization.features.length)
  // Aimed at what is open in the project view, in the words the map program reads.
  for (const [ref, focus] of [['requirement:R-17', 'requirement:R-17'], ['feature:f2', 'f2'], ['area:a1', 'a1']]) {
    assert.equal((await run('atlas', { open: true, focus: ref })).running.focus, focus)
    assert.equal(calls.at(-1)[1].focus, focus)
  }
  // A thing that is not in the view is not an aim, and neither is anything that could be read as an option.
  const asked = calls.length
  for (const ref of ['requirement:R-99', 'feature:f9', 'area:a2', 'feature:a1', 'idea:i1', 'R-17', '--map-file=/etc/passwd', 'requirement:--x', 7, ''])
    await assert.rejects(run('atlas', { open: true, focus: ref }), /Kohdetta ei ole projektin tietonäkymässä/, String(ref))
  assert.equal(calls.length, asked)
  assert.deepEqual(await run('atlas'), { running: { url: 'http://127.0.0.1:5555/avain/', work: '/tmp/work', focus: 'a1' } })
  assert.deepEqual(await run('atlas', { stop: true }), { running: null })
  assert.deepEqual(calls.at(-1), ['stop', p.id])
  // Looking through another tool changed nothing here.
  assert.deepEqual({ digest: snapshot(p).digest, files: fs.readdirSync(dir), view: JSON.stringify(await run('export')) }, before)
  // The maps end with the engine.
  await engine.close()
  assert.deepEqual(calls.at(-1), ['close'])
})
