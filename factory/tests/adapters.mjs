import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import net from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { invoke, auth, codexLimits } from '../provider.mjs'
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
test('named Claude config directory requires the matching login and reports the organization', async (t) => {
  const home = fs.realpathSync(fixture(t))
  const keys = ['HOME', 'PATH', 'FX_AUTH_OVERRIDE', 'FX_CLAUDE_CONFIG_DIR', 'CLAUDE_CONFIG_DIR', 'MOCK_STATUS']
  const original = Object.fromEntries(keys.map((k) => [k, process.env[k]]))
  const named = path.join(home, 'team'),
    other = path.join(home, 'other')
  fs.mkdirSync(named)
  fs.mkdirSync(other)
  fs.writeFileSync(
    path.join(home, 'claude'),
    '#!' +
      process.execPath +
      `
const fs=require('node:fs'),args=process.argv.slice(2)
if(args[0]==='auth')console.log(JSON.stringify({authMethod:'claude.ai',loggedIn:true,configDirectory:process.env.CLAUDE_CONFIG_DIR,...JSON.parse(process.env.MOCK_STATUS||'{}')}))
else{fs.appendFileSync(process.env.HOME+'/calls','x');console.log(JSON.stringify({result:'ok'}))}`,
    { mode: 0o700 },
  )
  const status = (x) => (process.env.MOCK_STATUS = JSON.stringify(x))
  for (const k of keys) delete process.env[k]
  process.env.HOME = home
  process.env.PATH = home
  try {
    assert.match((await auth()).label, /oletuskirjautuminen/)
    process.env.FX_CLAUDE_CONFIG_DIR = named
    process.env.CLAUDE_CONFIG_DIR = named
    status({ orgName: 'Testiorganisaatio', subscriptionType: 'team' })
    const account = await auth()
    assert.equal(account.org, 'Testiorganisaatio')
    assert.equal(account.label, 'Testiorganisaatio · team · asetuskansio ' + named)
    assert.equal((await invoke('fable', 'test')).text, 'ok')
    fs.rmSync(path.join(home, 'calls'))
    // The CLI must report the chosen directory and a readable organization.
    status({ orgName: 'Testiorganisaatio', configDirectory: other })
    await assert.rejects(invoke('fable', 'test'), /asetuskansiota/)
    process.env.CLAUDE_CONFIG_DIR = ''
    status({ orgName: 'Testiorganisaatio' })
    await assert.rejects(invoke('fable', 'test'), /asetuskansiota/)
    process.env.CLAUDE_CONFIG_DIR = named
    for (const orgName of [undefined, '', '  ', 7]) {
      status({ orgName })
      await assert.rejects(invoke('fable', 'test'), /organisaatiota/)
    }
    status({ orgName: 'Testiorganisaatio' })
    process.env.FX_AUTH_OVERRIDE = '1'
    await assert.rejects(invoke('fable', 'test'), /ylikirjoitukset/)
    assert.equal(fs.existsSync(path.join(home, 'calls')), false)
  } finally {
    for (const [k, v] of Object.entries(original))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  }
})
test(
  'a second process writes during a model call without losing the answer or repeating the call',
  { timeout: 30000 },
  async (t) => {
    const home = fixture(t),
      dir = path.join(home, 'project'),
      bin = path.join(home, 'bin'),
      calls = path.join(home, 'calls'),
      release = path.join(home, 'release')
    fs.mkdirSync(dir)
    fs.mkdirSync(bin)
    fs.writeFileSync(path.join(dir, 'distances.ts'), 'export const distance = 10')
    fs.writeFileSync(
      path.join(bin, 'claude'),
      '#!' +
        process.execPath +
        `
const fs=require('node:fs'),home=process.env.HOME
if(process.argv[2]==='auth')console.log(JSON.stringify({authMethod:'claude.ai',loggedIn:true}))
else{
 fs.appendFileSync(home+'/calls','call\\n')
 const end=Date.now()+8000,cell=new Int32Array(new SharedArrayBuffer(4))
 while(!fs.existsSync(home+'/release')&&Date.now()<end)Atomics.wait(cell,0,0,40)
 if(!fs.existsSync(home+'/release'))process.exit(1)
 console.log(JSON.stringify({result:'SLOW-ANSWER'}))
}`,
      { mode: 0o700 },
    )
    const env = { HOME: home, PATH: bin + path.delimiter + path.dirname(process.execPath) }
    const entry = (n) => fileURLToPath(new URL('../' + n + '.mjs', import.meta.url))
    const servers = []
    const start = async () => {
      const server = spawn(process.execPath, [entry('server'), '--claude', dir], {
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      servers.push(server)
      const url = new URL(String((await once(server.stdout, 'data'))[0]).split('\n')[1])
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
      return { server, http }
    }
    const stop = async (server, signal) => {
      if (server.exitCode !== null || server.signalCode !== null) return
      const done = once(server, 'exit')
      server.kill(signal)
      await done
    }
    t.after(() => Promise.all(servers.map((s) => stop(s, 'SIGKILL'))))
    const cli = (data) => {
      const r = spawnSync(process.execPath, [entry('stdio'), '--history', dir], {
        env,
        input: JSON.stringify({ v: 1, ...data }) + '\n',
        encoding: 'utf8',
        timeout: 5000,
      })
      assert.equal(r.status, 0, r.stderr)
      const out = JSON.parse(r.stdout)
      assert.ok(out.ok, r.stdout)
      return out.result
    }
    const until = async (check, what) => {
      for (const end = Date.now() + 9000; Date.now() < end; ) {
        const value = await check()
        if (value) return value
        await new Promise((done) => setTimeout(done, 50))
      }
      assert.fail(what)
    }
    const count = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').split('\n').length - 1 : 0)
    const ask = async (http, project) => {
      const chat = await http({ op: 'new', project })
      const args = { id: chat.id, rev: chat.rev, project, mode: 'talk', model: 'fable', files: [], text: 'why' }
      const { digest } = await http({ ...args, op: 'preview' })
      const before = count()
      const sent = await http({ ...args, op: 'send', digest })
      assert.equal(sent.body.at(-1).role, 'pending')
      await until(() => count() === before + 1, 'model call did not start')
      return chat.id
    }
    const first = await start()
    const project = (await first.http({ op: 'init' })).projects[0].id
    const id = await ask(first.http, project)
    // Another process edits the same conversation while the call is running.
    let other = cli({ op: 'get', id })
    assert.match(other.body.at(-1).text, /jäi kesken/)
    other = cli({ op: 'rename', id, rev: other.rev, title: 'Renamed elsewhere' })
    cli({ op: 'send', id, rev: other.rev, mode: 'note', model: 'manual', files: [], text: 'remember this' })
    fs.writeFileSync(release, '')
    const merged = await until(async () => {
      const chat = await first.http({ op: 'get', id, project })
      return chat.body.some((m) => m.role === 'assistant') && chat
    }, 'the answer was not stored')
    assert.equal(merged.title, 'Renamed elsewhere')
    assert.deepEqual(
      merged.body.map((m) => [m.role, m.text]),
      [
        ['user', 'why'],
        ['assistant', 'SLOW-ANSWER'],
        ['note', 'remember this'],
      ],
    )
    assert.equal(merged.used, 1)
    assert.equal(count(), 1)
    // A lost process leaves a visible uncertain state. Nothing calls the model again.
    fs.rmSync(release)
    const lost = await ask(first.http, project)
    await stop(first.server, 'SIGKILL')
    const second = await start()
    const left = await second.http({ op: 'get', id: lost, project })
    assert.deepEqual(
      left.body.map((m) => m.role),
      ['user', 'pending'],
    )
    assert.match(left.body[1].text, /jäi kesken.*ei uusita/)
    cli({ op: 'send', id: lost, rev: left.rev, mode: 'note', model: 'manual', files: [], text: 'still mine' })
    assert.deepEqual(
      (await second.http({ op: 'get', id: lost, project })).body.map((m) => m.role),
      ['user', 'pending', 'note'],
    )
    assert.equal(count(), 2)
  },
)

test(
  'a named private address reaches the loopback server only with its own host, origin and key',
  { timeout: 20000 },
  async (t) => {
    const home = fixture(t),
      dir = path.join(home, 'project')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'a.ts'), 'export const a = 1')
    const env = { HOME: home, PATH: path.dirname(process.execPath) }
    const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
    const probe = net.createServer().listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const port = probe.address().port
    probe.close()
    await once(probe, 'close')
    const remote = 'https://kone.esimerkki.ts.net'
    const start = async (...options) => {
      const server = spawn(process.execPath, [entry, ...options, dir], {
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      const lines = String((await once(server.stdout, 'data'))[0]).split('\n')
      return {
        lines,
        key: new URL(lines[1]).hash.slice(1),
        local: new URL(lines[1]),
        async stop() {
          server.kill()
          await once(server, 'exit')
        },
      }
    }
    const post = (at, headers) =>
      new Promise((resolve, reject) => {
        const body = JSON.stringify({ v: 1, op: 'init' })
        const req = http.request(
          { host: '127.0.0.1', port: at, path: '/api', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers } },
          (res) => res.resume().on('end', () => resolve(res.statusCode)),
        )
        req.on('error', reject).end(body)
      })
    const get = (at, host) =>
      new Promise((resolve, reject) => {
        http
          .get({ host: '127.0.0.1', port: at, path: '/', headers: { Host: host } }, (res) =>
            res.resume().on('end', () => resolve(res.statusCode)),
          )
          .on('error', reject)
      })
    let s = await start('--port=' + port, '--origin=' + remote)
    const key = s.key
    try {
      assert.equal(s.local.origin, 'http://127.0.0.1:' + port)
      assert.ok(s.lines.includes('Etäosoite: ' + remote + '/#' + key), s.lines.join('\n'))
      const ok = { Host: 'kone.esimerkki.ts.net', Origin: remote, 'X-Fxtive': key }
      assert.equal(await post(port, ok), 200)
      assert.equal(await get(port, 'kone.esimerkki.ts.net'), 200)
      // A proxy may also pass the loopback name on; the browser's origin still decides.
      assert.equal(await post(port, { ...ok, Host: '127.0.0.1:' + port }), 200)
      assert.equal(await post(port, { ...ok, Host: 'muu.esimerkki.ts.net' }), 403)
      assert.equal(await get(port, 'muu.esimerkki.ts.net'), 403)
      assert.equal(await post(port, { ...ok, Origin: 'https://muu.esimerkki.ts.net' }), 403)
      assert.equal(await post(port, { ...ok, Origin: 'http://kone.esimerkki.ts.net' }), 403)
      assert.equal(await post(port, { ...ok, 'X-Fxtive': '0'.repeat(64) }), 403)
      assert.equal(await post(port, { Host: ok.Host, 'X-Fxtive': key }), 403)
      assert.ok(fs.existsSync(path.join(home, '.fxtive', 'remote.key')), 'avain säilyy tiedostossa')
      assert.equal(fs.statSync(path.join(home, '.fxtive', 'remote.key')).mode & 0o777, 0o600)
    } finally {
      await s.stop()
    }
    // The bookmark on the phone survives a restart; the plain local start keeps a fresh key.
    s = await start('--port=' + port, '--origin=' + remote)
    try {
      assert.equal(s.key, key)
    } finally {
      await s.stop()
    }
    s = await start()
    try {
      assert.notEqual(s.key, key)
      const at = Number(s.local.port)
      assert.equal(s.lines.some((x) => x.startsWith('Etäosoite')), false)
      assert.equal(await post(at, { Host: 'kone.esimerkki.ts.net', Origin: remote, 'X-Fxtive': s.key }), 403)
      assert.equal(await post(at, { Host: '127.0.0.1:' + at, Origin: s.local.origin, 'X-Fxtive': key }), 403)
      assert.equal(await post(at, { Host: '127.0.0.1:' + at, Origin: s.local.origin, 'X-Fxtive': s.key }), 200)
      // A request without an origin never passes, with or without a named address.
      assert.equal(await post(at, { Host: '127.0.0.1:' + at, 'X-Fxtive': s.key }), 403)
    } finally {
      await s.stop()
    }
    for (const bad of [
      ['--origin=' + remote],
      ['--port=' + port, '--origin=http://kone.esimerkki.ts.net'],
      ['--port=' + port, '--origin=' + remote + '/polku'],
      ['--port=' + port, '--origin=https://kayttaja@kone.esimerkki.ts.net'],
      ['--port=' + port, '--origin=https://kone.esimerkki.ts.net:8443x'],
      ['--port=80'],
      ['--port=4173x'],
    ]) {
      const r = spawnSync(process.execPath, [entry, ...bad, dir], { env, encoding: 'utf8', timeout: 5000 })
      assert.notEqual(r.status, 0, bad.join(' '))
      assert.equal(r.stdout, '', bad.join(' '))
    }
  },
)
test('one command: the settings file names the projects, the port, the roles and what is allowed', { timeout: 20000 }, async (t) => {
  const home = fixture(t),
    dir = path.join(home, 'project')
  fs.mkdirSync(dir)
  fs.mkdirSync(path.join(home, '.fxtive'))
  fs.writeFileSync(path.join(dir, 'a.ts'), 'export const a = 1')
  const env = { HOME: home, PATH: path.dirname(process.execPath) }
  const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
  const config = path.join(home, '.fxtive', 'config.json')
  const start = (...args) => spawnSync(process.execPath, [entry, ...args], { env, encoding: 'utf8', timeout: 5000 })
  // Nothing to open and nothing written down: it says where the file goes.
  let r = start()
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /Anna projektikansio tai luo .*config\.json/)
  fs.writeFileSync(config, JSON.stringify({ projects: [dir], allow: { write: true } }))
  r = start()
  assert.match(r.stderr, /Asetustiedosto: tuntematon kenttä allow\.write/)
  const probe = net.createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = probe.address().port
  probe.close()
  await once(probe, 'close')
  fs.writeFileSync(config, JSON.stringify({ projects: [dir], port, roles: { chat: 'manual', review: 'codex' }, onLimit: 'switch', awake: false }))
  const server = spawn(process.execPath, [entry], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const url = new URL(String((await once(server.stdout, 'data'))[0]).split('\n')[1])
    assert.equal(url.origin, 'http://127.0.0.1:' + port)
    const res = await fetch(url.origin + '/api', {
      method: 'POST',
      headers: { Origin: url.origin, 'Content-Type': 'application/json', 'X-Fxtive': url.hash.slice(1) },
      body: JSON.stringify({ v: 1, op: 'init' }),
    })
    const init = await res.json()
    // No provider program on the path and no permission in the file: by hand only, read only.
    assert.deepEqual([init.projects.length, init.models, init.edit, init.allowNode, init.roles, init.onLimit], [1, ['manual'], false, false, { chat: 'manual', review: 'codex' }, 'switch'])
  } finally {
    server.kill()
    await once(server, 'exit')
  }
})

test('the reply carries the provider\'s own limit figures when it gives them', async (t) => {
  const home = fixture(t)
  const original = { HOME: process.env.HOME, PATH: process.env.PATH, FX_AUTH_OVERRIDE: process.env.FX_AUTH_OVERRIDE, MOCK_PLAIN: process.env.MOCK_PLAIN }
  process.env.HOME = home
  process.env.PATH = home
  delete process.env.FX_AUTH_OVERRIDE
  try {
    fs.writeFileSync(
      path.join(home, 'claude'),
      '#!' + process.execPath + '\n' +
        `const args=process.argv.slice(2),out=(o)=>console.log(JSON.stringify(o))
 if(args[0]==='auth')out({authMethod:'claude.ai',loggedIn:true})
 else if(process.env.MOCK_PLAIN)out({result:'vanha muoto'})
 else{
  out({type:'system',subtype:'init'})
  out({type:'assistant',message:{content:[{type:'text',text:'ei tämä'}]}})
  out({type:'rate_limit_event',rate_limit_info:{status:'allowed_warning',unifiedWindows:{five_hour:{utilization:0.82,resetsAt:1798473000,status:'allowed'},seven_day:{utilization:0.07,resetsAt:1798783200,status:'allowed'}}}})
  out({type:'result',is_error:false,result:JSON.stringify(args),usage:{input_tokens:2,output_tokens:4},modelUsage:{'claude-fable-5-2':{}}})
 }`,
      { mode: 0o700 },
    )
    const r = await invoke('fable', 'test')
    const args = JSON.parse(r.text)
    assert.deepEqual([args[args.indexOf('--output-format') + 1], args.includes('--verbose')], ['stream-json', true])
    assert.deepEqual(r.limits, { status: 'allowed_warning', five: { used: 0.82, resets: 1798473000000 }, week: { used: 0.07, resets: 1798783200000 } })
    assert.deepEqual([r.actual, r.usage.input, r.usage.output], ['claude-fable-5-2', 2, 4])
    // A program that says nothing about limits is still answered, without figures.
    process.env.MOCK_PLAIN = '1'
    const plain = await invoke('fable', 'test')
    assert.deepEqual([plain.text, plain.limits], ['vanha muoto', undefined])
  } finally {
    for (const [k, v] of Object.entries(original))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  }
})

test('Codex tells its limits without a model call, and silence is not a figure', async (t) => {
  const home = fixture(t)
  const original = { HOME: process.env.HOME, PATH: process.env.PATH, MOCK_SILENT: process.env.MOCK_SILENT, FX_CODEX_OVERRIDE: process.env.FX_CODEX_OVERRIDE }
  process.env.HOME = home
  process.env.PATH = home + path.delimiter + path.dirname(process.execPath)
  delete process.env.FX_CODEX_OVERRIDE
  try {
    fs.writeFileSync(
      path.join(home, 'codex'),
      '#!' + process.execPath + '\n' +
        `const fs=require('node:fs')
 fs.appendFileSync(process.env.HOME+'/calls',process.argv.slice(2).join(' ')+'\\n')
 if(process.argv[2]!=='app-server')process.exit(2)
 let buf=''
 process.stdin.on('data',(b)=>{buf+=b;let i;while((i=buf.indexOf('\\n'))>=0){const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1)
  if(m.method==='initialize')console.log(JSON.stringify({id:m.id,result:{}}))
  if(m.method==='account/rateLimits/read'&&!process.env.MOCK_SILENT)console.log(JSON.stringify({id:m.id,result:{ordinaryUsageAllowed:process.env.MOCK_DENY?false:true,rateLimits:{primary:{usedPercent:42,windowDurationMins:300,resetsAt:1798491313},secondary:{usedPercent:16,windowDurationMins:10080,resetsAt:1799060052}}}}))
 }})`,
      { mode: 0o700 },
    )
    assert.deepEqual(await codexLimits(), { status: 'allowed', five: { used: 0.42, resets: 1798491313000 }, week: { used: 0.16, resets: 1799060052000 } })
    // Only the app server was started: no prompt went anywhere.
    assert.equal(fs.readFileSync(path.join(home, 'calls'), 'utf8'), 'app-server\n')
    process.env.MOCK_DENY = '1'
    assert.equal((await codexLimits()).status, 'rejected')
    delete process.env.MOCK_DENY
    process.env.MOCK_SILENT = '1'
    assert.equal(await codexLimits(400), undefined)
  } finally {
    delete process.env.MOCK_DENY
    for (const [k, v] of Object.entries(original))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  }
})

test('only the web searcher gets tools: web search and page reading, on the small model, for a bounded number of turns', async (t) => {
  const home = fixture(t)
  const original = { HOME: process.env.HOME, PATH: process.env.PATH, FX_AUTH_OVERRIDE: process.env.FX_AUTH_OVERRIDE }
  process.env.HOME = home
  process.env.PATH = home
  delete process.env.FX_AUTH_OVERRIDE
  try {
    fs.writeFileSync(
      path.join(home, 'claude'),
      '#!' + process.execPath + '\n' +
        `const args=process.argv.slice(2),out=(o)=>console.log(JSON.stringify(o))
 if(args[0]==='auth')out({authMethod:'claude.ai',loggedIn:true})
 else out({type:'result',is_error:false,result:JSON.stringify({args,cwd:require('fs').readdirSync('.'),cap:process.env.CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION}),usage:{input_tokens:2,output_tokens:4}})`,
      { mode: 0o700 },
    )
    const after = (args, flag) => args[args.indexOf(flag) + 1]
    const web = JSON.parse((await invoke('web', 'toimeksianto')).text)
    assert.deepEqual([after(web.args, '--tools'), after(web.args, '--allowedTools'), after(web.args, '--max-turns'), after(web.args, '--model')], ['WebSearch,WebFetch', 'WebSearch,WebFetch', '12', 'haiku'])
    // Pages are read, but never from this machine or its network.
    for (const d of ['localhost', '127.0.0.1', '[::1]', '169.254.169.254', '*.local', '*.ts.net']) assert.ok(after(web.args, '--disallowedTools').split(',').includes('WebFetch(domain:' + d + ')'), d)
    // It runs in an empty folder, without the user's settings, servers or a stored session.
    assert.deepEqual([web.cwd, web.cap], [[], '12'])
    assert.ok(web.args.includes('--strict-mcp-config') && web.args.includes('--no-session-persistence') && after(web.args, '--setting-sources') === '')
    // Every other call stays as it was: no tool at all and a single turn.
    for (const model of ['fable', 'opus', 'claude']) {
      const reply = JSON.parse((await invoke(model, 'kysymys')).text),
        plain = reply.args
      assert.equal(reply.cap, undefined)
      assert.deepEqual([after(plain, '--tools'), plain.includes('--allowedTools'), plain.includes('--disallowedTools'), after(plain, '--max-turns')], ['', false, false, '1'])
    }
  } finally {
    for (const [k, v] of Object.entries(original)) v === undefined ? delete process.env[k] : (process.env[k] = v)
  }
})
