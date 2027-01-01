// The requirement register as data: identifiers, the lenient reader and content digests.
// Pure: no file, process, clock or model access.
import { createHash } from 'node:crypto'
export const registerName = 'fxtive.requirements.json'
export const digest = (v) =>
  createHash('sha256')
    .update(typeof v === 'string' ? v : JSON.stringify(v))
    .digest('hex')
export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const idRe = /^[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d+$/
const fields = {
  root: ['schema', 'project', 'requirements', 'locked'],
  requirement: ['id', 'text', 'source', 'why', 'kind', 'depends', 'criteria', 'checks', 'components', 'protected', 'debt', 'supersedes', 'retired', 'refs', 'author'],
  criterion: ['id', 'text', 'checks', 'components', 'protected', 'debt'],
}
export const authors = ['human', 'agent', 'mixed']
export const text = (v) => (typeof v === 'string' ? v.trim() : '')
const strings = (v) =>
  Array.isArray(v) ? [...new Set(v.filter((s) => typeof s === 'string' && s.trim()).map(text))].sort(cmp) : []
export function check(ref) {
  if (ref.startsWith('manual:') && ref.length > 7) return { kind: 'manual', ref }
  const at = ref.indexOf('#')
  if (at > 0 && at < ref.length - 1 && /^[\w][\w./-]*$/.test(ref.slice(0, at)))
    return { kind: 'test', ref, file: ref.slice(0, at), name: ref.slice(at + 1) }
}
// Lenient reader: a broken entry becomes a finding instead of hiding the rest of the register.
// A small requirement needs no criteria: its own sentence is criterion C-1.
export function register(raw) {
  const problems = []
  const out = { project: '', requirements: [], locked: [], problems }
  if (raw === undefined) return out
  if (!raw || typeof raw !== 'object' || raw.schema !== 1 || !Array.isArray(raw.requirements))
    throw Error('Tuntematon vaatimusrekisteri. Tuettu skeema on 1.')
  const note = (code, target, message) => problems.push({ code, target, message })
  const extra = (kind, obj, target) => {
    for (const k of Object.keys(obj))
      if (!fields[kind].includes(k)) note('UNKNOWN-FIELD', target, 'Tuntematon kenttä jätettiin huomiotta: ' + k)
  }
  extra('root', raw, registerName)
  out.project = text(raw.project)
  out.locked = strings(raw.locked)
  const seen = new Set()
  for (const r of raw.requirements.slice(0, 500)) {
    const id = text(r?.id)
    if (!idRe.test(id) || !text(r.text)) {
      note('BAD-ENTRY', id || '?', 'Vaatimukselta puuttuu kelvollinen tunniste tai teksti.')
      continue
    }
    if (seen.has(id)) {
      note('DUP-ID', id, 'Sama tunniste on rekisterissä kahdesti.')
      continue
    }
    seen.add(id)
    extra('requirement', r, id)
    if (text(r.author) && !authors.includes(text(r.author))) note('BAD-AUTHOR', id, 'Tuntematon muotoilija jätettiin huomiotta: ' + text(r.author).slice(0, 40))
    const own = Array.isArray(r.criteria) && r.criteria.length > 0
    const list = own
      ? r.criteria.slice(0, 50)
      : [{ id: 'C-1', text: r.text, checks: r.checks, components: r.components, protected: r.protected, debt: r.debt }]
    const inner = new Set(),
      criteria = []
    for (const c of list) {
      const cid = text(c?.id),
        ref = id + '/' + cid
      if (!/^C-\d+$/.test(cid) || !text(c.text)) {
        note('BAD-ENTRY', id, 'Kriteeriltä puuttuu tunniste (C-1, C-2 …) tai teksti.')
        continue
      }
      if (inner.has(cid)) {
        note('DUP-ID', ref, 'Sama kriteerin tunniste on vaatimuksessa kahdesti.')
        continue
      }
      inner.add(cid)
      extra('criterion', c, ref)
      const checks = []
      for (const s of strings(c.checks)) {
        const parsed = check(s)
        if (parsed) checks.push(parsed)
        else note('BAD-CHECK', ref, 'Tarkistuksen muoto on TIEDOSTO#TESTIN NIMI tai manual:KUVAUS: ' + s)
      }
      criteria.push({
        id: cid,
        ref,
        text: text(c.text),
        checks,
        components: strings(c.components),
        protected: c.protected === true,
        // A shortfall known and accepted for now. It never hides a new one.
        debt: text(c.debt),
      })
    }
    out.requirements.push({
      id,
      text: text(r.text),
      source: text(r.source),
      // Why it exists, what sort of statement it is and what it builds on. All optional.
      why: text(r.why),
      // Who worded this version of the text: a person, a model, or both. Empty when nobody recorded it.
      author: authors.includes(text(r.author)) ? text(r.author) : '',
      kind: text(r.kind),
      depends: strings(r.depends),
      criteria: criteria.sort((a, b) => cmp(a.ref, b.ref)),
      supersedes: strings(r.supersedes),
      retired: text(r.retired),
      refs: (Array.isArray(r.refs) ? r.refs : [])
        .filter((x) => x && text(x.ref))
        .map((x) => ({ type: text(x.type) || 'viite', ref: text(x.ref), note: text(x.note) }))
        .sort((a, b) => cmp(a.type + a.ref, b.type + b.ref)),
    })
  }
  out.requirements.sort((a, b) => cmp(a.id, b.id))
  return out
}
// Next free identifier. Numbers of retired and removed requirements are never handed out again.
// The prefix is the one the project uses most. OBS is kept for behaviour observed from existing
// tests, so an ordinary requirement never takes it by accident.
export function nextId(ids, fixed) {
  const known = ids.filter((id) => idRe.test(id))
  const count = new Map()
  for (const id of known) {
    const p = id.replace(/-\d+$/, '')
    if (p !== 'OBS') count.set(p, (count.get(p) || 0) + 1)
  }
  const prefix = fixed || [...count].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0]?.[0] || 'R'
  const max = Math.max(0, ...known.filter((id) => id.startsWith(prefix + '-')).map((id) => Number(id.match(/\d+$/)[0])))
  return prefix + '-' + (max + 1)
}
