import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readSettings, usageState, providerOf, isLimit } from '../settings.mjs'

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
  assert.deepEqual(usageState(log, 'claude', { calls: 10 }, now), { provider: 'claude', calls: 2, tokens: 2400, hours: 5, limit: { calls: 10, tokens: undefined }, state: 'ok', refused: false, resets: null })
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
})
