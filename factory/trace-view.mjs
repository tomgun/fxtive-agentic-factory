// Projections of a decision: the export contract, its reader and the text form for every interface. Pure.
import { digest, cmp } from './trace-model.mjs'
import { inForce } from './trace-decide.mjs'
// Read-only projection of a decision for other tools. See contract/README.md. Contains no source
// code, logs, secrets, names or machine paths. Wall-clock time is kept outside the comparable content.
// An item of a requirement or criterion is the version in force. A pending change is a separate
// `proposal` item, and every link hangs on the version it belongs to.
// 2.1 and 2.2 add optional fields only: a reader of 2.0 reads the file and ignores what it does not know.
// 2.2: `organization` is the person's own arrangement of areas and features. It is a reading aid
// beside the items: it adds no item and no relation, and an area or feature has no intent,
// protection or verification of its own.
// 2.3: `authoredBy` on a requirement or its proposal says who worded that version, when the register knows.
export const contract = { name: 'fxtive-trace', major: 2, minor: 3 }
export function exportView({ project, candidate, decision, producer, legacy = [], organization }) {
  const source = 'workdir'
  const ref = (id) => ({ project, source, id })
  const list = new Map(),
    relations = new Map()
  const rel = (type, from, to, origin, basis, more) => {
    const x = { type, from: ref(from), to: ref(to), origin, basis, ...more }
    relations.set(JSON.stringify(x), x)
  }
  // One identifier names one thing. Two descriptions under one identifier are an error, never a merge.
  const add = (type, id, more) => {
    const item = { ref: ref(id), type, ...more }
    if (list.has(id) && JSON.stringify(list.get(id)) !== JSON.stringify(item)) throw Error('Sama tunniste kuvaisi kahta eri kohdetta: ' + id)
    list.set(id, item)
  }
  const axes = (a) => ({ intent: 'unknown', implementation: 'unknown', verification: 'unknown', protection: 'unknown', deployment: 'unknown', ...a })
  const file = (type, name, more) => add(type, type + ':' + name, { title: name, digest: candidate.files[name] || null, basis: 'observation', axes: axes(more) })
  const content = 'sha256:' + decision.content
  const proven = (k) => ['passed', 'failed', 'skipped'].includes(k.result)
  const intentOf = (row) => (row.accepted ? (row.intent === 'retired' ? 'retired' : 'accepted') : row.intent)
  const head = (row, v) => ({ title: v.text, digest: v.digest, ...(v.version ? { version: v.version } : {}), basis: row.accepted ? 'decision' : 'claim' })
  for (const r of decision.requirements) {
    const key = 'requirement:' + r.id
    const links = (id, v, origin) => {
      for (const old of v.supersedes || []) rel('supersedes', id, 'requirement:' + old, origin, 'claim')
      if (v.source) {
        file('document', v.source, {})
        rel('describes', 'document:' + v.source, id, origin, 'claim')
      }
    }
    const now = inForce(r)
    add('requirement', key, { ...head(r, now), ...(now.why ? { rationale: now.why } : {}), ...(now.kind ? { category: now.kind } : {}), ...(now.author ? { authoredBy: now.author } : {}), axes: axes({ intent: intentOf(r) }) })
    links(key, now, r.accepted ? 'baseline' : 'register')
    // What a requirement builds on, as its register says. A claim like every other link.
    for (const dep of now.depends || []) if (decision.requirements.some((x) => x.id === dep)) rel('depends', key, 'requirement:' + dep, r.accepted ? 'baseline' : 'register', 'claim')
    if (r.accepted && r.change) {
      add('proposal', 'proposal:' + key, { ...(r.proposed ? { title: r.proposed.text } : {}), digest: r.proposed?.digest ?? null, change: r.change, ...(r.proposed?.retired ? { note: r.proposed.retired } : {}), ...(r.proposed?.author ? { authoredBy: r.proposed.author } : {}), basis: 'claim', axes: axes({ intent: r.intent }) })
      rel('proposes', 'proposal:' + key, key, 'register', 'claim')
      if (r.proposed) links('proposal:' + key, r.proposed, 'register')
    }
  }
  for (const c of decision.criteria) {
    const key = 'criterion:' + c.ref
    const links = (id, v, origin) => {
      for (const name of v.components) {
        file('component', name, { implementation: candidate.files[name] ? 'present' : 'unknown' })
        // A link says someone claims the component implements the criterion. It proves nothing.
        rel('implements', 'component:' + name, id, origin, 'claim')
      }
      for (const k of v.checks) {
        // A manual check belongs to its criterion. A test is one thing however many criteria link it.
        const from = k.kind === 'manual' ? 'check:' + c.ref + '#' + k.ref : 'test:' + k.ref
        if (k.kind === 'manual') add('check', from, { title: k.ref.slice(7), manual: true, basis: 'claim', axes: axes({}) })
        else add('test', from, { title: k.ref, digest: k.digest, basis: 'observation', exists: k.exists, adequacy: k.adequacy, axes: axes({ verification: k.result }) })
        // The state of this check for this version, as the decision has it.
        rel('verifies', from, id, origin, 'claim', { state: k.state, ...(k.altered ? { altered: true } : {}), ...(k.coverage && k.coverage !== 'unknown' ? { coverage: k.coverage } : {}) })
        if (!proven(k)) continue
        // A result exists only for the checked content: the latest test run, or the latest manual
        // result given for exactly this version of the criterion.
        const run =
          k.kind === 'manual'
            ? 'evidence:manual:' + digest([c.ref, k.ref, v.digest, decision.content]).slice(0, 16)
            : 'evidence:run:' + digest([decision.content, candidate.settings, String(candidate.checker)]).slice(0, 16)
        add('evidence', run, {
          title: k.kind === 'manual' ? 'manual check' : 'test run',
          kind: k.kind === 'manual' ? 'manual' : 'run',
          digest: decision.content,
          content,
          ...(k.kind === 'manual' ? { criterion: v.digest, result: k.result } : { checker: String(candidate.checker), settings: candidate.settings }),
          basis: 'observation',
          axes: axes({}),
        })
        rel('concerns', run, from, 'run', 'observation', { result: k.result })
      }
    }
    const v = inForce(c)
    add('criterion', key, { ...head(c, v), ...(v.debt ? { debt: v.debt } : {}), axes: axes({ intent: intentOf(c), verification: v.verification, protection: v.protected ? 'protected' : 'none' }) })
    rel('contains', 'requirement:' + c.requirement, key, c.accepted ? 'baseline' : 'register', 'claim')
    links(key, v, c.accepted ? 'baseline' : 'register')
    if (c.accepted && ['edit', 'remove'].includes(c.change)) {
      const p = c.proposed
      add('proposal', 'proposal:' + key, { ...(p ? { title: p.text } : {}), digest: p?.digest ?? null, change: c.change, basis: 'claim', axes: axes({ intent: c.intent, ...(p ? { verification: p.verification, protection: p.protected ? 'protected' : 'none' } : {}) }) })
      rel('proposes', 'proposal:' + key, key, 'register', 'claim')
      if (p) links('proposal:' + key, p, 'register')
    }
  }
  for (const f of decision.findings.filter((x) => x.code === 'DOC-CONFLICT')) {
    file('document', f.file, {})
    rel('contradicts', 'document:' + f.file, 'criterion:' + f.target, 'doc', 'claim', { at: f.file, note: f.message })
  }
  const rows = [...relations.values()]
  const order = (x) => [x.type, x.from.id, x.to.id, x.origin, x.state || '', x.result || ''].join('\n')
  return {
    contract: contract.name,
    schema: contract.major + '.' + contract.minor,
    project: { id: project },
    sources: [{ id: source, kind: 'workdir', revision: content }],
    producer,
    coverage: {
      requirements: 'fxtive.requirements.json',
      tests: 'node:test files named in fxtive.tests.json',
      relations: 'declared links only',
      evidence: 'latest test run and latest manual result of each check, for the checked content only',
      unmapped: { tests: decision.unmapped.tests.length, requirements: [...decision.unmapped.requirements, ...legacy.filter((r) => !decision.requirements.some((x) => x.id === r.id)).map((r) => r.id)].filter((v, i, a) => a.indexOf(v) === i).sort(cmp) },
      unknown: decision.unknown,
    },
    authority: { decides: ['intent', 'protection', 'verification'], trust: decision.trust, decision: decision.decision },
    // Why the decision is what it is: the deviations as the producer found them, most severe first.
    // `ref` is present when the deviation is about an item of this view.
    findings: decision.findings.map((f) => {
      const id = ['criterion:', 'requirement:', 'test:'].map((kind) => kind + f.target).find((x) => list.has(x))
      return { level: f.level, code: f.code, about: f.target, ...(id ? { ref: ref(id) } : {}), message: f.message }
    }),
    // Absent when no arrangement was given. The stored ids and the stored order, never ones made from names.
    ...(organization
      ? {
          organization: {
            basis: 'claim',
            areas: organization.areas.map((a) => ({ id: a.id, title: a.name })),
            features: organization.features.map((f) => ({ id: f.id, ...(f.area ? { areaId: f.area } : {}), title: f.name, requirements: f.requirements.map((id) => ref('requirement:' + id)) })),
          },
        }
      : {}),
    items: [...list.values()].sort((a, b) => cmp(a.ref.id, b.ref.id)),
    relations: rows.sort((a, b) => cmp(order(a), order(b))),
  }
}
// Reader for the same contract. An unknown major version is refused. Unknown fields are ignored.
// A relation whose end is not among the items is returned as broken, never as verified.
export function readView(data) {
  if (!data || data.contract !== contract.name || typeof data.schema !== 'string')
    throw Error('Tuntematon tietonäkymä.')
  const major = Number(data.schema.split('.')[0])
  if (major !== contract.major) throw Error('Tuntematon pääversio ' + data.schema + '. Tuettu: ' + contract.major + '.x')
  const ok = (r) => r && typeof r.project === 'string' && typeof r.source === 'string' && typeof r.id === 'string'
  if (typeof data.project?.id !== 'string' || !data.project.id || !Array.isArray(data.sources) || !Array.isArray(data.items) || !Array.isArray(data.relations) || !data.items.every((x) => ok(x.ref) && typeof x.type === 'string'))
    throw Error('Tietonäkymän pakollinen kenttä puuttuu.')
  const key = (r) => r.project + '|' + r.source + '|' + r.id
  const known = new Set(data.items.map((x) => key(x.ref)))
  if (known.size !== data.items.length) throw Error('Sama tunniste on tietonäkymässä kahdesti.')
  const broken = data.relations.filter((x) => !ok(x.from) || !ok(x.to) || !known.has(key(x.from)) || !known.has(key(x.to)))
  // The arrangement, when one was sent. A membership whose requirement is not an item of this view,
  // and a feature in an area that is not listed, are returned apart like a broken relation.
  const o = data.organization
  let organization
  if (o !== undefined) {
    const named = (x) => x && typeof x.id === 'string' && x.id && typeof x.title === 'string'
    if (!o || !Array.isArray(o.areas) || !Array.isArray(o.features) || !o.areas.every(named) || !o.features.every((f) => named(f) && Array.isArray(f.requirements)))
      throw Error('Tietonäkymän jäsennys on virheellinen.')
    const ids = [...o.areas, ...o.features].map((x) => x.id)
    if (new Set(ids).size !== ids.length) throw Error('Sama tunniste on tietonäkymän jäsennyksessä kahdesti.')
    const areas = new Set(o.areas.map((a) => a.id)),
      lost = []
    const features = o.features.map((f) => {
      if (f.areaId !== undefined && !areas.has(f.areaId)) lost.push({ feature: f.id, area: f.areaId })
      const good = (r) => ok(r) && r.id.startsWith('requirement:') && known.has(key(r))
      for (const r of f.requirements) if (!good(r)) lost.push({ feature: f.id, ref: r })
      return { ...f, requirements: f.requirements.filter(good) }
    })
    organization = { areas: o.areas, features, broken: lost }
  }
  return {
    project: data.project.id,
    schema: data.schema,
    items: data.items,
    relations: data.relations.filter((x) => !broken.includes(x)),
    broken,
    ...(organization ? { organization } : {}),
    // An imported file is a claim by its producer. It is never proof of approval here.
    trusted: false,
  }
}
// One text form of a decision for every interface: deviations first, then the criteria.
const labels = { block: 'ESTETTY', review: 'TARKASTETTAVA', warn: 'VAROITUKSIA', pass: 'KUNNOSSA' }
const marks = { block: '✖', review: '?', warn: '!', info: '·' }
const states = { passed: 'läpäisty', failed: 'epäonnistui', skipped: 'ohitettu', missing: 'ei ajettu', stale: 'vanhentunut', unassessed: 'läpäisty, kattavuus uudelle tekstille arvioimatta', invalid: 'virheellinen ajo', unlinked: 'ei tarkistusta', retired: 'poistettu' }
const intents = { accepted: 'hyväksytty', proposed: 'muutosehdotus, vanha voimassa', approved: 'muutos hyväksytty, vanha voimassa käyttöönottoon asti', draft: 'luonnos', retired: 'poistettu' }
export function render(d, ref) {
  const picked = d.criteria.filter((c) => !ref || c.ref === ref || c.requirement === ref)
  const near = new Set(picked.flatMap((c) => [c.ref, c.requirement, ...[c.accepted, c.proposed].flatMap((v) => v?.checks || []).map((k) => k.ref)]))
  const found = d.findings.filter((f) => !ref || near.has(f.target) || f.code === 'NO-BASELINE')
  const rows = ['Päätös: ' + labels[d.decision] + ' · ' + (d.trust === 'baseline' ? 'lähtötaso vahvistettu' : 'valvonta vain neuvoa antava')]
  if (ref && !picked.length) return [...rows, 'Viitettä ei löydy: ' + ref]
  for (const f of found) rows.push(marks[f.level] + ' ' + f.code + ' ' + f.target + ' · ' + f.message + (f.next ? ' → ' + f.next : ''))
  if (!found.length) rows.push('Ei poikkeamia.')
  else rows.push('Seuraavaksi: ' + (found[0].next || '–'))
  const line = (k, lead) =>
    '    ' + lead + (k.kind === 'manual' ? 'käsin ' : 'testi ') + k.ref + ' · ' + (k.exists === false ? 'ei löydy · ' : k.exists ? 'löytyy · ' : '') + states[k.state] + (k.by ? ' · tarkisti ' + k.by : '') + (k.because && k.state !== 'passed' ? ' (' + k.because + ')' : '') + (k.altered ? ' · suojattu testi on muuttunut hyväksymättä' : '') + (k.coverage === 'attested' ? ' · kattavuuden vahvisti ' + k.attested : '') + ' · riittävyys ' + ({ killed: 'osoitettu rikotulla toteutuksella', survived: 'ei reagoinut rikottuun toteutukseen' }[k.adequacy] || 'tuntematon')
  for (const c of picked) {
    // The version in force comes first. A proposal is always on a line of its own.
    const v = inForce(c),
      p = c.accepted && c.proposed
    rows.push(c.ref + (v.protected ? ' [suojattu]' : '') + ' · ' + intents[c.intent] + (v.version ? ' v' + v.version : '') + ' · näyttö ' + states[v.verification] + ' · ' + v.text)
    if (p) rows.push('    ehdotettu, ei voimassa: ' + p.text + ' · ' + (p.protected ? 'suojattu' : 'ei suojattu') + ' · näyttö ' + states[p.verification])
    else if (c.accepted && c.change) rows.push('    ehdotettu, ei voimassa: ' + (c.change === 'remove' ? 'kriteerin poisto' : 'vaatimuksen poisto'))
    if (!ref) continue
    for (const k of v.checks) rows.push(line(k, ''))
    for (const name of v.components) rows.push('    komponentti ' + name + ' · linkki on väite, ei näyttö toteutuksesta')
    if (p) {
      for (const k of p.checks) rows.push(line(k, 'ehdotettu '))
      for (const name of p.components) rows.push('    ehdotettu komponentti ' + name)
    }
    for (const x of (d.log || []).filter((x) => x.key === 'criterion:' + c.ref)) rows.push('    hyväksyntä v' + x.version + ' · ' + x.reason)
  }
  if (!ref && d.evidence) {
    // What became old and why, what still holds and what a selective run would repeat.
    for (const x of d.evidence.stale) rows.push('Vanhentunut näyttö: ' + x.file + ' · ' + x.because)
    if (d.evidence.rerun.length) rows.push('Ajettava uudelleen: ' + d.evidence.rerun.join(', ') + (d.evidence.current.length ? ' · voimassa edelleen: ' + d.evidence.current.join(', ') : ''))
  }
  if (!ref) {
    if (d.unmapped.tests.length) rows.push('Kartoittamatta: ' + d.unmapped.tests.length + ' testiä ilman kriteeriä.')
    rows.push('Ei tunnisteta: ' + d.unknown.join(' '))
  }
  return rows
}
// Lossless view of a row of Fxtive's own quality register in the same shape. Nothing is migrated.
export const adaptQuality = (row) => ({ id: row.id, text: row.must, checks: row.tests, components: row.files })
