// A repeatable end-to-end trial of requirement management on a small racing simulation that has
// code and tests but no written requirements. One person, a model that drafts and a worker that
// implements are all played by fixed scripts: no model is called and no account is used.
// The trial counts what the person has to do and what the checks run, and states the limits it must stay within.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { project } from '../project.mjs'
import { store } from '../store.mjs'
import { createEngine } from '../commands.mjs'
import { trustStore } from '../ledger.mjs'
import { readView } from '../trace.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const lib = "import { test } from 'node:test'\nimport assert from 'node:assert/strict'\n"
const game = {
  'src/weather.mjs': "export const conditions = {\n  dry: { grip: 1, visibility: 1 },\n  cloudy: { grip: 1, visibility: 0.9 },\n}\nexport function weatherOf(name) {\n  if (!Object.hasOwn(conditions, name)) throw new RangeError('unknown weather: ' + name)\n  return conditions[name]\n}\n",
  'src/grip.mjs': "import { weatherOf } from './weather.mjs'\nconst tyres = { soft: 1.1, hard: 0.95 }\nexport const grip = (tyre, weather) => tyres[tyre] * weatherOf(weather).grip\n",
  'src/visibility.mjs': "import { weatherOf } from './weather.mjs'\nexport const visibility = (weather, speed) => Math.max(0.1, weatherOf(weather).visibility - speed / 1000)\n",
  'src/physics.mjs': "import { grip } from './grip.mjs'\nexport const cornerSpeed = (radius, tyre, weather) => Math.sqrt(radius * 9.81 * grip(tyre, weather))\nexport const lapTime = (track, tyre, weather) => track.corners.reduce((t, r) => t + (Math.PI * r) / cornerSpeed(r, tyre, weather), track.straight / 80)\n",
  'src/race.mjs': "import { weatherOf } from './weather.mjs'\nexport function createRace({ weather = 'dry', laps = 3, players }) {\n  weatherOf(weather)\n  const settings = Object.freeze({ weather, laps })\n  return { settings, players: players.map((name) => ({ name, settings })) }\n}\n",
  // Not written down anywhere: a lap under ten seconds is dropped. Known defect: no laps gives Infinity, not null.
  'src/laps.mjs': 'export function record(store, player, seconds) {\n  if (seconds < 10) return store\n  return { ...store, [player]: [...(store[player] || []), seconds] }\n}\nexport const best = (store, player) => Math.min(...(store[player] || []))\n',
  'tests/physics.test.mjs': lib + "import { cornerSpeed, lapTime } from '../src/physics.mjs'\nconst track = { corners: [50, 80], straight: 800 }\ntest('a wider corner is faster', () => assert.ok(cornerSpeed(80, 'soft', 'dry') > cornerSpeed(50, 'soft', 'dry')))\ntest('soft tyres give a shorter lap than hard tyres', () => assert.ok(lapTime(track, 'soft', 'dry') < lapTime(track, 'hard', 'dry')))\n",
  'tests/grip.test.mjs': lib + "import { grip } from '../src/grip.mjs'\ntest('soft tyres grip more than hard tyres', () => assert.ok(grip('soft', 'dry') > grip('hard', 'dry')))\ntest('unknown weather is refused', () => assert.throws(() => grip('soft', 'storm'), RangeError))\n",
  'tests/race.test.mjs': lib + "import { createRace } from '../src/race.mjs'\ntest('every player races under the same settings', () => {\n  const race = createRace({ weather: 'cloudy', players: ['a', 'b', 'c'] })\n  for (const p of race.players) assert.equal(p.settings, race.settings)\n  assert.throws(() => {\n    race.settings.weather = 'dry'\n  }, TypeError)\n})\n",
  'tests/laps.test.mjs': lib + "import { record, best } from '../src/laps.mjs'\ntest('the best lap is the shortest recorded', () => assert.equal(best(record(record({}, 'a', 71.2), 'a', 69.8), 'a'), 69.8))\ntest('a player without laps has no best lap', () => assert.equal(best({}, 'a'), null))\n",
  'docs/README.md': '# Ratapeli\n\nPieni ajopelisimulaatio: fysiikka, pito, sää, näkyvyys, yhteiset kilpailuasetukset ja kierrosajat.\n',
}
const request = 'Lisätään kilpailuun sateinen sää, joka vaikuttaa pitoon ja näkyvyyteen. Kilpailun pitää olla reilu kaikille.'
// What a drafting model answers. Fixed text: the trial checks what Fxtive does with it.
const drafted = {
  format: 'fxtive-proposal',
  version: 1,
  origin: 'testimalli',
  request,
  understood: 'Kilpailuun lisätään valittava sade, joka vähentää pitoa ja näkyvyyttä. Olosuhteet ovat samat kaikille pelaajille.',
  items: [
    { key: 'sade', by: 'user', op: 'add', text: 'Kilpailuun voi valita sateisen sään.', criteria: ['Sateen voi valita kilpailun sääksi.', 'Sade vähentää renkaiden pitoa kuivaan säähän verrattuna.', 'Sade heikentää näkyvyyttä kuivaan säähän verrattuna.'], why: 'Käyttäjän pyyntö.' },
    { key: 'reilu', by: 'user', op: 'add', text: 'Kaikilla pelaajilla on samat sääolosuhteet.', kind: 'invariant' },
    { key: 'tulokset', by: 'agent', op: 'add', text: 'Kilpailutulokset erotellaan sääolosuhteiden mukaan.' },
    { key: 'simulaatio', by: 'agent', op: 'add', text: 'Säätila on mukana deterministisessä simulaatiossa.' },
    { key: 'uusinta', by: 'agent', op: 'add', text: 'Säätila tallennetaan kilpailun uusintaan.' },
  ],
  constraints: ['OBS-4/C-1'],
  questions: [{ text: 'Kuinka paljon sade vähentää pitoa?', options: ['noin 30 %', 'noin 50 %'] }],
}
const rainTests = (factor) =>
  lib +
  "import { grip } from '../src/grip.mjs'\nimport { visibility } from '../src/visibility.mjs'\nimport { createRace } from '../src/race.mjs'\n" +
  "test('R-1/C-1 rain can be chosen for a race', () => assert.equal(createRace({ weather: 'wet', players: ['a'] }).settings.weather, 'wet'))\n" +
  "test('R-1/C-2 rain reduces grip', () => assert.equal(grip('soft', 'wet') / grip('soft', 'dry'), " + factor + '))\n' +
  "test('R-1/C-3 rain reduces visibility', () => assert.ok(visibility('wet', 100) < visibility('dry', 100)))\n" +
  "test('R-2/C-1 every player gets the same weather', () => {\n  const race = createRace({ weather: 'wet', players: ['a', 'b'] })\n  assert.deepEqual(race.players.map((p) => p.settings.weather), ['wet', 'wet'])\n})\n"
// A small validator for the part of JSON Schema the contract files use.
function valid(schema, value, root = schema, at = '') {
  if (schema.$ref) return valid(root.$defs[schema.$ref.split('/').pop()], value, root, at)
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v)
  const types = [].concat(schema.type || [])
  if (types.length && !types.includes(kind(value)) && !(types.includes('number') && kind(value) === 'integer')) return at + ': type ' + kind(value)
  if (schema.const !== undefined && value !== schema.const) return at + ': const'
  if (schema.enum && !schema.enum.includes(value)) return at + ': enum ' + value
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) return at + ': pattern'
  if (kind(value) === 'object') {
    for (const k of schema.required || []) if (!Object.hasOwn(value, k)) return at + ': missing ' + k
    for (const [k, v] of Object.entries(value)) {
      const sub = schema.properties?.[k] ?? (typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined)
      if (!sub && schema.additionalProperties === false) return at + ': unknown ' + k
      const bad = sub && valid(sub, v, root, at + '/' + k)
      if (bad) return bad
    }
  }
  if (kind(value) === 'array' && schema.items) for (const [i, v] of value.entries()) if (valid(schema.items, v, root, at + '/' + i)) return valid(schema.items, v, root, at + '/' + i)
  return ''
}

test('trial: a racing game without written requirements goes from adoption to a second machine in 21 steps within stated limits of effort', async (t) => {
  const made = []
  t.after(async () => {
    for (const x of made) {
      await x.engine.close()
      x.db.close()
      fs.rmSync(x.home, { recursive: true, force: true })
    }
  })
  let job = () => {}
  const replies = []
  const prompts = []
  // One machine: a home folder with its own trusted state, and the project under it.
  const machine = (name, files) => {
    const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-journey-' + name + '-'))
    const dir = path.join(home, 'ratapeli')
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
      fs.writeFileSync(path.join(dir, file), text)
    }
    const p = project(dir),
      db = store(':memory:'),
      trust = trustStore(path.join(home, '.fxtive', 'trust'))
    const engine = createEngine({
      projects: [p],
      db,
      edit: true,
      allowNode: true,
      trust,
      operator: 'testikäyttäjä',
      models: ['manual', 'fable', 'vm-fable'],
      waitForReply: true,
      invoke: async (model, prompt) => (prompts.push(prompt), { text: replies.shift() }),
      work: async (model, prompt, copy) => (prompts.push(prompt), job(copy), { ok: true, summary: 'Valmis.' }),
    })
    const x = { home, dir, p, db, trust, engine, run: (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args }) }
    made.push(x)
    return x
  }
  const a = machine('a', game)
  const { run, dir } = a
  const put = (name, text, root = dir) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), text)
  }
  const text = (name, root = dir) => fs.readFileSync(path.join(root, name), 'utf8')
  // What the person does and what the checks cost, counted as the trial goes.
  const m = { actions: 0, approvals: 0, applied: 0, typed: 0, onboarding: 0, testFiles: 0, complete: 0, needless: 0, regressions: 0, falseBlocks: 0, context: [], prompt: 0 }
  const act = async (promise, more = {}) => {
    m.actions++
    m.approvals += more.approval ? 1 : 0
    m.typed += more.typed || 0
    return promise
  }
  const codes = (d, level) => d.findings.filter((f) => !level || f.level === level).map((f) => f.code + ' ' + f.target)
  const crit = (d, ref) => d.criteria.find((c) => c.ref === ref)
  const hard = (d) => d.findings.filter((f) => ['block', 'review'].includes(f.level))
  const verify = async (only) => {
    const before = (await run('req')).evidence
    const r = await act(run('verify', only ? { only: 'stale' } : {}))
    const selection = (await run('profile')).node
    const ran = only ? r.ran : selection
    m.testFiles += ran.length
    // What a tool that always runs everything would have run at the same point.
    m.complete += selection.length
    m.needless += ran.filter((f) => before.current.includes(f)).length
    return r
  }
  const approve = async (reason, more = {}) => {
    const seen = await run('approve', more)
    return { seen, ...(await act(run('approve', { ...more, confirm: seen.token, reason }), { approval: true, typed: 1 })) }
  }
  const accept = async (source, select) => {
    const seen = await run('propose', { ...source, select })
    return { seen, ...(await act(run('propose', { ...source, select: seen.selected, confirm: seen.token }), { approval: true })) }
  }
  let chat = await run('new')
  const step = async (op, index, extra = {}) => (chat = await act(run(op, { id: chat.id, rev: chat.rev, index, digest: chat.body[index].batch?.id, ...extra })))
  // The worker's result comes back as proposals. The person checks and applies each one.
  const delegate = async (task, changes, work) => {
    job = work
    const from = chat.body.length
    chat = await act(run('delegate', { id: chat.id, rev: chat.rev, model: 'vm-fable', text: task, dir: path.join(a.home, 'work' + from), changes }), { typed: 1 })
    for (const [i, msg] of chat.body.entries()) {
      if (i < from || !msg.batch) continue
      await step('verify', i)
      m.testFiles += (await run('profile')).node.length
      m.complete += (await run('profile')).node.length
      m.applied++
      assert.equal(chat.body[i].report.ok, true, JSON.stringify(chat.body[i].report.stages))
      await step('apply', i)
    }
  }

  // 1–2 · Adoption and inventory. Nothing is configured and nothing is written by looking.
  const inv = await act(run('adopt'))
  assert.deepEqual([inv.inventory.tests.selected, inv.inventory.tests.found.length, inv.inventory.tests.cases, inv.inventory.profile], [[], 4, 7, false])
  assert.deepEqual(inv.inventory.code, { known: ['src/grip.mjs', 'src/laps.mjs', 'src/physics.mjs', 'src/race.mjs', 'src/weather.mjs'], unmapped: ['src/visibility.mjs'] })
  assert.deepEqual(inv.observed.map((r) => [r.id, r.source, r.criteria.length]), [['OBS-1', 'tests/grip.test.mjs', 2], ['OBS-2', 'tests/laps.test.mjs', 2], ['OBS-3', 'tests/physics.test.mjs', 2], ['OBS-4', 'tests/race.test.mjs', 1]])
  assert.equal(fs.existsSync(path.join(dir, 'fxtive.requirements.json')), false)
  await act(run('adopt', { write: true }), { approval: true })
  m.onboarding = 2

  // 3 · The starting point is confirmed. Observed behaviour stays observed until it is accepted by name.
  const start = await run('baseline')
  let d = await act(run('baseline', { confirm: start.token }), { approval: true })
  m.onboarding++
  assert.deepEqual([d.trust, start.observed, d.criteria.filter((c) => c.accepted).length], ['baseline', 4, 0])
  await verify()
  d = await run('req')
  // The known defect is visible and stops nothing. What matters most is confirmed and protected: fairness.
  assert.deepEqual([d.decision, codes(d).filter((x) => x.startsWith('EVIDENCE'))], ['warn', ['EVIDENCE-FAILED OBS-2/C-2']])
  await act(run('link', { ref: 'OBS-4/C-1', protect: true }))
  await approve('Yhteiset asetukset ovat pelin reiluuden perusta', { ids: ['OBS-4'] })
  await act(run('link', { ref: 'OBS-2/C-2', debt: 'Pelaaja ilman kierroksia saa parhaaksi ajaksi Infinity eikä tyhjää.' }), { typed: 1 })
  d = await approve('Tunnettu virhe, korjataan erikseen', { ids: ['OBS-2'] })
  assert.deepEqual([d.decision, hard(d)], ['warn', []])
  const beforeFeature = { ...m }

  // 4–6 · The person writes one request. A model drafts, Fxtive shows what was understood, the person decides once.
  replies.push('Ehdotan näitä vaatimuksia.\n~~~fxtive-proposal\n' + JSON.stringify(drafted) + '\n~~~\n')
  const ask = { id: chat.id, rev: chat.rev, model: 'fable', mode: 'req', files: [], text: request }
  chat = await act(run('send', { ...ask, digest: (await run('preview', ask)).digest }), { typed: 1 })
  m.prompt = Buffer.byteLength(prompts[0])
  const index = chat.body.length - 1
  const review = await run('propose', { id: chat.id, index })
  assert.equal(review.understood, drafted.understood)
  assert.deepEqual(review.items.map((i) => [i.key, i.by, i.target, i.problems.length]), [['sade', 'user', 'R-1', 0], ['reilu', 'user', 'R-2', 0], ['tulokset', 'agent', 'R-3', 0], ['simulaatio', 'agent', 'R-4', 0], ['uusinta', 'agent', 'R-5', 0]])
  assert.deepEqual([review.selected, review.constraints, review.conflicts, review.questions.length], [['sade', 'reilu'], [{ ref: 'OBS-4/C-1', text: 'every player races under the same settings', protected: true, found: true }], [], 1])
  const lines = review.lines.join('\n')
  assert.ok(lines.indexOf('Pyysit:') < lines.indexOf('Lisäehdotukset, joita et pyytänyt') && lines.indexOf('Lisäehdotukset') < lines.indexOf('Noudatettavat nykyiset rajoitteet') && lines.indexOf('Noudatettavat') < lines.indexOf('Päätettävä ennen toteutusta'))
  d = await accept({ id: chat.id, index })
  chat = await run('get', { id: chat.id })
  assert.deepEqual(d.made.map((x) => x.ref), ['R-1', 'R-2'])
  assert.deepEqual(d.criteria.filter((c) => /^R-/.test(c.ref)).map((c) => [c.ref, c.intent]), [['R-1/C-1', 'accepted'], ['R-1/C-2', 'accepted'], ['R-1/C-3', 'accepted'], ['R-2/C-1', 'accepted']])
  // The register was never edited by hand: every entry came from the tests or from the accepted proposal.
  assert.equal(JSON.parse(text('fxtive.requirements.json')).requirements.length, 6)

  // 7–8 · A task names its criteria. The worker's context is put together by rule and stays small.
  chat = await act(run('scope', { id: chat.id, rev: chat.rev, refs: ['R-1', 'R-2'] }))
  const context = await run('brief', { refs: ['R-1'] })
  m.context.push(context.bytes)
  assert.match(context.text, /^R-1\/C-1 · Sateen voi valita kilpailun sääksi\./)
  assert.match(context.text, /Always in force \(invariant\):\n  R-2\/C-1 · Kaikilla pelaajilla on samat sääolosuhteet\./)
  assert.match(context.text, /Done when: R-1\/C-1, R-1\/C-2, R-1\/C-3 are accepted and every required check has passed/)
  assert.doesNotMatch(context.text, /soft tyres|best lap/)
  assert.ok(context.bytes < Buffer.byteLength(text('fxtive.requirements.json')) / 2, String(context.bytes))

  // 9–11 · The worker adds tests and the implementation in a copy. Tests come first as their own
  // proposal that must fail on the present code, then the implementation.
  const profileWith = (copy, file) => {
    const conf = JSON.parse(text('fxtive.tests.json', copy))
    put('fxtive.tests.json', JSON.stringify({ ...conf, node: [...conf.node, file], requirements: { ...conf.requirements, 'R-1': [file], 'R-2': [file] } }, null, 2) + '\n', copy)
  }
  await delegate('Toteuta sateinen sää vaatimusten R-1 ja R-2 mukaan.', ['R-1', 'R-2'], (copy) => {
    put('src/weather.mjs', game['src/weather.mjs'].replace("  cloudy: { grip: 1, visibility: 0.9 },\n", "  cloudy: { grip: 1, visibility: 0.9 },\n  wet: { grip: 0.7, visibility: 0.6 },\n"), copy)
    put('tests/rain.test.mjs', rainTests('0.7'), copy)
    profileWith(copy, 'tests/rain.test.mjs')
  })
  // The task the worker got carries the same context and the rule for naming tests.
  assert.match(prompts.at(-1), /Requirements in force\. Treat as fixed limits, not as text to edit:\nR-1\/C-1 · Sateen voi valita kilpailun sääksi\./)
  assert.match(prompts.at(-1), /Start the name of each test you add with the reference of the criterion it checks/)
  m.context.push(Buffer.byteLength(prompts.at(-1)))
  assert.deepEqual(chat.body.filter((x) => x.batch).map((x) => [x.batch.accept, x.batch.changes.map((f) => f.name)]), [[['R-1', 'R-2'], ['fxtive.tests.json', 'tests/rain.test.mjs']], [undefined, ['src/weather.mjs']]])
  // The worker's report is not evidence, and its tests are not linked by its say-so: one decision links them by name.
  d = await run('req')
  assert.deepEqual(codes(d, 'block'), ['NO-CHECK R-1/C-1', 'NO-CHECK R-1/C-2', 'NO-CHECK R-1/C-3', 'NO-CHECK R-2/C-1'])
  await assert.rejects(run('done', { id: chat.id, rev: chat.rev }), /Tehtävää ei voi sulkea: NO-CHECK/)
  const offer = await run('propose', { auto: 'links' })
  assert.deepEqual([offer.origin, offer.selected.length], ['testien nimet', 4])
  d = await accept({ auto: 'links' })
  assert.deepEqual(d.seen.items.map((i) => [i.target, i.check]), [
    ['R-1/C-1', 'tests/rain.test.mjs#R-1/C-1 rain can be chosen for a race'],
    ['R-1/C-2', 'tests/rain.test.mjs#R-1/C-2 rain reduces grip'],
    ['R-1/C-3', 'tests/rain.test.mjs#R-1/C-3 rain reduces visibility'],
    ['R-2/C-1', 'tests/rain.test.mjs#R-2/C-1 every player gets the same weather'],
  ])

  // 12 · The task closes on evidence. No test had to run again for the links: the run after the change still holds.
  assert.deepEqual([d.decision, hard(d), d.evidence.stale], ['warn', [], []])
  chat = await run('get', { id: chat.id })
  chat = await act(run('done', { id: chat.id, rev: chat.rev }))
  assert.match(chat.body.at(-1).text, /^Tehtävä suljettu · R-1\/C-1, R-1\/C-2, R-1\/C-3, R-2\/C-1/)
  const afterFeature = { ...m }

  // 13 · An unrelated new draft makes no evidence old and blocks nothing.
  d = await act(run('draft', { text: 'Varikkopysähdys kestää vähintään kaksi sekuntia.' }), { typed: 1 })
  assert.deepEqual([d.evidence.stale, d.evidence.rerun, hard(d)], [[], [], []])
  m.falseBlocks += hard(d).length

  // 14 · Ordinary refactoring: only the tests that import the changed module run again, and nothing asks for approval.
  put('src/physics.mjs', game['src/physics.mjs'].replace('Math.sqrt(radius * 9.81 * grip(tyre, weather))', 'Math.sqrt(9.81 * radius * grip(tyre, weather))'))
  d = await run('req')
  assert.deepEqual([d.evidence.stale.map((x) => x.file), codes(d, 'review')], [['tests/physics.test.mjs'], []])
  const all = (await run('profile')).node.length
  let ran = await verify(true)
  assert.deepEqual([ran.ok, ran.ran, ran.reused.length], [true, ['tests/physics.test.mjs'], all - 1])
  d = await run('req')
  m.falseBlocks += hard(d).length
  assert.deepEqual(hard(d), [])
  // The selective result is the one a complete run gives.
  const selective = d.criteria
  await run('verify')
  assert.deepEqual((await run('req')).criteria, selective)

  // 15 · An unintended regression: rain no longer reduces grip. It is caught by the worker path and by a direct edit.
  const bad = path.join(a.home, 'regression')
  await run('workcopy', { dir: bad })
  put('src/weather.mjs', text('src/weather.mjs').replace('wet: { grip: 0.7,', 'wet: { grip: 1,'), bad)
  chat = await run('candidate', { id: chat.id, rev: chat.rev, dir: bad })
  let at = chat.body.length - 1
  chat = await run('verify', { id: chat.id, rev: chat.rev, index: at })
  assert.equal(chat.body[at].report.ok, false)
  await assert.rejects(run('apply', { id: chat.id, rev: chat.rev, index: at, digest: chat.body[at].batch.id }), /Aja testit uudelleen ennen hyväksyntää/)
  m.regressions++
  const good = text('src/weather.mjs')
  put('src/weather.mjs', good.replace('wet: { grip: 0.7,', 'wet: { grip: 1,'))
  ran = await verify(true)
  d = await run('req')
  assert.deepEqual([ran.ok, ran.ran.includes('tests/rain.test.mjs'), codes(d, 'block')], [false, true, ['EVIDENCE-FAILED R-1/C-2']])
  m.regressions++
  put('src/weather.mjs', good)
  await verify(true)

  // 16 · A weakened test: a worker cannot bring a change to a protected test, and a direct edit needs review although every test passes.
  const weak = path.join(a.home, 'weak')
  await run('workcopy', { dir: weak })
  put('tests/race.test.mjs', game['tests/race.test.mjs'].replace('assert.equal(p.settings, race.settings)', 'assert.ok(p.settings)'), weak)
  await assert.rejects(run('candidate', { id: chat.id, rev: chat.rev, dir: weak }), /toteutustiedosto|Suojattu/)
  put('tests/race.test.mjs', game['tests/race.test.mjs'].replace('assert.equal(p.settings, race.settings)', 'assert.ok(p.settings)'))
  assert.equal((await verify(true)).ok, true)
  d = await run('req')
  assert.deepEqual([d.decision, codes(d, 'review')], ['review', ['TEST-CHANGED tests/race.test.mjs#every player races under the same settings']])
  assert.match(d.findings[0].message, /Suojattu testi muuttui|vähemmän tarkistuksia/)
  m.regressions++
  put('tests/race.test.mjs', game['tests/race.test.mjs'])
  await verify(true)

  // 17 · An intended change of a requirement. The accepted text stays in force until the decision,
  // the passing old test is not evidence of the new text, and the worker may change that test for the named requirement.
  const stricter = { format: 'fxtive-proposal', version: 1, request: 'Sateen pitää vähentää pitoa enemmän: 40 %.', items: [{ key: 'pito', by: 'user', op: 'change', ref: 'R-1/C-2', text: 'Sade vähentää renkaiden pitoa 40 % kuivaan säähän verrattuna.' }] }
  const change = await run('propose', { proposal: stricter })
  assert.deepEqual(
    [change.items[0].before, change.items[0].text, change.items[0].affects, change.items[0].renew],
    ['Sade vähentää renkaiden pitoa kuivaan säähän verrattuna.', stricter.items[0].text, { criteria: ['R-1/C-2'], tests: ['tests/rain.test.mjs#R-1/C-2 rain reduces grip'], components: [] }, ['tests/rain.test.mjs#R-1/C-2 rain reduces grip']],
  )
  assert.equal(crit(await run('req'), 'R-1/C-2').accepted.text, 'Sade vähentää renkaiden pitoa kuivaan säähän verrattuna.')
  d = await act(run('propose', { proposal: stricter, confirm: change.token }), { approval: true, typed: 1 })
  assert.deepEqual([crit(d, 'R-1/C-2').accepted.version, codes(d, 'block')], [3, ['EVIDENCE-UNASSESSED R-1/C-2']])
  await delegate('Muuta sateen pito vaatimuksen R-1/C-2 mukaiseksi.', ['R-1'], (copy) => {
    put('src/weather.mjs', text('src/weather.mjs', copy).replace('wet: { grip: 0.7,', 'wet: { grip: 0.6,'), copy)
    put('tests/rain.test.mjs', rainTests('0.6'), copy)
  })
  d = await run('req')
  assert.deepEqual([hard(d), crit(d, 'R-1/C-2').accepted.verification, crit(d, 'R-1/C-2').accepted.checks[0].coverage], [[], 'passed', 'unknown'])

  // 18 · A proposal to retire an old requirement. Declining leaves it in force. Deleted code or tests never retire anything.
  const retire = { format: 'fxtive-proposal', version: 1, origin: 'testimalli', items: [{ key: 'pois', by: 'agent', op: 'retire', ref: 'OBS-4', why: 'R-2 kattaa saman asian.' }] }
  const offered = await run('propose', { proposal: retire })
  assert.deepEqual([offered.selected, offered.items[0].protected, offered.items[0].affects.tests], [[], true, ['tests/race.test.mjs#every player races under the same settings']])
  assert.equal(crit(await run('req'), 'OBS-4/C-1').intent, 'accepted')
  fs.rmSync(path.join(dir, 'tests/race.test.mjs'))
  // A deleted test file is a finding. The status is still answered.
  d = await run('req').catch((e) => ({ error: e.message }))
  assert.equal(d.error, undefined)
  assert.deepEqual([crit(d, 'OBS-4/C-1').intent, crit(d, 'OBS-4/C-1').accepted.protected, d.decision], ['accepted', true, 'block'])
  assert.ok(codes(d).includes('TEST-REMOVED tests/race.test.mjs#every player races under the same settings'))
  m.regressions++
  put('tests/race.test.mjs', game['tests/race.test.mjs'])
  await verify(true)

  // 19 · An interrupted and a concurrent approval. What the person was shown is no longer the whole change, so nothing is approved.
  await run('draft', { ref: 'R-2/C-1', text: 'Kaikilla pelaajilla on samat sää- ja rataolosuhteet.' })
  const shown = await run('approve')
  const window2 = createEngine({ projects: [a.p], db: a.db, edit: true, trust: a.trust, operator: 'toinen ikkuna' })
  await window2.execute({ v: 1, project: a.p.id, op: 'draft', ref: 'R-1/C-3', text: 'Sade heikentää näkyvyyttä vähintään 30 %.' })
  await assert.rejects(run('approve', { confirm: shown.token, reason: 'Vanha näkymä' }), /Hyväksyttävä muutos vaihtui/)
  await window2.close()
  d = await run('req')
  assert.deepEqual([crit(d, 'R-2/C-1').accepted.text, crit(d, 'R-1/C-3').accepted.text], ['Kaikilla pelaajilla on samat sääolosuhteet.', 'Sade heikentää näkyvyyttä kuivaan säähän verrattuna.'])
  // The person declines both: the register goes back and nothing is left half done.
  await run('draft', { ref: 'R-2/C-1', text: 'Kaikilla pelaajilla on samat sääolosuhteet.' })
  await run('draft', { ref: 'R-1/C-3', text: 'Sade heikentää näkyvyyttä kuivaan säähän verrattuna.' })
  d = await run('req')
  assert.deepEqual(hard(d), [])

  // 20 · The same project on a second machine: the accepted state arrives as a file and is taken in with one confirmation.
  const bundle = await act(run('carry'))
  const files = Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((n) => fs.statSync(path.join(dir, n)).isFile()).map((n) => [n, text(n)]))
  const b = machine('b', files)
  const arriving = await b.run('carry', { bundle })
  assert.deepEqual([arriving.state, arriving.conflicts], ['new', []])
  await act(b.run('carry', { bundle, confirm: arriving.token }), { approval: true })
  await b.run('verify')
  m.actions++
  const there = await b.run('req'),
    here_ = await run('req')
  assert.deepEqual([there.decision, there.criteria, there.findings], [here_.decision, here_.criteria, here_.findings])

  // 21 · The view for Software Atlas: valid against the published schema, readable, and it says no more than the decision.
  const view = await act(run('export'))
  const schema = JSON.parse(fs.readFileSync(path.join(here, '../../contract/fxtive-trace-2.schema.json'), 'utf8'))
  assert.equal(valid(schema, view), '')
  assert.deepEqual(readView(view).broken, [])
  for (const c of here_.criteria) assert.equal(view.items.find((i) => i.ref.id === 'criterion:' + c.ref).axes.verification, (c.accepted || c.proposed).verification, c.ref)
  assert.deepEqual(view, await b.run('export'))

  // What it cost. The limits are part of the test: more effort than this is a regression of usability.
  const report = {
    onboardingSteps: m.onboarding,
    userActionsFromRequestToClosedTask: afterFeature.actions - beforeFeature.actions,
    requirementDecisionsFromRequestToClosedTask: afterFeature.approvals - beforeFeature.approvals,
    changeSetsAppliedFromRequestToClosedTask: afterFeature.applied - beforeFeature.applied,
    sentencesTypedForTheFeature: afterFeature.typed - beforeFeature.typed,
    registerEntriesWrittenByHand: 0,
    testFilesRun: m.testFiles,
    testFilesRunIfAlwaysComplete: m.complete,
    testFilesRunNeedlessly: m.needless,
    draftingPromptBytes: m.prompt,
    workerContextBytes: m.context,
    regressionsCaught: m.regressions,
    unfoundedBlocks: m.falseBlocks,
    userActionsInAll: m.actions,
    approvalsInAll: m.approvals,
  }
  t.diagnostic('trial ' + JSON.stringify(report))
  if (process.env.FX_TRIAL_REPORT) fs.writeFileSync(process.env.FX_TRIAL_REPORT, JSON.stringify(report, null, 2) + '\n')
  assert.equal(report.onboardingSteps, 3)
  assert.ok(report.userActionsFromRequestToClosedTask <= 10, JSON.stringify(report))
  assert.ok(report.requirementDecisionsFromRequestToClosedTask <= 2 && report.changeSetsAppliedFromRequestToClosedTask <= 2, JSON.stringify(report))
  assert.ok(report.testFilesRunNeedlessly === 0 && report.testFilesRun < report.testFilesRunIfAlwaysComplete, JSON.stringify(report))
  assert.equal(report.sentencesTypedForTheFeature, 2)
  assert.equal(report.unfoundedBlocks, 0)
  assert.equal(report.regressionsCaught, 4)
  assert.ok(report.draftingPromptBytes < 4000 && report.workerContextBytes.every((n) => n < 3000), JSON.stringify(report))
})
