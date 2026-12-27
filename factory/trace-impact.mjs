// What a change may affect and what a worker must know, from the same decision. Pure.
import { cmp, check } from './trace-model.mjs'
import { kindOf, nameOf, inForce } from './trace-decide.mjs'
// From changed files to criteria and tests, over the import graphs of both versions.
// An empty result is not evidence of safety: see `uncertain` and `unlinked`.
export function impact({ changed, edges = {}, baseEdges = {}, states }) {
  const reverse = new Map()
  for (const graph of [baseEdges, edges])
    for (const file of Object.keys(graph))
      for (const dep of graph[file]) {
        if (!reverse.has(dep)) reverse.set(dep, new Set())
        reverse.get(dep).add(file)
      }
  // Links of the trusted and the candidate version together, so a deleted link still counts.
  const links = new Map()
  const tie = (file, ref, via, test) => {
    if (!links.has(file)) links.set(file, new Map())
    const k = ref + '|' + via
    if (!links.get(file).has(k)) links.get(file).set(k, { criterion: ref, via, tests: new Set() })
    if (test) links.get(file).get(k).tests.add(test)
  }
  const testsOf = new Map()
  for (const all of states)
    for (const [key, v] of Object.entries(all || {})) {
      if (kindOf(key) !== 'criterion') continue
      const ref = nameOf(key)
      if (!testsOf.has(ref)) testsOf.set(ref, new Set())
      for (const name of v.components) tie(name, ref, 'komponentti')
      for (const c of v.checks.map(check).filter((x) => x?.kind === 'test')) {
        tie(c.file, ref, 'testi', c.ref)
        testsOf.get(ref).add(c.ref)
      }
      for (const g of v.guards || []) if (kindOf(g) === 'data') tie(nameOf(g), ref, 'testidata')
    }
  const hits = [],
    tests = new Set(),
    uncertain = [],
    unlinked = [],
    docs = []
  const analyzable = (n) => /\.(?:[cm]?jsx?|tsx?)$/.test(n)
  for (const { name, how } of [...changed].sort((a, b) => cmp(a.name, b.name))) {
    const paths = new Map([[name, [name]]])
    let level = [name]
    while (level.length) {
      const next = []
      for (const at of level)
        for (const user of [...(reverse.get(at) || [])].sort(cmp))
          if (!paths.has(user)) {
            paths.set(user, [...paths.get(at), user])
            next.push(user)
          }
      level = next.sort(cmp)
    }
    let found = false
    for (const [file, route] of paths)
      for (const link of links.get(file)?.values() || []) {
        found = true
        hits.push({ file: name, how, criterion: link.criterion, via: link.via, path: route })
        for (const t of testsOf.get(link.criterion) || []) tests.add(t)
      }
    if (!found) (analyzable(name) ? unlinked : /\.(?:md|txt)$/.test(name) ? docs : uncertain).push(name)
  }
  hits.sort((a, b) => cmp(a.file, b.file) || cmp(a.criterion, b.criterion) || a.path.length - b.path.length || cmp(a.via, b.via))
  return {
    changed: [...changed].sort((a, b) => cmp(a.name, b.name)),
    hits,
    criteria: [...new Set(hits.map((h) => h.criterion))].sort(cmp),
    tests: [...tests].sort(cmp),
    uncertain,
    unlinked,
    docs,
    // Dependencies of these files cannot be bounded, so every test is selected.
    widen: uncertain.length > 0,
    note: !changed.length
      ? 'Ei muutoksia luotettuun lähtötasoon verrattuna.'
      : uncertain.length
        ? 'Osan muutoksista riippuvuuksia ei voi rajata. Aja kaikki testit.'
        : !hits.length
          ? 'Yhtään kriteeriä ei löytynyt. Tämä ei todista, että muutos on turvallinen.'
          : 'Vaikutus on laskettu tunnetuista linkeistä ja tuonneista. Muu vaikutus on mahdollinen.',
  }
}
// Bounded context for a worker from the same decision. Mandatory parts are never dropped:
// when they do not fit, the result says so instead of hiding a condition.
export function brief({ refs, decision, register: reg, baseline, max = 6000 }) {
  const must = [],
    extra = []
  const base = baseline?.items || {}
  const picked = decision.criteria.filter((c) => refs.includes(c.ref) || refs.includes(c.requirement))
  const waiting = (c) => (c.proposed ? c.proposed.text : c.change === 'remove' ? 'removal' : 'retirement')
  for (const c of picked) {
    const r = reg.requirements.find((x) => x.id === c.requirement)
    // A worker is bound by the version in force, with its protection and its checks.
    const v = inForce(c)
    must.push(c.ref + (v.protected ? ' [protected]' : '') + ' · ' + v.text)
    if (c.accepted && c.change) must.push('  Proposed, not in force: ' + waiting(c))
    for (const k of v.checks) must.push('  Required check: ' + k.ref + ' (' + k.state + ')')
    const guards = base['criterion:' + c.ref]?.guards || []
    if (guards.length) must.push('  Do not change without separate approval: ' + guards.map(nameOf).join(', '))
    for (const x of r?.refs || []) must.push('  ' + x.type + ': ' + x.ref + (x.note ? ' · ' + x.note : ''))
    for (const f of decision.findings.filter((x) => x.target === c.ref && x.level !== 'info'))
      must.push('  Open: ' + f.code + ' · ' + f.message)
    if (v.components.length) extra.push(c.ref + ' components: ' + v.components.join(', '))
  }
  if (reg.locked.length) must.push('Locked files, never change: ' + reg.locked.join(', '))
  for (const c of decision.criteria.filter((x) => !picked.includes(x) && picked.some((p) => p.requirement === x.requirement)))
    extra.push('Related ' + c.ref + ' · ' + inForce(c).text)
  const size = (rows) => Buffer.byteLength(rows.join('\n'))
  const rows = [...must]
  let dropped = 0
  for (const row of extra)
    if (size([...rows, row]) <= max) rows.push(row)
    else dropped++
  return {
    text: rows.join('\n'),
    bytes: size(rows),
    over: size(must) > max,
    dropped,
    missing: refs.filter((r) => !picked.some((c) => c.ref === r || c.requirement === r)),
  }
}
