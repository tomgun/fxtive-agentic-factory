import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { project } from '../project.mjs'
import { createRunner, copyFiles } from '../runner.mjs'

// Stands in for the program that starts the virtual machine: it serves the copy it was given.
const fake = `#!/usr/bin/env node
const fs = require('node:fs'), http = require('node:http'), path = require('node:path')
const [, , op, a, b, c, d] = process.argv
const log = (x) => fs.appendFileSync(process.env.FX_FAKE_LOG, JSON.stringify(x) + '\\n')
if (op === '_factory-stop') { log({ stop: a }); process.exit(0) }
const command = fs.readFileSync(0, 'utf8')
log({ run: [a, b, c, d], command, files: fs.readdirSync(a, { recursive: true }).map(String).sort() })
if (command === 'kaatuu') { console.log('fxtive-run eng-0123456789abcdef'); console.error('Error: moduulia ei löydy'); process.exit(1) }
if (command === 'hiljaa') { console.log('fxtive-run eng-0123456789abcdef'); setInterval(() => {}, 1000) }
else http.createServer((q, r) => r.end(fs.readFileSync(path.join(a, 'index.html')))).listen(Number(b), '127.0.0.1', () => console.log('fxtive-run eng-0123456789abcdef'))
`
test('a project server runs from a throwaway copy on a free port of its own, says why it failed, and leaves nothing behind when stopped', async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fx-runner-')))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const dir = path.join(home, 'peli')
  fs.mkdirSync(path.join(dir, 'art'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>peli</h1>')
  fs.writeFileSync(path.join(dir, 'art/logo.png'), Buffer.from([0x89, 0x50, 0, 255]))
  fs.writeFileSync(path.join(dir, '.env'), 'SALAISUUS=1')
  fs.writeFileSync(path.join(dir, 'data.bin'), 'x')
  const p = project(dir)
  // The copy holds what Fxtive reads and carries: text and assets, nothing hidden or unknown.
  const seen = path.join(home, 'kopio')
  fs.mkdirSync(seen)
  assert.equal(copyFiles(p, seen), 2)
  assert.deepEqual(fs.readdirSync(seen, { recursive: true }).map(String).sort(), ['art', 'art/logo.png', 'index.html'])
  const bin = path.join(home, 'fake')
  fs.writeFileSync(bin, fake, { mode: 0o700 })
  const log = path.join(home, 'log')
  process.env.FX_FAKE_LOG = log
  t.after(() => delete process.env.FX_FAKE_LOG)
  const rows = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const from = 20000 + (process.pid % 20000)
  const forwarded = []
  const runner = createRunner({ bin, ports: [from, from + 1], minutes: 30, wait: 4000, forward: (port) => (forwarded.push(port), { remote: 'https://kone.ts.net:' + port + '/', notes: ['lisätty'] }) })
  const first = await runner.start({ source: p, command: 'node server.mjs', guest: 3000 })
  assert.deepEqual([first.port, first.remote, first.notes, forwarded], [from, 'https://kone.ts.net:' + from + '/', ['lisätty'], [from]])
  assert.equal(await (await fetch('http://127.0.0.1:' + from + '/')).text(), '<h1>peli</h1>')
  const started = rows()[0]
  assert.deepEqual([started.run.slice(1), started.command, started.files], [[String(from), '3000', '30'], 'node server.mjs', ['art', 'art/logo.png', 'index.html']])
  assert.notEqual(started.run[0], dir)
  // A second one gets the next port. A third finds none.
  const second = await runner.start({ source: p, command: 'node server.mjs', guest: 3000 })
  assert.equal(second.port, from + 1)
  await assert.rejects(runner.start({ source: p, command: 'node server.mjs', guest: 3000 }), /Vapaata porttia ei löytynyt/)
  // Stopping names the machine, ends the server, frees the port and removes the copy. The project is as it was.
  await first.stop()
  await second.stop()
  assert.deepEqual(rows().filter((r) => r.stop).map((r) => r.stop), ['eng-0123456789abcdef', 'eng-0123456789abcdef'])
  await assert.rejects(fetch('http://127.0.0.1:' + from + '/'))
  assert.equal(fs.existsSync(started.run[0]), false)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['.env', 'art', 'data.bin', 'index.html'])
  // A port that browsers refuse to open is never given, even when it is free.
  const unsafe = await createRunner({ bin, ports: [4190, 4190], wait: 1000 })
    .start({ source: p, command: 'node server.mjs', guest: 3000 })
    .then(async (h) => (await h.stop(), 'käynnistyi portissa ' + h.port), (e) => e.message)
  assert.match(unsafe, /Vapaata porttia ei löytynyt/)
  // A command that dies says what it printed. One that never listens is stopped after the wait.
  await assert.rejects(runner.start({ source: p, command: 'kaatuu', guest: 3000 }), /sammui heti[\s\S]*moduulia ei löydy/)
  await assert.rejects(runner.start({ source: p, command: 'hiljaa', guest: 3000 }), /ei vastannut portissa 3000 4 sekunnissa/)
  const again = await runner.start({ source: p, command: 'node server.mjs', guest: 3000 })
  assert.equal(again.port, from)
  await again.stop()
  // Every copy this test caused is gone, whether its server ran, died or never answered.
  assert.deepEqual(rows().filter((r) => r.run && fs.existsSync(r.run[0])).map((r) => r.run[0]), [])
})
