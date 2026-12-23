'use strict'
const manifest = 'requirements.json'
function check(v, message) {
  if (!v) throw Error(message)
}
function object(v, keys) {
  check(v && typeof v === 'object' && !Array.isArray(v), 'Expected object')
  for (const k of Object.keys(v)) check(keys.includes(k), 'Unknown field ' + k)
}
function sentence(s) {
  return typeof s === 'string' && s.trim().length > 0 && s.length <= 1000 && !/[\x00-\x1f\x7f]/.test(s)
}
function plan(data) {
  const doc = JSON.parse(data[manifest])
  object(doc, ['schema', 'policy', 'requirements'])
  check(doc.schema === 1, 'Expected schema 1')
  check(
    Array.isArray(doc.requirements) && doc.requirements.length > 0 && doc.requirements.length <= 128,
    'Expected 1..128 requirements',
  )
  if (Object.hasOwn(doc, 'policy')) object(doc.policy, ['imports', 'branches', 'forbid'])
  const policy = { branches: 7, imports: 10, forbid: [], ...doc.policy }
  object(policy, ['branches', 'imports', 'forbid'])
  for (const n of [policy.branches, policy.imports])
    check(Number.isInteger(n) && n >= 1 && n <= 100, 'Bad budget')
  check(Array.isArray(policy.forbid) && policy.forbid.length <= 64, 'Bad dependency rules')
  for (const rule of policy.forbid)
    check(
      Array.isArray(rule) &&
        rule.length === 2 &&
        rule.every((s) => typeof s === 'string' && /^src\/(?:[\w.-]+\/)*$/.test(s) && !s.includes('..')),
      'Expected pair of src/ directory prefixes',
    )
  const byID = new Map(),
    claimed = new Set()
  for (const r of doc.requirements) {
    const keys = ['id', 'must', 'code', 'docs', 'reason', 'dependsOn']
    object(
      r,
      keys.concat(
        r?.manual !== undefined
          ? ['manual']
          : r?.table !== undefined
            ? ['test', 'fn', 'table', 'required']
            : ['test', 'fn', 'min', 'max', 'ranges'],
      ),
    )
    check(
      typeof r.id === 'string' && /^[A-Z][A-Z0-9-]{1,63}$/.test(r.id) && !byID.has(r.id),
      'Duplicate or invalid ID ' + r.id,
    )
    check(
      sentence(r.must) && (!Object.hasOwn(r, 'reason') || sentence(r.reason)),
      r.id + ' needs must and a non-empty change reason if provided',
    )
    for (const [key, prefix] of [
      ['code', 'src/'],
      ['docs', 'docs/'],
    ]) {
      check(
        Array.isArray(r[key]) &&
          r[key].length >= 1 &&
          r[key].length <= 64 &&
          new Set(r[key]).size === r[key].length &&
          r[key].every((p) => typeof p === 'string' && p.startsWith(prefix) && p.length <= 256),
        r.id + ' invalid ' + key,
      )
    }
    if (r.manual !== undefined) check(sentence(r.manual), r.id + ' needs manual test steps')
    else {
      check(
        typeof r.test === 'string' &&
          r.test.startsWith('tests/') &&
          !claimed.has(r.test) &&
          typeof r.fn === 'string' &&
          /^[a-zA-Z_$][\w$]*$/.test(r.fn),
        r.id + ' missing or reused test, or bad fn',
      )
      claimed.add(r.test)
    }
    byID.set(r.id, r)
  }
  // A layer is safe to start once all preceding prerequisites are complete.
  const remaining = new Set([...byID.keys()].sort())
  for (const [id, r] of byID) {
    if (!Object.hasOwn(r, 'dependsOn')) continue
    const deps = r.dependsOn
    check(Array.isArray(deps) && deps.length < byID.size &&
      new Set(deps).size === deps.length &&
      deps.every(d => d !== id && byID.has(d)), 'Invalid dependsOn for ' + id)
  }
  const stages = []
  while (remaining.size) {
    const ready = [...remaining].filter(id =>
      (byID.get(id).dependsOn || []).every(d => !remaining.has(d)))
    check(ready.length, 'Dependency cycle blocks ' + [...remaining].join(', '))
    stages.push(ready)
    for (const id of ready) remaining.delete(id)
  }
  return { policy, byID, stages }
}
module.exports = { plan, check, sentence, object }
