import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readSettings, usageState, providerOf, isLimit, chatArgs, buildSettings } from '../settings.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const env = { home: '/Users/x', has: (n) => n === 'claude' }
const read = (o, e = env) => readSettings(JSON.stringify(o), e)

test('the settings file becomes start options, and permissions are never inferred', () => {
  // Projects alone: installed programs are offered, nothing may be written or run.
  assert.deepEqual(read({ projects: ['~/code/peli', '/abs/toinen'] }), {
    flags: ['--claude'],
    dirs: ['/Users/x/code/peli', '/abs/toinen'],
    roles: {},
    limits: {},
    onLimit: 'tell',
    awake: true,
  })
  assert.deepEqual(read({ projects: ['p'] }, { home: '/h', has: () => false }).flags, [])
  const full = read({
    projects: ['p'],
    port: 4173,
    origin: 'https://kone.verkko.ts.net',
    allow: { edit: true, nodeTests: true, pythonTests: false, vm: true },
    models: { claude: true, codex: 'gpt-6.3-astra:high' },
    roles: { chat: 'fable', review: 'codex', work: 'vm-fable' },
    limits: { claude: { calls: 40 }, codex: { tokens: 500000, hours: 5 } },
    onLimit: 'switch',
    awake: false,
  })
  assert.deepEqual(full.flags, ['--port=4173', '--origin=https://kone.verkko.ts.net', '--edit', '--node-tests', '--vm', '--claude', '--codex=gpt-6.3-astra:high'])
  assert.deepEqual([full.roles.review, full.limits.codex.tokens, full.onLimit, full.awake], ['codex', 500000, 'switch', false])
  // Naming the models turns detection off: a missing name is off.
  assert.deepEqual(read({ projects: ['p'], models: { codex: true } }).flags, ['--codex'])
  for (const bad of [
    {},
    { projects: [] },
    { projects: ['--edit'] },
    { projects: ['p'], edit: true },
    { projects: ['p'], allow: { edit: 'yes' } },
    { projects: ['p'], allow: { write: true } },
    { projects: ['p'], origin: 'https://x.ts.net' },
    { projects: ['p'], port: 80 },
    { projects: ['p'], models: { codex: 1 } },
    { projects: ['p'], roles: { chat: 'gpt' } },
    { projects: ['p'], roles: { design: 'fable' } },
    { projects: ['p'], limits: { claude: { calls: 0 } } },
    { projects: ['p'], limits: { gemini: { calls: 5 } } },
    { projects: ['p'], onLimit: 'auto' },
  ])
    assert.throws(() => read(bad), /^Error: Asetustiedosto: /, JSON.stringify(bad))
  assert.throws(() => readSettings('{', env), /JSON ei kelpaa/)
})

test('use of a subscription is counted in a rolling window, and a refusal counts as full until it passes', () => {
  const h = 3600000,
    now = 100 * h
  const call = (at, provider = 'claude', extra = {}) => ({ at, provider, in: 1000, out: 200, ...extra })
  assert.deepEqual([providerOf('fable'), providerOf('opus'), providerOf('vm-claude'), providerOf('codex'), providerOf('vm-codex'), providerOf('manual')], ['claude', 'claude', 'claude', 'codex', 'codex', null])
  // Only this subscription and only this window count.
  const log = [call(now - 6 * h), call(now - 4 * h), call(now - h), call(now - h, 'codex')]
  assert.deepEqual(usageState(log, 'claude', { calls: 10 }, now), { provider: 'claude', calls: 2, tokens: 2400, hours: 5, limit: { calls: 10, tokens: undefined }, state: 'ok', reported: null, refused: false, resets: null })
  // Without a written limit nothing is called near or full.
  assert.equal(usageState([...log, ...Array(50).fill(call(now - 1))], 'claude', undefined, now).state, 'ok')
  // Four fifths is near, the whole is full, by calls or by tokens, whichever comes first.
  const many = (n) => Array.from({ length: n }, (_, i) => call(now - 4 * h + i))
  assert.deepEqual([7, 8, 9, 10, 11].map((n) => usageState(many(n), 'claude', { calls: 10 }, now).state), ['ok', 'near', 'near', 'over', 'over'])
  assert.deepEqual([usageState(many(4), 'claude', { calls: 100, tokens: 6000 }, now).state, usageState(many(5), 'claude', { calls: 100, tokens: 6000 }, now).state], ['near', 'over'])
  // It frees when the oldest call leaves the window.
  assert.equal(usageState(many(10), 'claude', { calls: 10 }, now).resets, now - 4 * h + 5 * h)
  assert.equal(usageState(many(10), 'claude', { calls: 10 }, now + h + 1).state, 'near')
  // The provider said no: full whatever the count says, until the window has passed. Not a call.
  const refused = [call(now - 2 * h), { at: now - h, provider: 'claude', limited: true }]
  assert.deepEqual((({ calls, state, refused, resets }) => [calls, state, refused, resets])(usageState(refused, 'claude', undefined, now)), [1, 'over', true, now + 4 * h])
  assert.equal(usageState(refused, 'claude', undefined, now + 4 * h).state, 'ok')
  assert.equal(usageState(refused, 'codex', undefined, now).state, 'ok')
  assert.equal(usageState(many(3), 'claude', { calls: 10, hours: 1 }, now).calls, 0)
  assert.deepEqual([isLimit('Claude usage limit reached. Resets at 3pm'), isLimit('429 Too Many Requests'), isLimit('Claude ei palauttanut valmista vastausta.')], [true, true, false])
  // The words Codex used on the operator's machine on 28.12.2026.
  assert.equal(isLimit('Codex-kutsu epäonnistui: Your workspace is out of credits. Ask your workspace owner to refill in order to continue.'), true)
})

test('the provider\'s own figures decide when it reports them, and they are forgotten when their window ends', () => {
  const h = 3600000,
    now = 100 * h
  const said = (at, five, week, status = 'allowed') => ({ at, provider: 'claude', in: 10, out: 5, reported: { status, five: { used: five, resets: now + 2 * h }, week: { used: week, resets: now + 50 * h } } })
  const of = (log, limit, at = now) => (({ state, reported, resets, refused }) => ({ state, reported, resets, refused }))(usageState(log, 'claude', limit, at))
  // The latest report is shown as it is, with its time, and decides near and full.
  assert.deepEqual(of([said(now - 3 * h, 0.2, 0.1), said(now - h, 0.5, 0.3)], undefined), { state: 'ok', reported: { at: now - h, five: 0.5, week: 0.3 }, resets: null, refused: false })
  assert.deepEqual(of([said(now - h, 0.8, 0.3)], undefined), { state: 'near', reported: { at: now - h, five: 0.8, week: 0.3 }, resets: now + 2 * h, refused: false })
  // The week can be the one that binds, and then it is the week that frees it.
  assert.deepEqual(of([said(now - h, 0.4, 1)], undefined), { state: 'over', reported: { at: now - h, five: 0.4, week: 1 }, resets: now + 50 * h, refused: false })
  // The provider's word that it is not allowing calls is full, whatever the share says.
  assert.equal(of([said(now - h, 0.3, 0.3, 'rejected')], undefined).state, 'over')
  // One call of ours may be the whole written limit while the provider says there is plenty: the stricter holds.
  assert.equal(of([said(now - h, 0.1, 0.1)], { calls: 1 }).state, 'over')
  // After the five hour window ended its figure says nothing any more; the week still does.
  assert.deepEqual(of([said(now - h, 0.99, 0.5)], undefined, now + 3 * h), { state: 'ok', reported: { at: now - h, five: null, week: 0.5 }, resets: null, refused: false })
  assert.deepEqual(of([said(now - h, 0.99, 0.85)], undefined, now + 3 * h).state, 'near')
  assert.equal(of([said(now - h, 0.99, 0.99)], undefined, now + 51 * h).reported, null)
  // Another subscription's report says nothing about this one.
  assert.equal(usageState([said(now - h, 1, 1)], 'codex', undefined, now).state, 'ok')
})

test('a look at the provider\'s figures is not a call, and a newer report ends an older refusal', () => {
  const h = 3600000,
    now = 100 * h
  const look = (at, five) => ({ at, provider: 'codex', probe: true, reported: { status: 'allowed', five: { used: five, resets: now + 2 * h }, week: { used: 0.16, resets: now + 90 * h } } })
  const refusal = { at: now - 2 * h, provider: 'codex', limited: true }
  const pick = ({ calls, tokens, state, refused }) => ({ calls, tokens, state, refused })
  assert.deepEqual(pick(usageState([look(now - h, 0)], 'codex', { calls: 1 }, now)), { calls: 0, tokens: 0, state: 'ok', refused: false })
  // The provider refused, then its allowance was filled: what it says now is what holds.
  assert.deepEqual(pick(usageState([refusal], 'codex', undefined, now)), { calls: 0, tokens: 0, state: 'over', refused: true })
  assert.deepEqual(pick(usageState([refusal, look(now - h, 0)], 'codex', undefined, now)), { calls: 0, tokens: 0, state: 'ok', refused: false })
  // The same millisecond: the order in the record decides, not the clock.
  assert.equal(usageState([refusal, look(refusal.at, 0)], 'codex', undefined, now).state, 'ok')
  assert.equal(usageState([look(refusal.at, 0), refusal], 'codex', undefined, now).state, 'over')
  // A report from before the refusal changes nothing.
  assert.equal(usageState([look(now - 3 * h, 0), refusal], 'codex', undefined, now).state, 'over')
})

test('the terminal starts from the same settings file, and anything typed keeps the command line in charge', () => {
  const settings = read({ projects: ['~/code/peli', '/abs/toinen'], port: 4173, origin: 'https://kone.verkko.ts.net', allow: { edit: true, nodeTests: true, vm: true }, models: { claude: true, codex: 'gpt-6.3-astra:high' }, roles: { chat: 'codex' } })
  const isDir = (d) => d === '/tmp/x'
  // An option or an existing folder: nothing is read from the file, so no permission arrives unasked.
  assert.deepEqual(chatArgs(['--fable', '/tmp/x'], settings, isDir), { args: ['--fable', '/tmp/x'] })
  assert.deepEqual(chatArgs(['/tmp/x'], settings, isDir), { args: ['/tmp/x'] })
  assert.deepEqual(chatArgs(['--edit', 'peli'], settings, isDir), { args: ['--edit', 'peli'] })
  // A project by its folder name: the file's permissions and models, without the server's own options.
  assert.deepEqual(chatArgs(['peli'], settings, isDir), { args: ['--edit', '--node-tests', '--vm', '--fable', '--codex=gpt-6.3-astra:high', '/Users/x/code/peli'], model: 'codex' })
  // Several projects and no name, or a name the file does not have: the choices are listed.
  assert.throws(() => chatArgs([], settings, isDir), /useita projekteja\. Valitse: fxtive chat peli · fxtive chat toinen/)
  assert.throws(() => chatArgs(['muu'], settings, isDir), /Projektia muu ei löydy/)
  assert.throws(() => chatArgs([], undefined, isDir), /config\.json/)
  // One project needs no name, and what the file does not allow stays off.
  const one = read({ projects: ['/abs/ainoa'], models: { claude: true } })
  assert.deepEqual(chatArgs([], one, isDir), { args: ['--fable', '/abs/ainoa'], model: undefined })
})

test('settings by questions: only a typed yes allows anything, what was not asked is kept, and nothing is written unseen', (t) => {
  // Answers become the file. Anything but a plain yes is a no.
  assert.deepEqual(buildSettings({}, { projects: ' ~/code/peli , /abs/toinen ', edit: 'k', nodeTests: 'Kyllä', pythonTests: '', vm: 'joo', claude: 'k', codex: 'gpt-6.3-astra:high' }), {
    projects: ['~/code/peli', '/abs/toinen'],
    allow: { edit: true, nodeTests: true, pythonTests: false, vm: false },
    models: { claude: true, codex: 'gpt-6.3-astra:high' },
  })
  assert.deepEqual(buildSettings({}, { projects: 'p', codex: 'e' }).models, { claude: false, codex: false })
  assert.deepEqual(buildSettings({}, { projects: 'p', codex: 'k' }).models.codex, true)
  // What the questions do not cover stays as it was.
  const kept = buildSettings({ port: 4173, origin: 'https://a.ts.net', roles: { chat: 'fable' }, onLimit: 'switch', allow: { edit: true } }, { projects: 'p', edit: 'e' })
  assert.deepEqual([kept.port, kept.origin, kept.roles, kept.onLimit, kept.allow.edit], [4173, 'https://a.ts.net', { chat: 'fable' }, 'switch', false])
  // The command itself, with programs found on PATH and answers typed in.
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-conf-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const bin = path.join(home, 'bin')
  fs.mkdirSync(bin)
  for (const name of ['claude', 'isolagent']) fs.writeFileSync(path.join(bin, name), '')
  const file = path.join(home, '.fxtive', 'config.json')
  const run = (answers) => spawnSync(process.execPath, [fileURLToPath(new URL('../configure.mjs', import.meta.url))], { env: { HOME: home, PATH: bin }, encoding: 'utf8', input: answers.join('\n') + '\n', timeout: 10000 })
  // Declined at the end: the result was shown and no file exists.
  let r = run(['/abs/peli', 'k', 'k', 'e', 'k', 'k', 'e'])
  assert.match(r.stdout, /"edit": true/)
  assert.match(r.stdout, /Peruttu\. Mitään ei tallennettu\./)
  assert.equal(fs.existsSync(file), false)
  // Accepted: written for the owner only. Codex is not installed, so it is not asked and stays off.
  r = run(['/abs/peli', 'k', 'e', 'e', 'k', 'k', 'k'])
  assert.equal(r.status, 0, r.stdout)
  assert.doesNotMatch(r.stdout, /Codexia/)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { projects: ['/abs/peli'], allow: { edit: true, nodeTests: false, pythonTests: false, vm: true }, models: { claude: true, codex: false } })
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  // Run again with empty answers: every value stays, and a hand-added field survives.
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), onLimit: 'switch' }))
  r = run(['', '', '', '', '', '', 'k'])
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { projects: ['/abs/peli'], allow: { edit: true, nodeTests: false, pythonTests: false, vm: true }, models: { claude: true, codex: false }, onLimit: 'switch' })
  // An answer the server would refuse is refused here, and the file is left as it was.
  const before = fs.readFileSync(file, 'utf8')
  r = run(['--edit', '', '', '', '', '', 'k'])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /Virhe: .*projects/)
  assert.equal(fs.readFileSync(file, 'utf8'), before)
})
