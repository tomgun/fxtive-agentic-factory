import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { invoke } from '../provider.mjs'
function fixture(t) {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-ports-'))
  t.after(() => fs.rmSync(home, { force: true, recursive: true }))
  return home
}
test(
  'HTTP and stdio share context, revisions, history and preview consent',
  { timeout: 20000 },
  async (t) => {
    const home = fixture(t),
      dir = path.join(home, 'project')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'distances.ts'), 'export const distance = 10')
    const env = { HOME: home, PATH: path.dirname(process.execPath) }
    const entry = (n) => fileURLToPath(new URL('../' + n + '.mjs', import.meta.url))
    const server = spawn(process.execPath, [entry('server'), dir], {
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    try {
      const raw = String((await once(server.stdout, 'data'))[0])
      const url = new URL(raw.split('\n')[1])
      const http = async (data) => {
        const r = await fetch(url.origin + '/api', {
          method: 'POST',
          headers: {
            Origin: url.origin,
            'Content-Type': 'application/json',
            'X-Fxtive': url.hash.slice(1),
          },
          body: JSON.stringify({ v: 1, ...data }),
        })
        const result = await r.json()
        assert.equal(r.status, 200, JSON.stringify(result))
        return result
      }
      const cli = (data) => {
        const r = spawnSync(process.execPath, [entry('stdio'), '--history', dir], {
          env,
          input: JSON.stringify({ v: 1, ...data }) + '\n',
          encoding: 'utf8',
          timeout: 5000,
        })
        assert.equal(r.status, 0, r.stderr)
        return JSON.parse(r.stdout)
      }
      const project = (await http({ op: 'init' })).projects[0].id
      const ctx = { op: 'context', text: 'distances.ts' }
      assert.deepEqual(cli(ctx).result, await http({ ...ctx, project }))
      const { id, rev } = await http({ op: 'new', project })
      const args = {
        id,
        rev,
        mode: 'talk',
        model: 'manual',
        files: [{ name: 'distances.ts' }],
        text: 'why',
      }
      const preview = await http({ ...args, project, op: 'preview' })
      assert.deepEqual(cli({ ...args, op: 'preview' }).result, preview)
      const sent = cli({ ...args, op: 'send', answer: 'because', digest: preview.digest })
      assert.ok(sent.ok)
      assert.deepEqual(await http({ op: 'get', id, project }), sent.result)
      assert.equal(cli({ op: 'rename', id, rev, title: 'stale' }).ok, false)
    } finally {
      if (server.exitCode === null && server.signalCode === null) {
        const done = once(server, 'exit')
        server.kill()
        await done
      }
    }
  },
)
test('provider sets a single turn and disables tools and session persistence', async (t) => {
  const home = fixture(t)
  const original = {
    HOME: process.env.HOME,
    PATH: process.env.PATH,
    FX_AUTH_OVERRIDE: process.env.FX_AUTH_OVERRIDE,
  }
  process.env.HOME = home
  process.env.PATH = home
  delete process.env.FX_AUTH_OVERRIDE
  try {
    const mock = path.join(home, 'claude')
    fs.writeFileSync(
      mock,
      '#!' +
        process.execPath +
        '\n' +
        `const args=process.argv.slice(2)
 if(args[0]==='auth')console.log(JSON.stringify({authMethod:'claude.ai',loggedIn:true}))
 else console.log(JSON.stringify({result:JSON.stringify(args)}))`,
      { mode: 0o700 },
    )
    const result = await invoke('fable', 'test')
    const args = JSON.parse(result.text)
    for (const [key, value] of [
      ['--tools', ''],
      ['--max-turns', '1'],
      ['--model', 'fable'],
      ['--setting-sources', ''],
    ]) {
      assert.ok(args.includes(key))
      assert.equal(args[args.indexOf(key) + 1], value)
    }
    assert.ok(args.includes('--strict-mcp-config') && args.includes('--no-session-persistence'))
    process.env.FX_AUTH_OVERRIDE = '1'
    await assert.rejects(invoke('fable', 'test'), /ylikirjoitukset/)
  } finally {
    for (const [k, v] of Object.entries(original))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  }
})
