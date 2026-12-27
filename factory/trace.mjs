// Requirement tracing. Pure functions over explicit inputs: no file, process, clock or model access.
// The same input in any order gives the same ordered findings and decision.
import { createHash } from 'node:crypto'
export const registerName = 'fxtive.requirements.json'
export const digest = (v) =>
  createHash('sha256')
    .update(typeof v === 'string' ? v : JSON.stringify(v))
    .digest('hex')
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const idRe = /^[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d+$/
const fields = {
  root: ['schema', 'project', 'requirements', 'locked'],
  requirement: ['id', 'text', 'source', 'criteria', 'checks', 'components', 'protected', 'supersedes', 'retired', 'refs'],
  criterion: ['id', 'text', 'checks', 'components', 'protected'],
}
const text = (v) => (typeof v === 'string' ? v.trim() : '')
const strings = (v) =>
  Array.isArray(v) ? [...new Set(v.filter((s) => typeof s === 'string' && s.trim()).map(text))].sort(cmp) : []
function check(ref) {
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
    const own = Array.isArray(r.criteria) && r.criteria.length > 0
    const list = own
      ? r.criteria.slice(0, 50)
      : [{ id: 'C-1', text: r.text, checks: r.checks, components: r.components, protected: r.protected }]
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
      })
    }
    out.requirements.push({
      id,
      text: text(r.text),
      source: text(r.source),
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
export function nextId(ids) {
  const known = ids.filter((id) => idRe.test(id))
  const count = new Map()
  for (const id of known) {
    const p = id.replace(/-\d+$/, '')
    count.set(p, (count.get(p) || 0) + 1)
  }
  const prefix = [...count].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0]?.[0] || 'R'
  const max = Math.max(0, ...known.filter((id) => id.startsWith(prefix + '-')).map((id) => Number(id.match(/\d+$/)[0])))
  return prefix + '-' + (max + 1)
}
// One pass over a source file: which positions are code and where each bracket closes. Strings,
// template literals, comments and regular expressions are skipped as written. Returns null when
// the structure cannot be followed with certainty.
function lex(src) {
  const code = new Uint8Array(src.length),
    pair = new Map(),
    stack = []
  let prev = ''
  const template = (i) => {
    for (; i < src.length; i++) {
      if (src[i] === '\\') i++
      else if (src[i] === '`') return i + 1
      else if (src[i] === '$' && src[i + 1] === '{') {
        stack.push({ want: 'T' })
        return i + 2
      }
    }
    return -1
  }
  for (let i = 0; i < src.length; ) {
    const ch = src[i],
      two = src.slice(i, i + 2)
    if (two === '//') {
      const end = src.indexOf('\n', i)
      i = end < 0 ? src.length : end + 1
      continue
    }
    if (two === '/*') {
      const end = src.indexOf('*/', i + 2)
      if (end < 0) return null
      i = end + 2
      continue
    }
    if (ch === "'" || ch === '"') {
      let j = i + 1
      for (; j < src.length && src[j] !== ch; j++) {
        if (src[j] === '\n') return null
        if (src[j] === '\\') j++
      }
      if (j >= src.length) return null
      i = j + 1
      prev = ch
      continue
    }
    if (ch === '`') {
      i = template(i + 1)
      if (i < 0) return null
      prev = src[i - 1]
      continue
    }
    if (ch === '/') {
      // After a value a slash divides. Elsewhere it opens a regular expression, which ends on its own line.
      const word = /(?:^|[^\w$.])(?:return|typeof|case|of|in|void|delete|throw|yield|await|else|do)\s*$/.test(src.slice(Math.max(0, i - 16), i))
      if (/[\w$)\]}'"`]/.test(prev) && !word) {
        i++
        prev = '='
        continue
      }
      let j = i + 1,
        set = false
      for (; j < src.length && (set || src[j] !== '/'); j++) {
        if (src[j] === '\n') return null
        if (src[j] === '\\') j++
        else if (src[j] === '[') set = true
        else if (src[j] === ']') set = false
      }
      if (j >= src.length) return null
      i = j + 1
      while (/[a-z]/.test(src[i] || '')) i++
      prev = ')'
      continue
    }
    if ('([{'.includes(ch)) stack.push({ want: { '(': ')', '[': ']', '{': '}' }[ch], at: i })
    else if (')]}'.includes(ch)) {
      const top = stack.pop()
      if (ch === '}' && top?.want === 'T') {
        i = template(i + 1)
        if (i < 0) return null
        prev = src[i - 1]
        continue
      }
      if (top?.want !== ch) return null
      pair.set(top.at, i)
    }
    code[i] = 1
    if (!/\s/.test(ch)) prev = ch
    i++
  }
  return stack.length ? null : { code, pair }
}
// Structural picture of a node:test file: literal test names, what each test asserts and whether it
// is skipped. Content is compared exactly as written, so a reformatted test counts as changed.
// Everything outside the tests is helper code of every test in the file. When the structure of the
// file cannot be followed, `uncertain` is set and the caller guards the whole file. Meaning is never judged.
export function cases(source) {
  const re = /\b(?:test|it)(\.skip|\.todo)?\s*\(\s*(['"`])((?:\\.|(?!\2)[^\\\n])*)\2/g
  const all = [...source.matchAll(re)].filter((m) => !m[3].includes('${'))
  const seen = lex(source)
  const uncertain = !seen
  // Text that looks like a test inside a string or a comment is not one. A match inside an
  // earlier test is a subtest and belongs to that test.
  const found = [],
    ends = []
  for (const m of all) {
    if (uncertain || !seen.code[m.index] || m.index < (ends.at(-1) ?? 0)) continue
    found.push(m)
    ends.push(seen.pair.get(source.indexOf('(', m.index)) + 1)
  }
  // Without a known structure nothing is left out: every name that looks like a test is listed.
  if (uncertain) found.push(...all)
  const outside = [source.slice(0, found[0]?.index ?? source.length)]
  const list = found.map((m, i) => {
    const next = found[i + 1]?.index ?? source.length
    const body = source.slice(m.index, uncertain ? next : ends[i])
    // Blank space between two statements is the only text left out of the helper code.
    if (!uncertain && !/^[\s;]*$/.test(source.slice(ends[i], next))) outside.push(source.slice(ends[i], next))
    const asserts = {}
    for (const [, a, b] of body.matchAll(/\b(?:assert|expect)(?:\.(\w+))?(?:\.(\w+))?\s*\(/g)) {
      const kind = b || a || 'ok'
      asserts[kind] = (asserts[kind] || 0) + 1
    }
    return {
      name: m[3],
      digest: uncertain ? null : digest(body),
      asserts,
      skip: Boolean(m[1]) || /\b(?:skip|todo)\s*:\s*(?!false)/.test(body.slice(0, 300)) || /\.\s*skip\s*\(/.test(body),
    }
  })
  return { uncertain, harness: uncertain ? null : digest(outside), cases: list }
}
// Relative imports of a file as candidate project paths.
export function imports(name, text) {
  const found = []
  for (const match of text.matchAll(/(?:from\s+|import\s*\(?|require\s*\()\s*['"](\.[^'"]+)['"]/g)) {
    const stack = name.split('/').slice(0, -1)
    for (const part of match[1].split('/')) {
      if (part === '..') stack.pop()
      else if (part !== '.') stack.push(part)
    }
    for (const ext of ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.js'])
      found.push(stack.join('/') + ext)
  }
  return found
}
// Relative imports between known project files. Unresolved specifiers are dropped.
export function edgesOf(sources) {
  const known = new Set(Object.keys(sources)),
    edges = {}
  for (const name of [...known].sort(cmp)) {
    const deps = [...new Set(imports(name, sources[name]).filter((n) => known.has(n) && n !== name))]
    if (deps.length) edges[name] = deps.sort(cmp)
  }
  return edges
}
const guardKinds = ['test', 'harness', 'data', 'locked']
const kindOf = (key) => key.slice(0, key.indexOf(':'))
const nameOf = (key) => key.slice(key.indexOf(':') + 1)
// Everything a decision compares, as key → { digest, … }. `also` names protected items of the
// trusted baseline so that a removed link cannot make a changed test invisible.
export function items(state, also = []) {
  const { register: reg, profile, tests = {}, files = {}, checker } = state
  const out = {}
  const testItem = (ref) => {
    const c = check(ref)
    const hit = (tests[c.file]?.cases || []).filter((x) => x.name === c.name)
    out['test:' + ref] =
      hit.length === 1 && !tests[c.file].uncertain
        ? { digest: hit[0].digest, asserts: hit[0].asserts, skip: hit[0].skip, found: true }
        : // A test the scanner cannot see or cannot delimit is guarded by its whole file.
          { digest: files[c.file] || null, asserts: hit[0]?.asserts || {}, skip: hit.length === 1 && hit[0].skip, found: hit.length === 1, whole: true }
    out['harness:' + c.file] = { digest: tests[c.file]?.harness || files[c.file] || null }
  }
  for (const r of reg.requirements) {
    out['requirement:' + r.id] = {
      digest: digest([r.text, r.source, r.supersedes, r.retired, r.refs]),
      text: r.text,
      source: r.source,
      supersedes: r.supersedes,
      refs: r.refs,
      retired: r.retired,
    }
    const linked = profile.requirements?.[r.id] || []
    for (const c of r.criteria) {
      const guards = []
      // Every linked test is fingerprinted. Only those of a protected criterion become guards.
      for (const k of c.checks.filter((x) => x.kind === 'test')) testItem(k.ref)
      if (c.protected && !r.retired) {
        for (const k of c.checks.filter((x) => x.kind === 'test')) guards.push('test:' + k.ref, 'harness:' + k.file)
        // Files tied to the requirement in the test profile that are not tests: fixtures, snapshots.
        for (const name of linked.filter((n) => !tests[n])) {
          out['data:' + name] = { digest: files[name] || null }
          guards.push('data:' + name)
        }
      }
      out['criterion:' + c.ref] = {
        digest: digest([c.text, c.protected, c.checks.map((x) => x.ref), c.components]),
        text: c.text,
        protected: c.protected,
        checks: c.checks.map((x) => x.ref),
        components: c.components,
        guards: [...new Set(guards)].sort(cmp),
        retired: Boolean(r.retired),
      }
    }
  }
  for (const key of also) {
    if (Object.hasOwn(out, key)) continue
    const kind = kindOf(key)
    if (kind === 'test') testItem(nameOf(key))
    else if (kind === 'data' || kind === 'harness')
      out[key] = { digest: (kind === 'harness' && tests[nameOf(key)]?.harness) || files[nameOf(key)] || null }
  }
  for (const name of reg.locked) out['locked:' + name] = { digest: files[name] || null }
  for (const key of also)
    if (kindOf(key) === 'locked' && !Object.hasOwn(out, key)) out[key] = { digest: files[nameOf(key)] || null, unlocked: true }
  const node = [...(profile.node || [])].sort(cmp)
  out.profile = {
    digest: digest([node, profile.minTests, profile.audit, profile.requirements || {}]),
    node,
    minTests: profile.minTests,
    audit: profile.audit,
  }
  out.checker = { digest: String(checker) }
  return out
}
// Guards in force: those of protected criteria whose requirement has not been retired.
const guardedBy = (all) =>
  new Set(
    Object.entries(all)
      .filter(([key, v]) => v.guards && !all['requirement:' + nameOf(key).split('/')[0]]?.retired)
      .flatMap(([, v]) => v.guards),
  )
// The version of a criterion or requirement that is in force: the accepted one, or a draft itself.
export const inForce = (row) => row.accepted || row.proposed
export const guardsOf = (base) => Object.keys(base?.items || {}).filter((k) => guardKinds.includes(kindOf(k)))
const levels = ['block', 'review', 'warn', 'info']
const worst = ['failed', 'invalid', 'skipped', 'missing', 'stale', 'passed']
// Rule table and priority are documented in VAATIMUSTENHALLINTA.md. A blocking finding wins over
// a review request, which wins over a warning. No model output is an input here.
export function decide(input) {
  const { candidate, baseline = null, approvals = [], run = null, manual = [], probes = [], claims = [], legacy = [], scope } = input
  const reg = candidate.register
  const base = baseline?.items || null
  const cand = items(candidate, guardsOf(baseline))
  const findings = []
  const say = (level, code, target, message, next, more) =>
    findings.push({ level, code, target, message, next, ...more })
  const approved = (key, from, to) =>
    approvals.some((a) => a.key === key && (a.from ?? null) === from && (a.to ?? null) === to)
  for (const x of reg.problems)
    say(x.code === 'UNKNOWN-FIELD' ? 'warn' : 'block', x.code, x.target, x.message, 'Korjaa ' + registerName + '.')
  // Evidence is bound to the whole checked content, the checker and the run settings.
  const results = new Map()
  for (const r of run?.results || []) results.set(r.ref, [...(results.get(r.ref) || []), r.state])
  const current = run && run.content === candidate.content && run.checker === String(candidate.checker) && run.settings === candidate.settings
  // `single` is the version an older manual record without a named version can only mean.
  const proof = (ref, k, version, single) => {
    if (k.kind === 'manual') {
      const mine = manual.filter((m) => m.ref === ref && m.check === k.ref)
      const now = mine.filter((m) => m.content === candidate.content && (m.criterion ?? single) === version)
      if (!mine.length) return { state: 'missing' }
      if (!now.length) return { state: 'stale' }
      const last = now.at(-1)
      if (!text(last.by) || !['pass', 'fail'].includes(last.result)) return { state: 'invalid' }
      return { state: last.result === 'pass' ? 'passed' : 'failed', by: last.by, note: last.note }
    }
    if (!run) return { state: 'missing' }
    if (!current) return { state: 'stale' }
    if (!run.valid) return { state: 'invalid' }
    const hit = results.get(k.ref) || []
    if (!hit.length) return { state: 'missing' }
    if (hit.length > 1 || !['pass', 'fail', 'skip'].includes(hit[0])) return { state: 'invalid' }
    return { state: { pass: 'passed', fail: 'failed', skip: 'skipped' }[hit[0]] }
  }
  const tomb = new Set(baseline?.tombstones || [])
  const known = new Set(reg.requirements.map((r) => r.id))
  const guarded = guardedBy(base || {})
  const differs = (key) => guarded.has(key) && base[key] && cand[key] && base[key].digest !== cand[key].digest && !approved(key, base[key].digest, cand[key].digest)
  // One version of a criterion with its own links and its own evidence. `accepted` versions come
  // from the trusted baseline, never from the register file.
  const version = (ref, v, accepted, single, retired) => {
    const checks = v.checks.map(check).filter(Boolean).map((k) => {
      const exists = k.kind === 'test' && (candidate.tests?.[k.file]?.cases || []).some((x) => x.name === k.name)
      const p = proof(ref, k, v.digest, single)
      // A valid current run that executed the test proves it exists even when the scanner cannot see it.
      const seen = exists || (k.kind === 'test' && ['passed', 'failed', 'skipped'].includes(p.state))
      // Shown only while the probed test and the broken file are what they were in the probe.
      const probe = probes.findLast((x) => x.check === k.ref && x.test === cand['test:' + k.ref]?.digest && x.source === candidate.files[x.file])
      return {
        kind: k.kind,
        ref: k.ref,
        exists: k.kind === 'manual' ? null : seen,
        adequacy: probe?.state || 'unknown',
        ...(k.kind === 'test' ? { digest: cand['test:' + k.ref]?.digest ?? null } : {}),
        // The result is of a protected test that is no longer the accepted one.
        ...(accepted && k.kind === 'test' && (differs('test:' + k.ref) || differs('harness:' + k.file)) ? { altered: true } : {}),
        ...p,
      }
    })
    return {
      text: v.text,
      digest: v.digest,
      ...(accepted ? { version: v.version || 1 } : {}),
      protected: Boolean(v.protected),
      checks,
      components: v.components,
      verification: retired ? 'retired' : !checks.length ? 'unlinked' : worst.find((s) => checks.some((k) => k.state === s)),
    }
  }
  // 'accepted' | 'approved' | 'proposed' for a difference from the baseline, by its exact approval.
  const pending = (key, from, to) => (approved(key, from, to) ? 'approved' : 'proposed')
  const requirements = []
  for (const id of [...new Set([...known, ...Object.keys(base || {}).filter((k) => kindOf(k) === 'requirement').map(nameOf)])].sort(cmp)) {
    const key = 'requirement:' + id,
      b = base?.[key],
      c = known.has(id) ? cand[key] : undefined
    // A field that an older baseline did not record is unknown, not empty.
    const view = (x, accepted) => ({ text: x.text, source: x.source ?? null, supersedes: x.supersedes ?? null, refs: x.refs ?? null, retired: x.retired || '', digest: x.digest, ...(accepted ? { version: x.version || 1 } : {}) })
    const change = !b || b.retired ? null : !c ? 'remove' : b.digest === c.digest ? null : c.retired ? 'retire' : 'edit'
    requirements.push({
      id,
      intent: !b ? (c.retired ? 'retired' : 'draft') : b.retired ? 'retired' : change ? pending(key, b.digest, c?.digest ?? null) : 'accepted',
      change,
      accepted: b ? view(b, true) : null,
      proposed: c && (!b || b.digest !== c.digest) ? view(c) : null,
    })
  }
  for (const r of reg.requirements) {
    // A retired requirement keeps its entry and its number. Only a removed one frees nothing.
    if (tomb.has(r.id) && !base?.['requirement:' + r.id])
      say('block', 'ID-REUSED', r.id, 'Tunniste on jo käytetty poistetulla vaatimuksella.', 'Anna uusi tunniste.')
    for (const id of r.supersedes)
      if (!known.has(id) && !tomb.has(id))
        say('block', 'BROKEN-REF', r.id, 'Korvattavaa vaatimusta ei löydy: ' + id, 'Korjaa viite.')
  }
  const declared = new Map(reg.requirements.flatMap((r) => r.criteria.map((c) => [c.ref, { r, c }])))
  const criteria = []
  for (const ref of [...new Set([...declared.keys(), ...Object.keys(base || {}).filter((k) => kindOf(k) === 'criterion').map(nameOf)])].sort(cmp)) {
    const key = 'criterion:' + ref,
      rid = ref.split('/')[0],
      was = base?.[key],
      { r, c } = declared.get(ref) || {}
    const breq = base?.['requirement:' + rid],
      creq = r && cand['requirement:' + rid]
    const mine = c && { text: c.text, digest: cand[key].digest, protected: c.protected, checks: c.checks.map((k) => k.ref), components: c.components }
    // Retirement is in force only once the baseline says so. Until then it is a proposal.
    const retired = was ? Boolean(breq?.retired) : Boolean(r.retired)
    const change = !was || retired ? null : !c ? 'remove' : was.digest !== mine.digest ? 'edit' : r.retired && breq && breq.digest !== creq.digest ? 'retire' : null
    const intent = retired
      ? 'retired'
      : !was
        ? 'draft'
        : change === 'retire'
          ? pending('requirement:' + rid, breq.digest, creq.digest)
          : change
            ? pending(key, was.digest, mine?.digest ?? null)
            : 'accepted'
    const both = Boolean(was && c && was.digest !== mine.digest)
    const row = {
      ref,
      requirement: rid,
      intent,
      change,
      accepted: was ? version(ref, was, true, both ? undefined : was.digest, retired) : null,
      proposed: !was || both ? version(ref, mine, false, both ? undefined : mine.digest, retired) : null,
    }
    criteria.push(row)
    const force = row.accepted || row.proposed
    for (const k of force.checks)
      if (k.adequacy === 'survived')
        say('warn', 'TEST-INSENSITIVE', ref, 'Testi meni läpi tarkoituksella rikotulla toteutuksella: ' + k.ref, 'Tarkenna testiä.')
    // Broken links are defects of the register as it is written now.
    if (c) {
      for (const k of (row.proposed || row.accepted).checks)
        if (k.exists === false)
          say('block', 'BROKEN-REF', ref, 'Linkitettyä testiä ei löydy: ' + k.ref, 'Korjaa linkki tai palauta testi.')
      for (const name of c.components)
        if (!Object.hasOwn(candidate.files, name))
          say('block', 'BROKEN-REF', ref, 'Linkitettyä komponenttia ei löydy: ' + name, 'Korjaa linkki.')
    }
    if (retired || (scope && !scope.includes(ref))) continue
    // Only accepted behaviour can block, and it is judged by its own accepted checks.
    // A draft is shown but does not stop unrelated work.
    const level = was ? 'block' : 'warn'
    const state = force.verification
    const first = force.checks.find((k) => k.state === state)
    const why = {
      unlinked: ['NO-CHECK', 'Kriteerillä ei ole testiä eikä käsin tehtävää tarkistusta.', '/req link ' + ref + ' TIEDOSTO#TESTI'],
      failed: ['EVIDENCE-FAILED', 'Tarkistus epäonnistui: ' + first?.ref, 'Korjaa toteutus ja aja /verify.'],
      invalid: ['EVIDENCE-INVALID', 'Ajon tulos ei kelpaa näytöksi: ' + first?.ref, 'Aja /verify uudelleen.'],
      skipped: ['EVIDENCE-SKIPPED', 'Testi ohitettiin: ' + first?.ref, 'Poista ohitus ja aja /verify.'],
      missing: ['EVIDENCE-MISSING', 'Tarkistusta ei ole ajettu: ' + first?.ref, first?.kind === 'manual' ? '/req manual ' + ref + ' pass|fail' : 'Lisää testi profiiliin ja aja /verify.'],
      stale: ['EVIDENCE-STALE', 'Näyttö koskee vanhaa sisältöä: ' + first?.ref, first?.kind === 'manual' ? '/req manual ' + ref + ' pass|fail' : 'Aja /verify.'],
    }[state]
    if (why) say(level, why[0], ref, why[1], why[2])
    if (!was) say('warn', 'DRAFT', ref, 'Luonnos odottaa hyväksyntää.', '/req accept ' + rid, { key, from: null, to: mine.digest })
  }
  if (!base)
    say('review', 'NO-BASELINE', registerName, 'Luotettua lähtötasoa ei ole vahvistettu. Valvonta on vain neuvoa antava.', '/req baseline')
  else {
    // Compare the trusted baseline with the candidate. Both sides are walked so removals stay visible.
    const ask = (code, key, message, next, level = 'review') => {
      const from = base[key]?.digest ?? null,
        to = cand[key] && !cand[key].unlocked ? cand[key].digest : null
      if (!approved(key, from, to)) say(level, code, nameOf(key) || key, message, next || '/req approve SYY', { key, from, to })
    }
    // Tests, their helpers and data are guarded only for a protected criterion of the baseline.
    for (const key of [...new Set([...Object.keys(base), ...Object.keys(cand)])].sort(cmp)) {
      const b = base[key],
        c = cand[key],
        kind = kindOf(key) || key
      if (b && c && b.digest === c.digest && !c.unlocked) continue
      if (['test', 'harness', 'data'].includes(kind) && !guarded.has(key)) continue
      if (kind === 'criterion') {
        if (!b) continue
        if (!c) ask('CRITERION-REMOVED', key, 'Hyväksytty kriteeri puuttuu rekisteristä.')
        else {
          if (b.text !== c.text) ask('CRITERION-CHANGED', key, 'Hyväksytyn kriteerin teksti muuttui. Hyväksytty versio on voimassa: ' + b.text)
          const gone = b.checks.filter((x) => !c.checks.includes(x))
          if (gone.length) ask('LINK-REMOVED', key, 'Hyväksytty tarkistuslinkki poistui: ' + gone.join(', '))
          if (b.protected && !c.protected) ask('PROTECTION-REMOVED', key, 'Kriteerin suojaus poistettiin.')
          if (b.text === c.text && !gone.length && !(b.protected && !c.protected)) ask('LINK-CHANGED', key, 'Kriteerin linkit tai suojaus muuttuivat.')
        }
      } else if (kind === 'requirement') {
        if (!b) continue
        if (!c) ask('REQUIREMENT-REMOVED', key, 'Hyväksytty vaatimus puuttuu rekisteristä.')
        else ask(c.retired && !b.retired ? 'REQUIREMENT-RETIRED' : 'REQUIREMENT-CHANGED', key, c.retired && !b.retired ? 'Vaatimus ehdotetaan poistettavaksi: ' + c.retired : 'Hyväksytyn vaatimuksen tiedot muuttuivat.')
      } else if (kind === 'test') {
        if (!b) continue
        if (b.found && !c?.found) ask('TEST-REMOVED', key, 'Suojattu testi puuttuu tai sen nimi vaihtui.')
        else {
          const negative = (a) => (a.throws || 0) + (a.rejects || 0) + (a.doesNotMatch || 0) + (a.notEqual || 0)
          const total = (a) => Object.values(a).reduce((n, x) => n + x, 0)
          const reason = c.skip && !b.skip ? 'Testi on merkitty ohitettavaksi.' : negative(c.asserts) < negative(b.asserts) ? 'Odotettu hylkäys tai virhe poistui testistä.' : total(c.asserts) < total(b.asserts) ? 'Testissä on aiempaa vähemmän tarkistuksia.' : 'Suojattu testi muuttui. Merkityksen säilymistä ei voi todeta koneellisesti.'
          ask('TEST-CHANGED', key, reason)
        }
      } else if (kind === 'harness') {
        if (b) ask('HARNESS-CHANGED', key, 'Suojatun testin apukoodi tai tuonnit muuttuivat.')
      } else if (kind === 'data') {
        if (b) ask('TESTDATA-CHANGED', key, 'Suojatun vaatimuksen testidata tai tilannekuva muuttui.')
      } else if (kind === 'locked') {
        if (b && (!c || c.unlocked)) ask('LOCK-REMOVED', key, 'Tiedoston lukitus poistettiin.')
        else if (b && b.digest !== c.digest) ask('LOCKED-WRITE', key, 'Lukittu tiedosto muuttui ilman hyväksyntää.', undefined, 'block')
      } else if (key === 'profile') {
        const lost = b.node.filter((n) => !c.node.includes(n))
        if (lost.length || c.minTests < b.minTests || c.audit !== b.audit)
          ask('SELECTION-NARROWED', key, lost.length ? 'Testivalinnasta poistui: ' + lost.join(', ') : 'Testien vähimmäismäärä tai tarkistustaso heikkeni.')
      } else if (key === 'checker') ask('CHECKER-CHANGED', key, 'Tarkistimen versio muuttui: ' + b.digest + ' → ' + c.digest)
    }
  }
  // A marked sentence in a guide is a claim by that source. It never changes the requirement.
  const effective = new Map(criteria.map((c) => [c.ref, (c.accepted || c.proposed).text]))
  // Compared as written. Only the spacing between words and a final full stop are left out.
  const plain = (s) => s.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '')
  for (const claim of [...claims].sort((a, b) => cmp(a.file + a.ref + a.text, b.file + b.ref + b.text))) {
    if (scope && !scope.includes(claim.ref)) continue
    const want = effective.get(claim.ref)
    if (want === undefined) say('warn', 'DOC-ORPHAN', claim.ref, claim.file + ' viittaa tuntemattomaan kriteeriin.', 'Korjaa ohje.')
    else if (plain(want) !== plain(claim.text)) {
      const nums = (s) => (s.match(/\d+(?:[.,]\d+)?/g) || []).join(', ')
      say('warn', 'DOC-CONFLICT', claim.ref, claim.file + ' väittää: "' + claim.text + '". ' + (base?.['criterion:' + claim.ref] ? 'Hyväksytty' : 'Luonnos') + ': "' + want + '".' + (nums(want) !== nums(claim.text) ? ' Luvut eroavat: ' + nums(want) + ' ≠ ' + nums(claim.text) + '.' : ''), 'Korjaa ohje tai ehdota vaatimuksen muutosta.', { file: claim.file })
    }
  }
  const linked = new Set(reg.requirements.flatMap((r) => r.criteria.flatMap((c) => c.checks.map((k) => k.ref))))
  const loose = (candidate.profile.node || []).flatMap((file) => (candidate.tests?.[file]?.cases || []).map((x) => file + '#' + x.name)).filter((ref) => !linked.has(ref)).sort(cmp)
  const old = legacy.filter((r) => !known.has(r.id) && !tomb.has(r.id)).map((r) => r.id).sort(cmp)
  if (!scope && old.length)
    say('warn', 'UNCONFIRMED', registerName, 'Spekseissä tai testiprofiilissa on vaatimuksia, joita ei ole rekisterissä: ' + old.join(', '), '/req adopt')
  if (!scope && loose.length && reg.requirements.length)
    say('info', 'UNMAPPED-TEST', registerName, loose.length + ' testiä ei liity mihinkään kriteeriin.', '/req link VIITE TIEDOSTO#TESTI')
  findings.sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level) || cmp(a.code, b.code) || cmp(a.target, b.target) || cmp(a.message, b.message))
  const decision = findings.some((f) => f.level === 'block') ? 'block' : findings.some((f) => f.level === 'review') ? 'review' : findings.some((f) => f.level === 'warn') ? 'warn' : 'pass'
  return {
    schema: 2,
    decision,
    exit: { block: 2, review: 3, warn: 0, pass: 0 }[decision],
    trust: base ? 'baseline' : 'advisory',
    content: candidate.content,
    next: findings[0]?.next || '',
    findings,
    criteria,
    requirements,
    unmapped: { tests: loose, requirements: old },
    // What this check cannot see, said every time.
    unknown: [
      'Kirjaamattomia käyttötapauksia ei tunnisteta.',
      'Kriteerin tekstin ja testin merkitysvastaavuutta ei todisteta.',
      'Testin riittävyys on tuntematon, ellei sitä ole osoitettu rikotulla toteutuksella.',
    ],
  }
}
// What a change may not introduce: findings of the candidate that the project did not already have.
// Unproven evidence that was unproven before is shown in status but does not stop the change.
export function introduced(before, after) {
  const soft = (c) => (['EVIDENCE-MISSING', 'EVIDENCE-STALE', 'NO-CHECK'].includes(c) ? 'UNPROVEN' : c)
  const had = new Set(before.findings.map((f) => soft(f.code) + '|' + f.target + '|' + (f.to ?? '')))
  return after.findings.filter(
    (f) => ['block', 'review'].includes(f.level) && f.code !== 'NO-BASELINE' && !had.has(soft(f.code) + '|' + f.target + '|' + (f.to ?? '')),
  )
}
// Move the trusted baseline forward: approved differences, new guards and a widened test profile.
// Anything else keeps its trusted value, so an unapproved edit never becomes the baseline.
export function fold(baseline, candidate, approvals = [], reason = '') {
  const cand = items(candidate, guardsOf(baseline))
  if (!baseline)
    return {
      items: Object.fromEntries(Object.entries(cand).map(([k, v]) => [k, ['criterion', 'requirement'].includes(kindOf(k)) ? { ...v, version: 1 } : v])),
      tombstones: [],
      log: [{ key: '*', from: null, to: candidate.content, reason: reason || 'Lähtötaso vahvistettu' }],
      used: [],
    }
  const out = { ...baseline.items },
    guarded = guardedBy(baseline.items),
    tombstones = new Set(baseline.tombstones),
    log = [...(baseline.log || [])],
    used = []
  for (const key of [...new Set([...Object.keys(out), ...Object.keys(cand)])].sort(cmp)) {
    const b = out[key],
      c = cand[key],
      kind = kindOf(key) || key
    const from = b?.digest ?? null,
      to = c && !c.unlocked ? c.digest : null
    if (b && from === to) continue
    const ok = approvals.find((a) => a.key === key && (a.from ?? null) === from && (a.to ?? null) === to)
    const widened = key === 'profile' && b && c && b.node.every((n) => c.node.includes(n)) && c.minTests >= b.minTests && c.audit === b.audit
    if (ok) {
      used.push(ok)
      const version = (b?.version || 0) + 1
      if (!c || c.unlocked) {
        delete out[key]
        if (kind === 'requirement') tombstones.add(nameOf(key))
      } else out[key] = ['criterion', 'requirement'].includes(kind) ? { ...c, version } : c
      if (kind === 'requirement' && c?.retired) tombstones.add(nameOf(key))
      log.push({ key, from, to, reason: ok.reason, version })
    } else if ((!b && c && (guardKinds.includes(kind) || key === 'profile' || key === 'checker')) || widened) out[key] = c
    else if (['test', 'harness', 'data'].includes(kind) && !guarded.has(key)) {
      // Nothing protected depends on it yet, so it simply follows the project.
      if (c) out[key] = c
      else delete out[key]
    }
  }
  // An accepted criterion brings its requirement along.
  for (const key of Object.keys(out)) {
    const req = 'requirement:' + nameOf(key).split('/')[0]
    if (kindOf(key) === 'criterion' && !out[req] && cand[req]) out[req] = { ...cand[req], version: 1 }
  }
  return { items: out, tombstones: [...tombstones].sort(cmp), log, used }
}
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
// Read-only projection of a decision for other tools. See contract/README.md. Contains no source
// code, logs, secrets, names or machine paths. Wall-clock time is kept outside the comparable content.
// An item of a requirement or criterion is the version in force. A pending change is a separate
// `proposal` item, and every link hangs on the version it belongs to.
export const contract = { name: 'fxtive-trace', major: 2, minor: 0 }
export function exportView({ project, candidate, decision, producer, legacy = [] }) {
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
  const proven = (k) => ['passed', 'failed', 'skipped'].includes(k.state)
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
    add('requirement', key, { ...head(r, inForce(r)), axes: axes({ intent: intentOf(r) }) })
    links(key, inForce(r), r.accepted ? 'baseline' : 'register')
    if (r.accepted && r.change) {
      add('proposal', 'proposal:' + key, { ...(r.proposed ? { title: r.proposed.text } : {}), digest: r.proposed?.digest ?? null, change: r.change, ...(r.proposed?.retired ? { note: r.proposed.retired } : {}), basis: 'claim', axes: axes({ intent: r.intent }) })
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
        else add('test', from, { title: k.ref, digest: k.digest, basis: 'observation', exists: k.exists, adequacy: k.adequacy, axes: axes({ verification: k.state }) })
        // The state of this check for this version, as the decision has it.
        rel('verifies', from, id, origin, 'claim', { state: k.state, ...(k.altered ? { altered: true } : {}) })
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
          ...(k.kind === 'manual' ? { criterion: v.digest, result: k.state } : { checker: String(candidate.checker), settings: candidate.settings }),
          basis: 'observation',
          axes: axes({}),
        })
        rel('concerns', run, from, 'run', 'observation', { result: k.state })
      }
    }
    const v = inForce(c)
    add('criterion', key, { ...head(c, v), axes: axes({ intent: intentOf(c), verification: v.verification, protection: v.protected ? 'protected' : 'none' }) })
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
  return {
    project: data.project.id,
    schema: data.schema,
    items: data.items,
    relations: data.relations.filter((x) => !broken.includes(x)),
    broken,
    // An imported file is a claim by its producer. It is never proof of approval here.
    trusted: false,
  }
}
// One text form of a decision for every interface: deviations first, then the criteria.
const labels = { block: 'ESTETTY', review: 'TARKASTETTAVA', warn: 'VAROITUKSIA', pass: 'KUNNOSSA' }
const marks = { block: '✖', review: '?', warn: '!', info: '·' }
const states = { passed: 'läpäisty', failed: 'epäonnistui', skipped: 'ohitettu', missing: 'ei ajettu', stale: 'vanhentunut', invalid: 'virheellinen ajo', unlinked: 'ei tarkistusta', retired: 'poistettu' }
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
    '    ' + lead + (k.kind === 'manual' ? 'käsin ' : 'testi ') + k.ref + ' · ' + (k.exists === false ? 'ei löydy · ' : k.exists ? 'löytyy · ' : '') + states[k.state] + (k.by ? ' · tarkisti ' + k.by : '') + (k.altered ? ' · suojattu testi on muuttunut hyväksymättä' : '') + ' · riittävyys ' + ({ killed: 'osoitettu rikotulla toteutuksella', survived: 'ei reagoinut rikottuun toteutukseen' }[k.adequacy] || 'tuntematon')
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
  if (!ref) {
    if (d.unmapped.tests.length) rows.push('Kartoittamatta: ' + d.unmapped.tests.length + ' testiä ilman kriteeriä.')
    rows.push('Ei tunnisteta: ' + d.unknown.join(' '))
  }
  return rows
}
// Lossless view of a row of Fxtive's own quality register in the same shape. Nothing is migrated.
export const adaptQuality = (row) => ({ id: row.id, text: row.must, checks: row.tests, components: row.files })
