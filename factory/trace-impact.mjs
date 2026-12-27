// What a change may affect and what a worker must know, from the same decision. Pure.
import { cmp, check } from './trace-model.mjs'
import { kindOf, nameOf, inForce } from './trace-decide.mjs'
// From changed files to criteria and tests, over the import graphs of both versions.
// An empty result is not evidence of safety: see `uncertain` and `unlinked`.
// Three kinds of answer are kept apart. Verified: a declared link or a chain of static imports,
// shown as a path. Possible: a test that may read files or the environment, so any change can
// reach it. Unknown: a changed file whose users cannot be found at all, which selects every test.
export function impact({ changed, edges = {}, baseEdges = {}, states, closures = {} }) {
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
  // Settings that can change how every test runs.
  const setting = (n) => /(?:^|\/)(?:package\.json|fxtive\.tests\.json|tsconfig[^/]*\.json|[^/]+\.config\.[cm]?[jt]s)$/.test(n)
  const config = []
  for (const { name, how, from } of [...changed].sort((a, b) => cmp(a.name, b.name))) {
    // A renamed file is followed under both names: users of the old name are affected too.
    /** @type {Map<string, string[]>} */
    const paths = new Map([[name, [name]]])
    if (from) paths.set(from, [from])
    let level = [name, ...(from ? [from] : [])]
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
        hits.push({ file: name, how, criterion: link.criterion, via: link.via, path: route, certainty: 'verified' })
        for (const t of testsOf.get(link.criterion) || []) tests.add(t)
      }
    if (setting(name)) config.push(name)
    else if (!found) (analyzable(name) ? unlinked : /\.(?:md|txt)$/.test(name) ? docs : uncertain).push(name)
  }
  // Tests whose dependencies cannot be closed: a change anywhere may reach them.
  const possible = changed.length
    ? Object.entries(closures)
        .filter(([, c]) => c.open)
        .map(([file, c]) => ({ file, why: c.open }))
        .sort((a, b) => cmp(a.file, b.file))
    : []
  hits.sort((a, b) => cmp(a.file, b.file) || cmp(a.criterion, b.criterion) || a.path.length - b.path.length || cmp(a.via, b.via))
  return {
    changed: [...changed].sort((a, b) => cmp(a.name, b.name)),
    hits,
    criteria: [...new Set(hits.map((h) => h.criterion))].sort(cmp),
    tests: [...tests].sort(cmp),
    possible,
    config,
    uncertain,
    unlinked,
    docs,
    // Dependencies of these files cannot be bounded, so every test is selected.
    widen: uncertain.length > 0 || config.length > 0,
    note: !changed.length
      ? 'Ei muutoksia luotettuun lähtötasoon verrattuna.'
      : config.length
        ? 'Asetustiedosto muuttui (' + config.join(', ') + '). Se voi vaikuttaa jokaiseen testiin. Aja kaikki testit.'
        : uncertain.length
        ? 'Osan muutoksista riippuvuuksia ei voi rajata. Aja kaikki testit.'
        : !hits.length
          ? 'Yhtään kriteeriä ei löytynyt. Tämä ei todista, että muutos on turvallinen.'
          : 'Vaikutus on laskettu tunnetuista linkeistä ja tuonneista. Muu vaikutus on mahdollinen.',
  }
}
// Bounded context for a worker from the same decision. Selection is by rule, never by a model:
// the named criteria, every invariant and constraint in force, the files that may not change and
// the conditions for being done are mandatory and are never dropped. When they do not fit, the
// result says so and offers a split instead of hiding a condition. Everything else is optional and
// is added in a fixed order while the budget lasts.
export function brief({ refs, decision, register: reg, baseline, max = 6000 }) {
  const must = [],
    extra = []
  const base = baseline?.items || {}
  const live = decision.criteria.filter((c) => c.intent !== 'retired')
  const picked = live.filter((c) => refs.includes(c.ref) || refs.includes(c.requirement))
  const meta = new Map(decision.requirements.map((r) => [r.id, r.accepted || r.proposed]))
  const waiting = (c) => (c.proposed ? c.proposed.text : c.change === 'remove' ? 'removal' : 'retirement')
  const guardsOf = (c) => (base['criterion:' + c.ref]?.guards || []).map(nameOf)
  for (const c of picked) {
    const r = reg.requirements.find((x) => x.id === c.requirement)
    // A worker is bound by the version in force, with its protection and its checks.
    const v = inForce(c)
    must.push(c.ref + (v.protected ? ' [protected]' : '') + ' · ' + v.text)
    if (c.accepted && c.change) must.push('  Proposed, not in force: ' + waiting(c))
    for (const k of v.checks) must.push('  Required check: ' + k.ref + ' (' + k.state + ')')
    if (guardsOf(c).length) must.push('  Do not change without separate approval: ' + guardsOf(c).join(', '))
    for (const x of r?.refs || []) must.push('  ' + x.type + ': ' + x.ref + (x.note ? ' · ' + x.note : ''))
    for (const f of decision.findings.filter((x) => x.target === c.ref && x.level !== 'info'))
      must.push('  Open: ' + f.code + ' · ' + f.message)
    if (v.components.length) extra.push(c.ref + ' components: ' + v.components.join(', '))
  }
  // Invariants and architecture constraints bind every task, whether it names them or not.
  const always = live.filter((c) => !picked.includes(c) && ['invariant', 'constraint'].includes(meta.get(c.requirement)?.kind))
  if (always.length) must.push('Always in force (' + [...new Set(always.map((c) => meta.get(c.requirement).kind))].sort(cmp).join(', ') + '):')
  for (const c of always) {
    must.push('  ' + c.ref + (inForce(c).protected ? ' [protected]' : '') + ' · ' + inForce(c).text)
    if (guardsOf(c).length) must.push('    Do not change without separate approval: ' + guardsOf(c).join(', '))
  }
  if (reg.locked.length) must.push('Locked files, never change: ' + reg.locked.join(', '))
  if (picked.length) {
    // Completion is decided by evidence. What the worker reports is not evidence.
    must.push('Done when: ' + picked.map((c) => c.ref).join(', ') + ' are accepted and every required check has passed for the final content. Your report is not evidence.')
    const unsure = picked.flatMap((c) => inForce(c).checks.filter((k) => k.kind === 'test' && (k.adequacy !== 'killed' || k.coverage === 'unassessed')).map((k) => k.ref))
    if (unsure.length) must.push('Not shown by evidence: that these tests would notice a broken implementation: ' + [...new Set(unsure)].sort(cmp).join(', '))
  }
  for (const id of [...new Set(picked.map((c) => c.requirement))]) {
    const m = meta.get(id)
    if (m?.why) extra.push(id + ' reason: ' + m.why)
    for (const dep of m?.depends || []) for (const c of live.filter((x) => x.requirement === dep && !picked.includes(x))) extra.push('Depends on ' + c.ref + ' · ' + inForce(c).text)
  }
  for (const c of live.filter((x) => !picked.includes(x) && !always.includes(x) && picked.some((p) => p.requirement === x.requirement)))
    extra.push('Related ' + c.ref + ' · ' + inForce(c).text)
  const size = (rows) => Buffer.byteLength(rows.join('\n'))
  const rows = [...must]
  let dropped = 0
  for (const row of extra)
    if (size([...rows, row]) <= max) rows.push(row)
    else dropped++
  const over = size(must) > max
  return {
    text: rows.join('\n'),
    bytes: size(rows),
    mandatory: size(must),
    over,
    dropped,
    // More is available on request instead of being sent every time.
    more: dropped ? 'fxtive req why ' + [...new Set(picked.map((c) => c.requirement))].join(' ') : '',
    // When the mandatory part alone is too large, the task is split by requirement.
    split: over ? [...new Set(picked.map((c) => c.requirement))].map((id) => picked.filter((c) => c.requirement === id).map((c) => c.ref)) : [],
    missing: refs.filter((r) => !picked.some((c) => c.ref === r || c.requirement === r)),
  }
}
