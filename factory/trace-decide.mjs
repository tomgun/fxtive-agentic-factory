// The decision. Pure functions over explicit inputs: no file, process, clock or model access.
// The same input in any order gives the same ordered findings and decision.
import { digest, cmp, text, check, registerName } from './trace-model.mjs'
const guardKinds = ['test', 'harness', 'data', 'locked']
export const kindOf = (key) => key.slice(0, key.indexOf(':'))
export const nameOf = (key) => key.slice(key.indexOf(':') + 1)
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
