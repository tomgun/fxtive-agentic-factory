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
      // Fields added later join the digest only when used, so an earlier baseline stays equal.
      digest: digest([...(r.author ? [{ author: r.author }] : []), r.text, r.source, r.supersedes, r.retired, r.refs, ...(r.why || r.kind || r.depends.length ? [r.why, r.kind, r.depends] : [])]),
      text: r.text,
      source: r.source,
      why: r.why,
      ...(r.author ? { author: r.author } : {}),
      kind: r.kind,
      depends: r.depends,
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
        digest: digest([c.text, c.protected, c.checks.map((x) => x.ref), c.components, ...(c.debt ? [c.debt] : [])]),
        text: c.text,
        protected: c.protected,
        debt: c.debt,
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
/**
 * One deviation. `key`, `from` and `to` are present when an approval of exactly that difference would settle it.
 * @typedef {{ level: 'block' | 'review' | 'warn' | 'info', code: string, target: string, message: string, next?: string, key?: string, from?: string | null, to?: string | null, file?: string }} Finding
 * One linked check of one version of a criterion. `result` is what the check did, `state` what that is worth for this version.
 * @typedef {{ kind: 'test' | 'manual', ref: string, file?: string, exists: boolean | null, adequacy: string, coverage: 'unknown' | 'unassessed' | 'attested', result: string, state: string, because?: string, digest?: string | null, altered?: boolean, attested?: string, by?: string, note?: string }} CheckRow
 * One version of a criterion with its own links and its own evidence.
 * @typedef {{ text: string, digest: string, version?: number, protected: boolean, debt?: string, checks: CheckRow[], components: string[], verification: string }} VersionRow
 * A criterion in the decision: the accepted version from the trusted baseline and, apart from it, what the register file proposes.
 * @typedef {{ ref: string, requirement: string, intent: 'accepted' | 'proposed' | 'approved' | 'draft' | 'retired', change: 'edit' | 'retire' | 'remove' | null, accepted: VersionRow | null, proposed: VersionRow | null }} CriterionRow
 */
const levels = ['block', 'review', 'warn', 'info']
const worst = ['failed', 'invalid', 'skipped', 'missing', 'stale', 'unassessed', 'passed']
// Rule table and priority are documented in VAATIMUSTENHALLINTA.md. A blocking finding wins over
// a review request, which wins over a warning. No model output is an input here.
export function decide(input) {
  const { candidate, baseline = null, approvals = [], run = null, manual = [], probes = [], covers = [], claims = [], legacy = [], scope } = input
  const reg = candidate.register
  const base = baseline?.items || null
  const cand = items(candidate, guardsOf(baseline))
  /** @type {Finding[]} */
  const findings = []
  const say = (level, code, target, message, next, more) =>
    findings.push({ level, code, target, message, next, ...more })
  const approved = (key, from, to) =>
    approvals.some((a) => a.key === key && (a.from ?? null) === from && (a.to ?? null) === to)
  for (const x of reg.problems)
    say(x.code === 'UNKNOWN-FIELD' ? 'warn' : 'block', x.code, x.target, x.message, 'Korjaa ' + registerName + '.')
  // Evidence belongs to one test file. It holds while the checker and the run settings are the same
  // and nothing the file can be shown to depend on has changed. When that set cannot be closed, the
  // result is bound to everything a run can read. `because` says what made a result old.
  const selected = new Set(candidate.profile.node || [])
  const named = (list) => list.slice(0, 3).join(', ') + (list.length > 3 ? ' ja ' + (list.length - 3) + ' muuta' : '')
  const differing = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((n) => a[n] !== b[n] && n !== registerName).sort(cmp)
  const fresh = new Map()
  const freshness = (file) => {
    if (fresh.has(file)) return fresh.get(file)
    const e = run?.tests?.[file],
      now = candidate.closures?.[file]
    let out
    if (!selected.has(file)) out = { state: 'missing', because: 'Testitiedosto ei ole testivalinnassa.' }
    else if (!e) out = { state: 'missing', because: run?.tests ? 'Testitiedostoa ei ole ajettu.' : 'Testejä ei ole ajettu.' }
    else if (run.checker !== String(candidate.checker)) out = { state: 'stale', because: 'Tarkistin vaihtui: ' + run.checker + ' → ' + candidate.checker + '.' }
    else if (run.settings !== candidate.settings) out = { state: 'stale', because: 'Ajoympäristö tai tarkistustaso vaihtui.' }
    else if ((run.platform ?? null) !== (candidate.platform ?? null)) out = { state: 'stale', because: 'Käyttöjärjestelmä, suoritin tai Node-versio vaihtui: ' + (run.platform || 'tuntematon') + ' → ' + candidate.platform + '.' }
    else if (e.deps && !e.open && now && !now.open) {
      const moved = differing(e.deps, now.deps)
      out = moved.length ? { state: 'stale', because: 'Testi tai sen tuoma koodi muuttui: ' + named(moved) + '.' } : { state: 'current' }
    } else if (e.exec === candidate.exec) out = { state: 'current' }
    else {
      const moved = differing(run.files, candidate.files)
      out = { state: 'stale', because: 'Projekti muuttui' + (moved.length ? ' (' + named(moved) + ')' : '') + ', eikä testin riippuvuuksia voi rajata: ' + (now?.open || e.open || 'tuntematon syy') + '.' }
    }
    fresh.set(file, out)
    return out
  }
  const results = new Map()
  for (const e of Object.values(run?.tests || {})) for (const r of e.results || []) results.set(r.ref, [...(results.get(r.ref) || []), r.state])
  // `single` is the version an older manual record without a named version can only mean.
  const proof = (ref, k, version, single) => {
    if (k.kind === 'manual') {
      const mine = manual.filter((m) => m.ref === ref && m.check === k.ref)
      // A manual result is given for the program, not for the register: either identifier of the same content counts.
      const now = mine.filter((m) => (m.exec ? m.exec === candidate.exec : m.content === candidate.content) && (m.criterion ?? single) === version)
      if (!mine.length) return { state: 'missing' }
      if (!now.length) return { state: 'stale', because: mine.some((m) => (m.criterion ?? single) === version) ? 'Projekti muuttui käsin tehdyn tarkistuksen jälkeen.' : 'Tulos annettiin kriteerin toiselle versiolle.' }
      const last = now.at(-1)
      if (!text(last.by) || !['pass', 'fail'].includes(last.result)) return { state: 'invalid' }
      return { state: last.result === 'pass' ? 'passed' : 'failed', by: last.by, note: last.note }
    }
    const f = freshness(k.file)
    if (f.state !== 'current') return f
    if (!run.tests[k.file].valid) return { state: 'invalid' }
    const hit = results.get(k.ref) || []
    if (!hit.length) return { state: 'missing', because: 'Testiä ei ollut ajossa.' }
    if (hit.length > 1 || !['pass', 'fail', 'skip'].includes(hit[0])) return { state: 'invalid' }
    return { state: { pass: 'passed', fail: 'failed', skip: 'skipped' }[hit[0]] }
  }
  const tomb = new Set(baseline?.tombstones || [])
  const known = new Set(reg.requirements.map((r) => r.id))
  const guarded = guardedBy(base || {})
  const differs = (key) => guarded.has(key) && base[key] && cand[key] && base[key].digest !== cand[key].digest && !approved(key, base[key].digest, cand[key].digest)
  // One version of a criterion with its own links and its own evidence. `accepted` versions come
  // from the trusted baseline, never from the register file.
  // `was` is the accepted version a proposal would replace.
  const version = (ref, v, accepted, single, retired, was) => {
    const checks = v.checks.map(check).filter(Boolean).map((k) => {
      const exists = k.kind === 'test' && (candidate.tests?.[k.file]?.cases || []).some((x) => x.name === k.name)
      let p = proof(ref, k, v.digest, single)
      // A passing test that is the same as it was before the text of its criterion changed shows
      // that the program still does what it did. It does not show the new text. A person can say
      // that it does: that statement is kept apart from the result and from adequacy.
      const now = k.kind === 'test' ? cand['test:' + k.ref]?.digest : null
      const carried = Boolean(now) && (accepted ? v.carried?.[k.ref] === now : Boolean(was) && was.text !== v.text && (was.tests?.[k.ref] ?? (baseline.files?.[k.file] && baseline.files[k.file] === candidate.files[k.file] ? now : null)) === now)
      const said = carried && covers.findLast((x) => x.ref === ref && x.check === k.ref && x.text === digest(v.text) && x.test === now)
      const coverage = said ? 'attested' : carried ? 'unassessed' : 'unknown'
      // `result` is what the test did. `state` is what that is worth for this version of the criterion.
      const result = p.state
      if (coverage === 'unassessed' && p.state === 'passed') p = { state: 'unassessed', because: 'Kriteerin teksti muuttui, testi ei.' }
      // A valid current run that executed the test proves it exists even when the scanner cannot see it.
      const seen = exists || (k.kind === 'test' && ['passed', 'failed', 'skipped'].includes(p.state))
      // Shown only while the probed test and the broken file are what they were in the probe.
      const probe = probes.findLast((x) => x.check === k.ref && x.test === cand['test:' + k.ref]?.digest && x.source === candidate.files[x.file])
      return {
        kind: k.kind,
        ref: k.ref,
        ...(k.kind === 'test' ? { file: k.file } : {}),
        exists: k.kind === 'manual' ? null : seen,
        adequacy: probe?.state || 'unknown',
        coverage,
        result,
        ...(said ? { attested: said.by } : {}),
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
      ...(v.debt ? { debt: v.debt } : {}),
      checks,
      components: v.components,
      verification: retired ? 'retired' : !checks.length ? 'unlinked' : worst.find((s) => checks.some((k) => k.state === s)),
    }
  }
  // 'accepted' | 'approved' | 'proposed' for a difference from the baseline, by its exact approval.
  /** @returns {'approved' | 'proposed'} */
  const pending = (key, from, to) => (approved(key, from, to) ? 'approved' : 'proposed')
  const requirements = []
  for (const id of [...new Set([...known, ...Object.keys(base || {}).filter((k) => kindOf(k) === 'requirement').map(nameOf)])].sort(cmp)) {
    const key = 'requirement:' + id,
      b = base?.[key],
      c = known.has(id) ? cand[key] : undefined
    // A field that an older baseline did not record is unknown, not empty.
    const view = (x, accepted) => ({ text: x.text, source: x.source ?? null, why: x.why || '', author: x.author || '', kind: x.kind || '', depends: x.depends || [], supersedes: x.supersedes ?? null, refs: x.refs ?? null, retired: x.retired || '', digest: x.digest, ...(accepted ? { version: x.version || 1 } : {}) })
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
    for (const id of r.depends) if (!known.has(id)) say('block', 'BROKEN-REF', r.id, 'Vaatimusta, josta tämä riippuu, ei löydy: ' + id, 'Korjaa viite.')
  }
  const declared = new Map(reg.requirements.flatMap((r) => r.criteria.map((c) => [c.ref, { r, c }])))
  /** @type {CriterionRow[]} */
  const criteria = []
  for (const ref of [...new Set([...declared.keys(), ...Object.keys(base || {}).filter((k) => kindOf(k) === 'criterion').map(nameOf)])].sort(cmp)) {
    const key = 'criterion:' + ref,
      rid = ref.split('/')[0],
      was = base?.[key],
      { r, c } = declared.get(ref) || {}
    const breq = base?.['requirement:' + rid],
      creq = r && cand['requirement:' + rid]
    const mine = c && { text: c.text, digest: cand[key].digest, protected: c.protected, debt: c.debt, checks: c.checks.map((k) => k.ref), components: c.components }
    // Retirement is in force only once the baseline says so. Until then it is a proposal.
    const retired = was ? Boolean(breq?.retired) : Boolean(r.retired)
    /** @type {CriterionRow['change']} */
    const change = !was || retired ? null : !c ? 'remove' : was.digest !== mine.digest ? 'edit' : r.retired && breq && breq.digest !== creq.digest ? 'retire' : null
    /** @type {CriterionRow['intent']} */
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
      proposed: !was || both ? version(ref, mine, false, both ? undefined : mine.digest, retired, was) : null,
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
    // A shortfall that was accepted as known does not stop other work. It is still said every time.
    const level = was && !force.debt ? 'block' : 'warn'
    const state = force.verification
    if (force.debt && was)
      say('warn', state === 'passed' ? 'DEBT-CLEARED' : 'KNOWN-DEBT', ref, state === 'passed' ? 'Tunnetuksi kirjattu puute näyttää korjatulta: ' + force.debt : 'Tunnettu puute: ' + force.debt, state === 'passed' ? '/req debt ' + ref + ' (ilman tekstiä poistaa merkinnän)' : 'Korjaa puute, kun se on vuorossa.')
    const first = force.checks.find((k) => k.state === state)
    const why = {
      unlinked: ['NO-CHECK', 'Kriteerillä ei ole testiä eikä käsin tehtävää tarkistusta.', '/req link ' + ref + ' TIEDOSTO#TESTI'],
      failed: ['EVIDENCE-FAILED', 'Tarkistus epäonnistui: ' + first?.ref, 'Korjaa toteutus ja aja /verify.'],
      invalid: ['EVIDENCE-INVALID', 'Ajon tulos ei kelpaa näytöksi: ' + first?.ref, 'Aja /verify uudelleen.'],
      skipped: ['EVIDENCE-SKIPPED', 'Testi ohitettiin: ' + first?.ref, 'Poista ohitus ja aja /verify.'],
      missing: ['EVIDENCE-MISSING', 'Tarkistusta ei ole ajettu: ' + first?.ref + (first?.because ? ' · ' + first.because : ''), first?.kind === 'manual' ? '/req manual ' + ref + ' pass|fail' : selected.has(first?.file) ? 'Aja /verify.' : 'Lisää testi profiiliin ja aja /verify.'],
      unassessed: ['EVIDENCE-UNASSESSED', 'Kriteerin teksti muuttui, mutta sen testi on sama kuin ennen: ' + first?.ref + '. Läpäisty tulos ei osoita uutta tekstiä.', 'Päivitä testi tai vahvista kattavuus: /req covers ' + ref + ' PERUSTELU'],
      stale: ['EVIDENCE-STALE', 'Näyttö on vanhentunut: ' + first?.ref + (first?.because ? ' · ' + first.because : ''), first?.kind === 'manual' ? '/req manual ' + ref + ' pass|fail' : 'Aja /verify stale (vain vanhentuneet) tai /verify.'],
    }[state]
    if (why) say(level, why[0], ref, why[1], why[2])
    if (!was) say('warn', 'DRAFT', ref, 'Luonnos odottaa hyväksyntää.', '/req accept ' + rid, { key, from: null, to: mine.digest })
  }
  if (!base)
    say('review', 'NO-BASELINE', registerName, 'Luotettua lähtötasoa ei ole vahvistettu. Valvonta on vain neuvoa antava.', candidate.carried ? '/req carry in (projektissa on toiselta koneelta viety tila) tai /req baseline' : '/req baseline')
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
  // Which results still hold and which test files a selective run needs, with the reason.
  const evidence = { current: [], stale: [], missing: [] }
  for (const file of [...selected].sort(cmp)) {
    const f = freshness(file)
    if (f.state === 'current') evidence.current.push(file)
    else evidence[f.state].push({ file, because: f.because })
  }
  evidence.rerun = [...evidence.stale, ...evidence.missing].map((x) => x.file).sort(cmp)
  return {
    schema: 2,
    decision,
    evidence,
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
// Evidence from a flat list of results of a caller that ran the tests itself. Dependencies were
// not recorded, so every result is bound to the whole content.
export const evidenceFrom = ({ checker, settings, exec, results, valid = true, files = [], platform }) => ({
  checker,
  settings,
  platform,
  exec,
  files: {},
  tests: Object.fromEntries(
    [...new Set([...files, ...results.map((r) => r.ref.slice(0, r.ref.indexOf('#')))])].map((f) => [f, { valid, exec, deps: null, open: 'riippuvuuksia ei kirjattu', results: results.filter((r) => r.ref.startsWith(f + '#')) }]),
  ),
})
// What a change may not introduce: findings of the candidate that the project did not already have.
// Unproven evidence that was unproven before is shown in status but does not stop the change.
export function introduced(before, after) {
  const soft = (c) => (['EVIDENCE-MISSING', 'EVIDENCE-STALE', 'EVIDENCE-UNASSESSED', 'NO-CHECK'].includes(c) ? 'UNPROVEN' : c)
  const had = new Set(before.findings.map((f) => soft(f.code) + '|' + f.target + '|' + (f.to ?? '')))
  return after.findings.filter(
    (f) => ['block', 'review'].includes(f.level) && f.code !== 'NO-BASELINE' && !had.has(soft(f.code) + '|' + f.target + '|' + (f.to ?? '')),
  )
}
// Move the trusted baseline forward: approved differences, new guards and a widened test profile.
// Anything else keeps its trusted value, so an unapproved edit never becomes the baseline.
export function fold(baseline, candidate, approvals = [], reason = '') {
  const cand = items(candidate, guardsOf(baseline))
  // The linked tests as they were when a criterion version was accepted.
  const testsOf = (c) => Object.fromEntries(c.checks.filter((ref) => cand['test:' + ref]?.digest).map((ref) => [ref, cand['test:' + ref].digest]))
  const stamp = (k, v, version, carried) => (kindOf(k) === 'criterion' ? { ...v, version, tests: testsOf(v), ...(carried && Object.keys(carried).length ? { carried } : {}) } : kindOf(k) === 'requirement' ? { ...v, version } : v)
  // Behaviour that was only observed from existing tests is not made normative by confirming the
  // starting point. It stays a draft until a person accepts it by name.
  const observed = new Set(candidate.register.requirements.filter((r) => r.kind === 'observed').map((r) => r.id))
  if (!baseline)
    return {
      items: Object.fromEntries(
        Object.entries(cand)
          .filter(([k]) => !(['criterion', 'requirement'].includes(kindOf(k)) && observed.has(nameOf(k).split('/')[0])))
          .map(([k, v]) => [k, stamp(k, v, 1)]),
      ),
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
      } else {
        // Tests that did not change when the text did are carried over: they were written for the earlier text.
        const now = kind === 'criterion' ? testsOf(c) : {}
        const fileOf = (ref) => ref.slice(0, ref.indexOf('#'))
        const carried =
          kind === 'criterion' && b
            ? Object.fromEntries(
                Object.entries(now).filter(([ref, d]) =>
                  b.text !== c.text ? (b.tests?.[ref] ?? (baseline.files?.[fileOf(ref)] && baseline.files[fileOf(ref)] === candidate.files[fileOf(ref)] ? d : null)) === d : b.carried?.[ref] === d,
                ),
              )
            : null
        out[key] = stamp(key, c, version, carried)
      }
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
    if (kindOf(key) === 'criterion' && !out[req] && cand[req]) out[req] = stamp(req, cand[req], 1)
  }
  return { items: out, tombstones: [...tombstones].sort(cmp), log, used }
}
