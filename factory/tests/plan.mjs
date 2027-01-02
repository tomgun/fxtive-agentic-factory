import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { emptyPlan, valid, change, view, lines, words } from '../plan.mjs'
import { planStore, trustStore } from '../ledger.mjs'
import { project } from '../project.mjs'
import { store as chats } from '../store.mjs'
import { createEngine } from '../commands.mjs'
import { snapshot } from '../verify.mjs'

// The fictional billing project: R-17 allows 100 rows, T100 passed, T101 was never run and a guide says 200.
const crit = (ref, verification, more = {}) => ({ ref, requirement: ref.split('/')[0], intent: 'accepted', accepted: true, pending: false, text: 'Kriteeri ' + ref, verification, ...more })
const billing = () => ({
  requirements: [
    { id: 'R-17', intent: 'accepted', text: 'Tuonti hyväksyy täsmälleen 100 riviä.', depends: [] },
    { id: 'R-18', intent: 'accepted', text: 'Lasku saa juoksevan numeron.', depends: [] },
    { id: 'R-19', intent: 'draft', text: 'Tuonti näyttää edistymisen.', depends: ['R-17'], author: 'agent' },
    { id: 'R-20', intent: 'retired', text: 'Vanha vienti.', depends: [] },
  ],
  criteria: [crit('R-17/C-1', 'passed'), crit('R-17/C-2', 'missing', { because: 'Testitiedosto ei ole testivalinnassa.' }), crit('R-18/C-1', 'passed'), crit('R-18/C-2', 'passed'), crit('R-19/C-1', 'unlinked', { intent: 'draft', accepted: false }), crit('R-20/C-1', 'retired', { intent: 'retired' })],
  findings: [
    { level: 'block', code: 'EVIDENCE-MISSING', about: 'R-17/C-2', message: 'Tarkistusta ei ole ajettu.' },
    { level: 'warn', code: 'DOC-CONFLICT', about: 'R-17/C-1', message: 'docs/ohje.md väittää 200. Hyväksytty: 100.' },
  ],
  tasks: [],
})
const apply = (plan, ...cs) => cs.reduce((p, c) => change(p, c, 5), plan)
test('a project nobody has arranged shows its requirements with what is shown to work, what needs attention and why', () => {
  const v = view(emptyPlan('p'), billing())
  assert.deepEqual(v.totals, { requirements: 3, verified: 1, attention: 1, unverified: 0, planned: 1, features: 0, ideas: 0, later: 0 })
  assert.deepEqual(v.unsorted.map((r) => [r.id, r.status]), [['R-17', 'attention'], ['R-18', 'verified'], ['R-19', 'planned']])
  // The conflict with the guide is the reason, and the missing run stays visible in the detail beside it.
  assert.match(v.unsorted[0].reason, /200/)
  assert.deepEqual(v.unsorted[2].waits, ['R-17'])
  const d = view(emptyPlan('p'), billing(), { open: 'requirement:R-17' }).detail
  assert.deepEqual(d.criteria.map((c) => [c.ref, c.verification, c.because]), [['R-17/C-1', 'passed', undefined], ['R-17/C-2', 'missing', 'Testitiedosto ei ole testivalinnassa.']])
  assert.deepEqual(d.findings.map((f) => f.code), ['EVIDENCE-MISSING', 'DOC-CONFLICT'])
  // Who worded the text is said where the register knows it, as its own fact beside the standing. Where it does not, nothing is said.
  const worded = (id) => view(emptyPlan('p'), { ...billing(), requirements: billing().requirements.map((r) => (r.id === 'R-19' && id ? { ...r, author: id } : r)) }, { open: 'requirement:R-19' })
  assert.deepEqual([d.author, d.wording, worded().detail.author, worded().detail.wording, worded().detail.status], ['', '', 'agent', 'Tekstin muotoili agentti.', 'planned'])
  assert.deepEqual([worded('mixed').detail.wording, worded('human').detail.wording, worded('joku').detail.wording, worded('joku').detail.author], ['Tekstin muotoilivat agentti ja ihminen yhdessä.', 'Tekstin muotoili ihminen.', '', ''])
  assert.match(lines(worded(), 'laskutus').join('\n'), /\n  Tekstin muotoili agentti\.\n/)
  assert.doesNotMatch(lines(view(emptyPlan('p'), billing(), { open: 'requirement:R-17' }), 'laskutus').join('\n'), /muotoili/)
  // Without the conflict the same requirement is accepted behaviour that is not yet shown, not a problem and not work under way.
  const calm = { ...billing(), findings: billing().findings.slice(0, 1) }
  assert.deepEqual([view(emptyPlan('p'), calm).unsorted[0].status, view(emptyPlan('p'), calm).unsorted[0].reason], ['unverified', 'R-17/C-2: testiä ei ole ajettu'])
  const failing = { ...billing(), criteria: billing().criteria.map((c) => (c.ref === 'R-18/C-2' ? { ...c, verification: 'failed' } : c)) }
  assert.deepEqual([view(emptyPlan('p'), failing).unsorted[1].status, view(emptyPlan('p'), failing).unsorted[1].reason], ['attention', 'R-18/C-2: testi epäonnistuu'])
  const text = lines(v, 'laskutus').join('\n')
  assert.match(text, /^laskutus · 3 vaatimusta: 1 osoitettu · 1 vaatii huomiota · 1 suunniteltu/)
  assert.match(text, /\n  R-18  Lasku saa juoksevan numeron\. · Osoitettu\n/)
  assert.doesNotMatch(text, /R-20/)
})
test('features group requirements by reference: a proven feature stays proven when an idea arrives, a shared requirement is counted once, and a broken link is shown', () => {
  let plan = apply(emptyPlan('p'), { do: 'area', name: 'Tuonti' }, { do: 'feature', name: 'CSV-tuonti', area: 'a1' }, { do: 'feature', name: 'Laskun numerointi' }, { do: 'feature', name: 'Raportit' })
  plan = apply(plan, { do: 'link', feature: 'f2', requirement: 'R-17' }, { do: 'link', feature: 'f3', requirement: 'R-18' }, { do: 'link', feature: 'f2', requirement: 'R-18' }, { do: 'link', feature: 'f3', requirement: 'R-99' }, { do: 'idea', text: 'Tue myös Excel-tiedostoja', feature: 'f3' })
  const v = view(plan, billing())
  const rows = [...v.areas[0].features, ...v.loose]
  assert.deepEqual(rows.map((f) => [f.name, f.status, f.requirements, f.ideas, f.broken]), [['CSV-tuonti', 'attention', 2, 0, []], ['Laskun numerointi', 'verified', 1, 1, ['R-99']], ['Raportit', 'planned', 0, 0, []]])
  assert.match(rows[0].reason, /^R-17 · .*200/)
  assert.equal(v.totals.requirements, 3)
  assert.deepEqual(v.unsorted.map((r) => r.id), ['R-19'])
  assert.deepEqual(view(plan, billing(), { open: 'requirement:R-18' }).detail.also, ['CSV-tuonti', 'Laskun numerointi'])
  // The text of a requirement is never copied into the plan: only its id is kept.
  assert.doesNotMatch(JSON.stringify(plan), /100 riviä|juoksevan/)
  assert.throws(() => change(plan, { do: 'link', feature: 'f2', requirement: 'R-17' }), /on jo tässä/)
  assert.throws(() => change(plan, { do: 'link', feature: 'f9', requirement: 'R-17' }), /Anna ominaisuus/)
  assert.throws(() => change(plan, { do: 'area', name: 'tuonti' }), /Samanniminen/)
  // A removed feature gives its ideas back to the inbox, and work in progress is said beside the status, not instead of it.
  const gone = change(plan, { do: 'feature-remove', id: 'f3' })
  assert.deepEqual(view(gone, billing()).inbox.map((i) => i.text), ['Tue myös Excel-tiedostoja'])
  const busy = view(plan, { ...billing(), tasks: [{ chat: 'c1', title: 'Numerointi', stage: 2, label: 'Toteutus', criteria: ['R-18/C-1'] }] })
  assert.deepEqual([busy.loose[0].status, busy.loose[0].working, busy.areas[0].features[0].working], ['verified', true, true])
  const text = lines(view(plan, billing()), 'laskutus').join('\n')
  assert.match(text, /Tuonti \(a1\)\n  f2  CSV-tuonti · Huomiota · 2 vaatimusta · R-17 · /)
  assert.match(text, /f3  Laskun numerointi · Osoitettu · 1 vaatimus · 1 idea · Vaatimus on osoitettu testeillä\. · viite katkennut: R-99/)
})
test('an idea is one line with its source, lives in the inbox or on a feature, and can be put off, dropped, reopened or turned into requirements', () => {
  let plan = apply(emptyPlan('p'), { do: 'feature', name: 'Tuonti' }, { do: 'idea', text: '  Nosta raja 200 riviin  ', source: { kind: 'person', chat: 'c7' } }, { do: 'idea', text: 'Lokita kesto', source: { kind: 'agent', chat: 'c8' } })
  assert.deepEqual(plan.shared.ideas.map((i) => [i.id, i.text, i.feature, i.state, i.source, i.at]), [['i2', 'Nosta raja 200 riviin', null, 'open', { kind: 'person', chat: 'c7' }, 5], ['i3', 'Lokita kesto', null, 'open', { kind: 'agent', chat: 'c8' }, 5]])
  for (const bad of ['', ' ', 'a\nb', 'x'.repeat(301)]) assert.throws(() => change(plan, { do: 'idea', text: bad }), /yhdellä rivillä/)
  assert.throws(() => change(plan, { do: 'idea', text: 'x', feature: 'f9' }), /Ominaisuutta ei ole/)
  plan = apply(plan, { do: 'idea-move', id: 'i2', feature: 'f1' }, { do: 'idea-state', id: 'i3', state: 'later' })
  let v = view(plan, billing())
  assert.deepEqual([v.inbox.length, v.loose[0].ideas, v.totals.ideas, v.totals.later], [0, 1, 1, 1])
  assert.match(lines(v).join('\n'), /Myöhemmäksi siirrettyjä ideoita: 1/)
  // A put-off idea is found again by search and can be reopened.
  assert.deepEqual(view(plan, billing(), { find: 'kesto' }).found.map((f) => [f.ref, f.status]), [['idea:i3', 'later']])
  plan = apply(plan, { do: 'idea-state', id: 'i3', state: 'open' }, { do: 'idea-became', id: 'i2', requirements: ['R-21', 'R-22'] }, { do: 'idea-became', id: 'i2', requirements: ['R-22', 'R-23'] })
  const made = plan.shared.ideas[0]
  assert.deepEqual([made.state, made.became, made.source], ['done', ['R-21', 'R-22', 'R-23'], { kind: 'person', chat: 'c7' }])
  assert.throws(() => change(plan, { do: 'idea-state', id: 'i2', state: 'done' }), /open, later tai dropped/)
  // Search reaches everything, finished and retired work included, by id, text and criterion text.
  assert.deepEqual(view(plan, billing(), { find: 'r-20' }).found.map((f) => [f.ref, f.status]), [['requirement:R-20', 'retired']])
  assert.deepEqual(view(plan, billing(), { find: 'Kriteeri R-18/C-2' }).found.map((f) => f.ref), ['requirement:R-18'])
  assert.deepEqual(view(plan, billing(), { find: 'tuonti' }).found.map((f) => f.ref), ['feature:f1', 'requirement:R-17', 'requirement:R-19'])
})
test('the Next list is the person\'s own order: nothing is added twice or reordered for them, and a thing that changed says so', () => {
  let plan = apply(emptyPlan('p'), { do: 'feature', name: 'Tuonti' }, { do: 'idea', text: 'Nosta raja 200 riviin' }, { do: 'next-add', ref: 'requirement:R-18' }, { do: 'next-add', ref: 'idea:i2' }, { do: 'next-add', ref: 'requirement:R-19' }, { do: 'next-add', ref: 'feature:f1', first: true })
  assert.deepEqual(plan.personal.next, ['feature:f1', 'requirement:R-18', 'idea:i2', 'requirement:R-19'])
  assert.throws(() => change(plan, { do: 'next-add', ref: 'idea:i2' }), /on jo Seuraavaksi/)
  assert.throws(() => change(plan, { do: 'next-add', ref: 'idea:i9' }), /avoimen idean/)
  assert.throws(() => change(plan, { do: 'next-add', ref: 'tehtävä:1' }), /Anna kohde/)
  plan = apply(plan, { do: 'next-move', ref: 'idea:i2', to: 0 }, { do: 'next-move', ref: 'feature:f1', to: 99 })
  assert.deepEqual(plan.personal.next, ['idea:i2', 'requirement:R-18', 'requirement:R-19', 'feature:f1'])
  // The shared arrangement is untouched by ordering: only the personal part changed.
  assert.deepEqual(plan.shared, apply(emptyPlan('p'), { do: 'feature', name: 'Tuonti' }, { do: 'idea', text: 'Nosta raja 200 riviin' }).shared)
  let v = view(plan, { ...billing(), requirements: billing().requirements.filter((r) => r.id !== 'R-19') })
  assert.deepEqual(v.next.map((n) => [n.ref, n.status, n.settled]), [['idea:i2', 'idea', undefined], ['requirement:R-18', 'verified', true], ['requirement:R-19', 'gone', undefined], ['feature:f1', 'planned', undefined]])
  assert.match(lines(v).join('\n'), /2\. R-18  Lasku saa juoksevan numeron\. · Osoitettu · valmis, voit poistaa listalta/)
  assert.equal(view(plan, billing()).next[2].reason, 'Odottaa: R-17')
  // An idea that is dropped or became a requirement leaves the list, and so does a removed feature.
  plan = apply(plan, { do: 'idea-state', id: 'i2', state: 'dropped' }, { do: 'feature-remove', id: 'f1' }, { do: 'next-remove', ref: 'requirement:R-19' })
  assert.deepEqual(plan.personal.next, ['requirement:R-18'])
  for (let i = 0; i < 29; i++) plan = change(plan, { do: 'next-add', ref: 'requirement:X-' + i })
  assert.throws(() => change(plan, { do: 'next-add', ref: 'requirement:X-99' }), /on jo 30 kohdetta/)
})
test('one suggestion with its reason: the start view\'s waiting decision first, then what is wrong, unproven or planned, and a skip holds until the reason changes', () => {
  const plan = emptyPlan('p')
  const step = { text: 'Katselmoi ja yhdistä muutos · Numerointi', action: { do: 'land', chat: 'c1' } }
  assert.deepEqual(view(plan, { ...billing(), step }).suggestion, { text: step.text, action: step.action, key: 'step:' + step.text })
  let v = view(plan, billing())
  assert.deepEqual([v.suggestion.ref, v.suggestion.why], ['requirement:R-17', v.unsorted[0].reason])
  assert.match(lines(v).join('\n'), /Ehdotus seuraavaksi: R-17 · .*\n  Nosta listalle: \/next add R-17 · ohita: \/next skip/)
  // On the Next list already: the next candidate is offered instead.
  assert.equal(view(change(plan, { do: 'next-add', ref: 'requirement:R-17' }), billing()).suggestion.ref, 'requirement:R-19')
  // A skipped suggestion makes room for the next one, and when all are skipped there is none.
  let skipped = change(plan, { do: 'skip', key: v.suggestion.key })
  assert.equal(view(skipped, billing()).suggestion.ref, 'requirement:R-19')
  const all = change(skipped, { do: 'skip', key: view(skipped, billing()).suggestion.key })
  assert.equal(view(all, billing()).suggestion, null)
  // A waiting decision that was skipped also gives way, and a long one still has a key that can be skipped.
  const long = { text: 'Katselmoi ja yhdistä muutos · ' + 'x'.repeat(400), action: { do: 'land', chat: 'c1' } }
  const key = view(plan, { ...billing(), step: long }).suggestion.key
  assert.ok(key.length <= 200)
  assert.equal(view(change(plan, { do: 'skip', key }), { ...billing(), step: long }).suggestion.ref, 'requirement:R-17')
  // The same requirement for a new reason is offered again.
  const calm = { ...billing(), findings: [] }
  assert.deepEqual([view(skipped, calm).suggestion.ref, view(skipped, calm).suggestion.why], ['requirement:R-17', 'R-17/C-2: testiä ei ole ajettu'])
  const quiet = { requirements: [], criteria: [], findings: [], tasks: [] }
  assert.equal(view(plan, quiet).suggestion, null)
  assert.equal(view(change(plan, { do: 'idea', text: 'Eka idea' }), quiet).suggestion.ref, 'idea:i1')
  assert.match(lines(view(plan, quiet), 'tyhjä').join('\n'), /^tyhjä · ei vielä vaatimuksia\n\nSeuraavaksi: lista on tyhjä/)
})
test('the plan is stored outside the project, written whole from the revision it was made on, and never for another project', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx-plan-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const store = planStore(dir, { emptyPlan, valid })
  const p = { id: 'abc' }
  assert.deepEqual(store.load(p), emptyPlan('abc'))
  assert.deepEqual(fs.readdirSync(dir), [])
  const one = store.apply(p, 0, (now) => change(now, { do: 'idea', text: 'Eka' }, 1))
  assert.deepEqual([one.rev, store.load(p).shared.ideas.map((i) => i.text)], [1, ['Eka']])
  // Two windows that saw the same revision: the second is told to look again, and the first one's idea is kept.
  assert.throws(() => store.apply(p, 0, (now) => change(now, { do: 'idea', text: 'Toka' }, 1)), /muuttui toisessa ikkunassa/)
  assert.deepEqual(store.load(p).shared.ideas.map((i) => i.text), ['Eka'])
  // A change that is refused or breaks off leaves the stored plan as it was, with no lock or half-written file behind.
  assert.throws(() => store.apply(p, 1, (now) => change(now, { do: 'idea', text: '' })), /yhdellä rivillä/)
  assert.throws(() => store.apply(p, 1, () => { throw Error('katkesi') }), /katkesi/)
  assert.throws(() => store.apply(p, 1, (now) => ({ ...now, shared: { ...now.shared, ideas: 'rikki' } })), /Muutos ei kelpaa/)
  assert.deepEqual([fs.readdirSync(dir), store.load(p).rev], [['abc.json'], 1])
  const mode = fs.statSync(path.join(dir, 'abc.json')).mode & 0o777
  assert.equal(mode & 0o077, 0)
  // A plan copied from another project, or a damaged one, is refused and not overwritten.
  fs.copyFileSync(path.join(dir, 'abc.json'), path.join(dir, 'other.json'))
  assert.throws(() => store.load({ id: 'other' }), /kuuluu toiseen projektiin/)
  assert.throws(() => store.apply({ id: 'other' }, 1, (now) => now), /kuuluu toiseen projektiin/)
  fs.writeFileSync(path.join(dir, 'bad.json'), '{"schema":1,')
  assert.throws(() => store.load({ id: 'bad' }), /ei kelpaa/)
  assert.equal(fs.readFileSync(path.join(dir, 'bad.json'), 'utf8'), '{"schema":1,')
  assert.ok(valid(store.load(p), 'abc') && !valid({ ...store.load(p), schema: 2 }, 'abc') && !valid(store.load(p), 'x'))
})
test('a thousand small items open and search quickly, count each shared requirement once, and give the same view for the same input', () => {
  let plan = emptyPlan('p')
  for (let a = 0; a < 8; a++) plan = change(plan, { do: 'area', name: 'Alue ' + a })
  for (let f = 0; f < 80; f++) plan = change(plan, { do: 'feature', name: 'Ominaisuus ' + f, area: 'a' + ((f % 8) + 1) })
  const facts = { requirements: [], criteria: [], findings: [], tasks: [] }
  for (let r = 0; r < 1000; r++) {
    const id = 'T-' + r
    facts.requirements.push({ id, intent: 'accepted', text: 'Tehtävä ' + r + (r % 97 ? '' : ' erikoinen'), depends: [] })
    facts.criteria.push(crit(id + '/C-1', r % 5 ? 'passed' : 'missing'))
    plan = change(plan, { do: 'link', feature: 'f' + (9 + (r % 80)), requirement: id })
    // Every tenth is shared by a second feature.
    if (r % 10 === 0) plan = change(plan, { do: 'link', feature: 'f' + (9 + ((r + 1) % 80)), requirement: id })
    if (r % 4 === 0) plan = change(plan, { do: 'idea', text: 'Idea ' + r, feature: 'f' + (9 + (r % 80)) })
  }
  const started = performance.now()
  const v = view(plan, facts)
  const found = view(plan, facts, { find: 'erikoinen' }).found
  const took = performance.now() - started
  assert.deepEqual([v.totals.requirements, v.totals.verified, v.totals.unverified, v.totals.features, v.totals.ideas, v.unsorted.length], [1000, 800, 200, 80, 250, 0])
  assert.equal(v.areas.flatMap((a) => a.features).reduce((n, f) => n + f.requirements, 0), 1100)
  assert.equal(found.length, 11)
  assert.ok(took < 1500, 'opening and searching took ' + Math.round(took) + ' ms')
  assert.deepEqual(view(plan, facts), v)
  // One changed source changes exactly its own feature rows.
  const moved = { ...facts, criteria: facts.criteria.map((c) => (c.ref === 'T-7/C-1' ? { ...c, verification: 'failed' } : c)) }
  const rows = (x) => x.areas.flatMap((a) => a.features)
  const differs = rows(view(plan, moved)).filter((f, i) => JSON.stringify(f) !== JSON.stringify(rows(v)[i])).map((f) => f.id)
  assert.deepEqual(differs, ['f16'])
  assert.ok(Object.keys(words).length)
})

// The fictional billing project on disk, as in the contract example: only T100 is in the test selection.
const head = "import {test} from 'node:test';import assert from 'node:assert/strict';import {importRows} from '../src/importer.mjs'\n"
const sources = {
  'src/importer.mjs': "import {limit} from './limits.mjs'\nexport function importRows(rows){\n  if(rows.length>limit) throw new RangeError('too many rows')\n  return rows.length\n}\n",
  'src/limits.mjs': 'export const limit = 100\n',
  'tests/accept.test.mjs': head + "test('T100 accepts exactly 100 rows',()=>assert.equal(importRows(Array(100).fill(0)),100))\n",
  'tests/reject.test.mjs': head + "test('T101 rejects 101 rows',()=>assert.throws(()=>importRows(Array(101).fill(0)),RangeError))\n",
  'docs/ohje.md': '# Tuonti\n\n[R-17/C-1] Tuonti hyväksyy täsmälleen 200 riviä.\n',
  'fxtive.tests.json': JSON.stringify({ schema: 1, node: ['tests/accept.test.mjs'], minTests: 1 }),
  'fxtive.requirements.json': JSON.stringify({
    schema: 1,
    project: 'laskutus-esimerkki',
    requirements: [
      {
        id: 'R-17',
        author: 'mixed',
        text: 'Laskurivien tuonnilla on kiinteä yläraja.',
        source: 'docs/ohje.md',
        criteria: [
          { id: 'C-1', text: 'Tuonti hyväksyy täsmälleen 100 riviä.', checks: ['tests/accept.test.mjs#T100 accepts exactly 100 rows'], components: ['src/importer.mjs'], protected: true },
          { id: 'C-2', text: 'Tuonti hylkää 101 riviä.', checks: ['tests/reject.test.mjs#T101 rejects 101 rows'], components: ['src/importer.mjs'], protected: true },
        ],
      },
    ],
  }),
}
test('billing: a change idea goes to the head of the Next list and survives reopening, while the accepted 100, the conflict and the missing run stay, and an old pass is not shown as proof of a new text', async (t) => {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'fx-plan-engine-'))
  const dir = path.join(home, 'laskutus')
  for (const [name, text] of Object.entries(sources)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), text)
  }
  const p = project(dir),
    db = chats(':memory:')
  const engines = []
  const open = () => {
    const engine = createEngine({ projects: [p], db, edit: true, allowNode: true, operator: 'tarkastaja', trust: trustStore(path.join(home, '.fxtive', 'trust')), plans: planStore(path.join(home, '.fxtive', 'plan'), { emptyPlan, valid }) })
    engines.push(engine)
    return (op, args = {}) => engine.execute({ v: 1, project: p.id, op, ...args })
  }
  t.after(async () => {
    for (const e of engines) await e.close()
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  let run = open()
  await run('baseline', { confirm: (await run('baseline')).token, reason: 'Lähtötaso katsottu' })
  await run('verify')
  const trusted = () => fs.readFileSync(path.join(home, '.fxtive', 'trust', p.id + '.json'), 'utf8')
  const before = { digest: snapshot(p).digest, trust: trusted(), view: JSON.stringify(await run('export')) }
  let v = await run('plan')
  assert.deepEqual([v.name, v.rev, v.totals.requirements, v.unsorted.map((r) => [r.id, r.status])], ['laskutus', 0, 1, [['R-17', 'attention']]])
  assert.match(v.unsorted[0].reason, /200/)
  await assert.rejects(run('plan', { change: { do: 'idea', text: 'Nosta tuonnin raja 200 riviin' } }), /näkymän version/)
  v = await run('plan', { rev: v.rev, change: { do: 'idea', text: 'Nosta tuonnin raja 200 riviin' } })
  v = await run('plan', { rev: v.rev, change: { do: 'next-add', ref: 'requirement:R-17' } })
  v = await run('plan', { rev: v.rev, change: { do: 'next-add', ref: 'idea:i1', first: true } })
  // A new reference is made only to a requirement that exists.
  await assert.rejects(run('plan', { rev: v.rev, change: { do: 'next-add', ref: 'requirement:R-99' } }), /ei ole rekisterissä: R-99/)
  await assert.rejects(run('plan', { rev: v.rev, change: { do: 'idea-became', id: 'i1', requirements: ['R-17', 'X-1'] } }), /ei ole rekisterissä: X-1/)
  // A window that still shows the old revision cannot write over these.
  await assert.rejects(run('plan', { rev: 0, change: { do: 'idea', text: 'Toisesta ikkunasta' } }), /muuttui toisessa ikkunassa/)
  run = open()
  v = await run('plan', { open: 'requirement:R-17' })
  assert.deepEqual(v.next.map((n) => [n.ref, n.status]), [['idea:i1', 'idea'], ['requirement:R-17', 'attention']])
  assert.deepEqual(v.inbox.map((i) => i.text), ['Nosta tuonnin raja 200 riviin'])
  assert.deepEqual(v.detail.criteria.map((c) => [c.ref, c.text, c.intent, c.verification]), [['R-17/C-1', 'Tuonti hyväksyy täsmälleen 100 riviä.', 'accepted', 'passed'], ['R-17/C-2', 'Tuonti hylkää 101 riviä.', 'accepted', 'missing']])
  assert.deepEqual(v.detail.findings.map((f) => f.code).sort(), ['DOC-CONFLICT', 'EVIDENCE-MISSING'])
  assert.equal(v.detail.wording, 'Tekstin muotoilivat agentti ja ihminen yhdessä.')
  assert.match(v.lines.join('\n'), /R-17\/C-2 · Tuonti hylkää 101 riviä\. · testiä ei ole ajettu \(Testitiedosto/)
  // Arranging changed nothing that is trusted: not the project, not the approvals or evidence, not what another tool reads.
  assert.deepEqual({ digest: snapshot(p).digest, trust: trusted(), view: JSON.stringify(await run('export')) }, before)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['docs', 'fxtive.requirements.json', 'fxtive.tests.json', 'src', 'tests'])
  // An area and a feature are what another tool may read: they go along as one field of their own, with their stored ids, and nothing else in the view moves.
  v = await run('plan')
  v = await run('plan', { rev: v.rev, change: { do: 'area', name: 'Tuonti' } })
  v = await run('plan', { rev: v.rev, change: { do: 'feature', name: 'Rivirajat', area: v.areas[0].id } })
  v = await run('plan', { rev: v.rev, change: { do: 'link', feature: v.areas[0].features[0].id, requirement: 'R-17' } })
  const { organization, ...rest } = await run('export')
  assert.deepEqual(organization, { basis: 'claim', areas: [{ id: v.areas[0].id, title: 'Tuonti' }], features: [{ id: v.areas[0].features[0].id, areaId: v.areas[0].id, title: 'Rivirajat', requirements: [{ project: rest.project.id, source: 'workdir', id: 'requirement:R-17' }] }] })
  assert.deepEqual({ digest: snapshot(p).digest, trust: trusted(), view: JSON.stringify(rest) }, before)
  // The new text is accepted. The test is the one written for 100, so its pass is not proof of 200.
  await run('draft', { ref: 'R-17/C-1', text: 'Tuonti hyväksyy täsmälleen 200 riviä.' })
  const seen = await run('approve')
  await run('approve', { confirm: seen.token, reason: 'Raja nostetaan' })
  v = await run('plan', { open: 'requirement:R-17' })
  const c1 = v.detail.criteria[0]
  assert.deepEqual([c1.text, c1.intent, c1.verification], ['Tuonti hyväksyy täsmälleen 200 riviä.', 'accepted', 'unassessed'])
  assert.notEqual(v.detail.status, 'verified')
  assert.deepEqual(v.next.map((n) => n.ref), ['idea:i1', 'requirement:R-17'])
  // An engine without a plan store has no such command, and a plan never answers for another project.
  const bare = createEngine({ projects: [p], db })
  engines.push(bare)
  await assert.rejects(bare.execute({ v: 1, project: p.id, op: 'plan' }), /estetty/)
  await assert.rejects(run('plan', { project: 'toinen' }), /./)
})

test('a feature says truthfully how much of it is shown, a requirement waits for everything it rests on, and search gives every kind its room', () => {
  const facts = billing()
  let plan = apply(emptyPlan('p'), { do: 'area', name: 'Tuonti' }, { do: 'feature', name: 'Numerointi ja edistyminen', area: 'a1' }, { do: 'link', feature: 'f2', requirement: 'R-18' }, { do: 'link', feature: 'f2', requirement: 'R-19' })
  // Shown to work, with more planned: both are said, and never that everything is shown.
  const f = view(plan, facts).areas[0].features[0]
  assert.deepEqual([f.status, f.reason, f.whole], ['verified', '1/2 vaatimusta on osoitettu testeillä, 1 on suunniteltu.', false])
  assert.match(lines(view(plan, facts)).join('\n'), /Osoitettu · 2 vaatimusta · 1\/2 vaatimusta on osoitettu testeillä, 1 on suunniteltu\./)
  // R-21 is itself shown but rests on R-19, which rests on R-17: it waits, and is not called settled on the Next list.
  const chain = { ...facts, requirements: [...facts.requirements, { id: 'R-21', intent: 'accepted', text: 'Edistyminen näkyy lokissa.', depends: ['R-19'] }, { id: 'R-22', intent: 'accepted', text: 'Kehä.', depends: ['R-22'] }, { id: 'R-23', intent: 'accepted', text: 'Loki säilyy.', depends: ['R-21'] }], criteria: [...facts.criteria, crit('R-21/C-1', 'passed'), crit('R-22/C-1', 'passed'), crit('R-23/C-1', 'passed')] }
  plan = change(plan, { do: 'next-add', ref: 'requirement:R-21' })
  const v = view(plan, chain)
  assert.deepEqual([v.unsorted.find((r) => r.id === 'R-21').waits, v.unsorted.find((r) => r.id === 'R-22').waits, v.next[0].status, v.next[0].settled, v.next[0].reason], [['R-19'], [], 'verified', undefined, 'Odottaa: R-19'])
  assert.match(lines(v).join('\n'), /1\. R-21  Edistyminen näkyy lokissa\. · Osoitettu · Odottaa: R-19\n/)
  // R-23 rests on R-21, which is shown itself but waits: so R-23 waits too.
  assert.deepEqual(v.unsorted.find((r) => r.id === 'R-23').waits, ['R-21'])
  // The name of an area finds its features, and many hits of one kind leave room for the others.
  assert.deepEqual(view(plan, facts, { find: 'tuonti' }).found.map((x) => x.ref), ['feature:f2', 'requirement:R-17', 'requirement:R-19'])
  let big = emptyPlan('p')
  for (let i = 0; i < 30; i++) big = change(big, { do: 'feature', name: 'Haku ' + i })
  big = change(big, { do: 'idea', text: 'haku myös ideoista' })
  const found = view(big, { ...facts, requirements: [{ id: 'H-1', intent: 'accepted', text: 'Haku löytää valmiit.', depends: [] }], criteria: [crit('H-1/C-1', 'passed')] }, { find: 'haku' })
  assert.deepEqual([found.found.length, found.more, found.found.slice(-2).map((x) => x.ref)], [22, 10, ['requirement:H-1', 'idea:i31']])
  assert.match(lines(found).join('\n'), /^Löytyi 32, näytetään 22\. Tarkenna hakua\./)
})
test('a stored plan is read whole or refused: ids are of their kind and never repeat, every place exists, and nothing is written that could not be read back', (t) => {
  const good = apply(emptyPlan('p'), { do: 'area', name: 'Tuonti' }, { do: 'feature', name: 'CSV', area: 'a1' }, { do: 'idea', text: 'Idea', feature: 'f2' })
  assert.ok(valid(good, 'p'))
  const bad = (edit) => {
    const copy = structuredClone(good)
    edit(copy)
    return valid(copy, 'p')
  }
  // A counter behind its ids would hand out the same id twice.
  assert.equal(bad((x) => (x.seq = 0)), false)
  assert.equal(bad((x) => x.shared.features.push({ ...x.shared.features[0] })), false)
  assert.equal(bad((x) => (x.shared.ideas[0].id = 'a3')), false)
  assert.equal(bad((x) => (x.shared.features[0].area = 'a99')), false)
  assert.equal(bad((x) => (x.shared.ideas[0].feature = 'f99')), false)
  assert.equal(bad((x) => (x.shared.ideas[0].became = {})), false)
  assert.equal(bad((x) => (x.shared.ideas[0].source = { kind: 'person', chat: 'x'.repeat(81) })), false)
  assert.equal(bad((x) => (x.shared.features[0].requirements = ['R-1', 'R-1'])), false)
  assert.equal(bad((x) => (x.personal.skipped = ['x'.repeat(201)])), false)
  // An over-long source is not stored at all, a renamed area cannot take another's name, and an idea becomes at most fifty requirements.
  assert.deepEqual(change(good, { do: 'idea', text: 'x', source: { kind: 'agent', chat: 'c'.repeat(9000) } }).shared.ideas.at(-1).source, { kind: 'agent' })
  const two = change(good, { do: 'area', name: 'Vienti' })
  assert.throws(() => change(two, { do: 'area-rename', id: 'a4', name: 'tuonti' }), /Samanniminen/)
  assert.equal(change(two, { do: 'area-rename', id: 'a4', name: 'Vienti 2' }).shared.areas[1].name, 'Vienti 2')
  assert.throws(() => change(good, { do: 'link', feature: 'f2', requirement: 'R-' + '1'.repeat(60) }), /Anna ominaisuus/)
  let many = good
  for (let i = 0; i < 3; i++) many = change(many, { do: 'idea-became', id: 'i3', requirements: Array.from({ length: 20 }, (_, n) => 'R-' + (i * 20 + n)).slice(0, i === 2 ? 10 : 20) })
  assert.throws(() => change(many, { do: 'idea-became', id: 'i3', requirements: ['R-999'] }), /jo syntynyt 50/)
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'fx-plan-safe-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const store = planStore(dir, { emptyPlan, valid })
  // A project id cannot name a file outside the store.
  assert.throws(() => store.load({ id: '../ulos' }), /tunniste ei kelpaa/)
  assert.throws(() => store.apply({ id: 'a/b' }, 0, (now) => now), /tunniste ei kelpaa/)
  // A writer whose lock was taken over while it was paused does not write, and does not remove the other's lock.
  const p = { id: 'abc' }
  store.apply(p, 0, (now) => change(now, { do: 'idea', text: 'Eka' }, 1))
  assert.throws(
    () =>
      store.apply(p, 1, (now) => {
        fs.writeFileSync(path.join(dir, 'abc.json.lock'), 'toinen')
        return change(now, { do: 'idea', text: 'Myöhästynyt' }, 1)
      }),
    /varaus siirtyi toiselle/,
  )
  assert.deepEqual([store.load(p).shared.ideas.map((i) => i.text), fs.existsSync(path.join(dir, 'abc.json.lock')) && fs.readFileSync(path.join(dir, 'abc.json.lock'), 'utf8')], [['Eka'], 'toinen'])
  fs.rmSync(path.join(dir, 'abc.json.lock'), { force: true })
  assert.deepEqual(fs.readdirSync(dir), ['abc.json'])
})
