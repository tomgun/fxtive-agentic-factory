import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
process.on('exit', () => {
  const d = process.env.FX_RUNTIME
  if (
    d &&
    path.join(d, 'factory', 'stdio.mjs') === fileURLToPath(import.meta.url) &&
    path.basename(d).startsWith('fxtive-')
  )
    fs.rmSync(d, { recursive: true, force: true })
})
import { homedir } from 'node:os'
import { once } from 'node:events'
import { project, ensure } from './project.mjs'
import { createEngine, protocol } from './commands.mjs'
import { trustStore } from './ledger.mjs'
// A request occupies one bounded line. Drain overlong frames without retaining them.
async function* lines() {
  let buffers = [],
    size = 0
  for await (const chunk of process.stdin) {
    let start = 0
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start)
      const part = chunk.subarray(start, end < 0 ? chunk.length : end)
      size += part.length
      if (size < 650000) buffers.push(part)
      if (end < 0) break
      yield size < 650000 ? Buffer.concat(buffers) : null
      buffers = []
      size = 0
      start = end + 1
    }
  }
  if (size) yield size < 650000 ? Buffer.concat(buffers) : null
}
async function main() {
  process.umask(0o077)
  const args = process.argv.slice(2)
  const dirs = args.filter((x) => !x.startsWith('--'))
  const history = args.includes('--history'),
    edit = args.includes('--edit')
  ensure(
    dirs.length === 1 &&
      (!edit || history) &&
      args.every((x) => !x.startsWith('--') || ['--history', '--edit', '--node-tests', '--python-tests'].includes(x)),
    'Tarkista fxtive commands --help',
  )
  const p = project(dirs[0])
  let db
  if (history) {
    const { store } = await import('./store.mjs')
    const dir = path.join(homedir(), '.fxtive')
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    db = store(path.join(dir, 'factory.sqlite'))
  }
  const engine = createEngine({
    projects: [p],
    db,
    edit,
    allowNode: args.includes('--node-tests'),
    allowPython: args.includes('--python-tests'),
    trust: trustStore(path.join(homedir(), '.fxtive', 'trust')),
  })
  try {
    for await (const line of lines()) {
      let reply,
        request = null
      try {
        ensure(line, 'Liian suuri viesti')
        const a = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line))
        ensure(a && a.v === protocol, 'Tarvitaan protokollaversio 1.')
        ensure(
          a.request === undefined || (typeof a.request === 'string' && a.request.length <= 80),
          'Virheellinen tunniste.',
        )
        request = a.request ?? null
        const result = await engine.execute({ project: p.id, ...a })
        reply = { ok: true, result }
      } catch (e) {
        reply = { ok: false, error: e instanceof SyntaxError ? 'Virheellinen JSON' : e.message }
      }
      if (!process.stdout.write(JSON.stringify({ v: protocol, request, ...reply }) + '\n'))
        await once(process.stdout, 'drain')
    }
  } finally {
    await engine.close()
    db?.close()
  }
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
