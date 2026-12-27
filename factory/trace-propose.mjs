// Structured proposals for the requirement register (fxtive-proposal 1) and the edits they turn
// into. Pure. A proposal is a claim by whoever produced it: a model, a person or another tool.
// Nothing here approves anything. See contract/README.md for the format.
import { cmp, text, check, nextId, digest } from './trace-model.mjs'
export const proposalFormat = { name: 'fxtive-proposal', version: 1 }
/**
 * One entry of a proposal as read. Which fields are present depends on `op`.
 * @typedef {{ key: string, by: 'user' | 'agent', op: string, why?: string, text?: string, criteria?: string[], kind?: string, source?: string, depends?: string[], supersedes?: string[], to?: string, ref?: string, check?: string, component?: string }} ProposalItem
 * A proposal after reading: usable entries, and what was left out and why.
 * @typedef {{ origin: string, request: string, understood: string, items: ProposalItem[], constraints: string[], conflicts: { text: string, refs: string[] }[], questions: { text: string, options: string[] }[], notes: string[], problems: { target: string, message: string }[] }} Proposal
 * What a person is shown for one entry: where it would land, what is there now and what it touches.
 * @typedef {{ key: string, by: string, op: string, why?: string, target?: string, text?: string, before?: string, protected?: boolean, kind?: string, source?: string, depends?: string[], supersedes?: string[], check?: string, component?: string, criteria?: { ref: string, text: string }[], affects?: { criteria: string[], tests: string[], components: string[] }, renew?: string[], problems: string[] }} ReviewRow
 */
const idRe = /^[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d+$/
const refRe = /^[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d+(?:\/C-\d+)?$/
const own = (r) => Array.isArray(r.criteria) && r.criteria.length > 0
// One edit of the register file as data. The same function serves a typed command and an accepted
// proposal, so both write exactly the same thing. Returns the reference it made or touched.
export function amend(raw, a, taken = []) {
  const find = (id) => {
    const r = raw.requirements.find((x) => x.id === id)
    if (!r) throw Error('Tuntematon vaatimus: ' + id)
    return r
  }
  const at = (ref) => {
    const [rid, cid = 'C-1'] = String(ref).split('/'),
      r = find(rid)
    const target = own(r) ? r.criteria.find((c) => c.id === cid) : cid === 'C-1' ? r : undefined
    if (!target) throw Error('Tuntematon kriteeri: ' + ref)
    return { r, target, ref: rid + '/' + cid }
  }
  const toggle = (list = [], v) => (a.remove ? list.filter((x) => x !== v) : [...new Set([...list, v])])
  if (a.op === 'add') {
    // Identifiers of removed, retired and not yet adopted requirements stay taken.
    const id = nextId([...raw.requirements.map((r) => r.id), ...taken])
    raw.requirements.push({
      id,
      text: a.text,
      ...(a.source ? { source: a.source } : {}),
      ...(a.why ? { why: a.why } : {}),
      ...(a.kind ? { kind: a.kind } : {}),
      ...(a.depends?.length ? { depends: a.depends } : {}),
      ...(a.supersedes?.length ? { supersedes: a.supersedes } : {}),
      ...(a.criteria?.length ? { criteria: a.criteria.map((t, i) => ({ id: 'C-' + (i + 1), text: t })) } : {}),
    })
    return id
  }
  if (a.op === 'criterion') {
    const r = find(a.to)
    if (!own(r)) {
      // The sentence that served as the only criterion becomes C-1 without a change of meaning.
      const { checks, components, protected: locked, debt } = r
      r.criteria = [{ id: 'C-1', text: r.text, ...(checks && { checks }), ...(components && { components }), ...(locked && { protected: true }), ...(debt && { debt }) }]
      for (const k of ['checks', 'components', 'protected', 'debt']) delete r[k]
    }
    const used = [...r.criteria.map((c) => c.id), ...taken.filter((x) => x.startsWith(a.to + '/')).map((x) => x.split('/')[1])]
    const n = Math.max(0, ...used.map((id) => Number(String(id).slice(2)) || 0)) + 1
    r.criteria.push({ id: 'C-' + n, text: a.text })
    return a.to + '/C-' + n
  }
  if (a.op === 'change') {
    const [rid, cid] = String(a.ref).split('/'),
      r = find(rid)
    if (own(r) && cid) at(a.ref).target.text = a.text
    else {
      if (cid && cid !== 'C-1') throw Error('Tuntematon kriteeri: ' + a.ref)
      r.text = a.text
    }
    return a.ref
  }
  if (a.op === 'retire') {
    find(String(a.ref).split('/')[0]).retired = a.why
    return String(a.ref).split('/')[0]
  }
  if (a.op === 'lock') {
    raw.locked = toggle(raw.locked, a.file)
    return a.file
  }
  const { target, ref } = at(a.ref)
  if (a.op === 'link') {
    if (a.check !== undefined) target.checks = toggle(target.checks, a.check)
    if (a.component !== undefined) target.components = toggle(target.components, a.component)
  } else if (a.op === 'protect') {
    if (a.remove) delete target.protected
    else target.protected = true
  } else if (a.op === 'debt') {
    if (a.remove) delete target.debt
    else target.debt = a.why
  } else throw Error('Tuntematon muutos: ' + a.op)
  return ref
}
// The block a model ends its reply with. Text around it is explanation and is never parsed.
export function findProposal(reply) {
  const blocks = [...String(reply).matchAll(/^~~~fxtive-proposal[ \t]*\n([\s\S]*?)\n~~~[ \t]*$/gm)]
  if (blocks.length !== 1) throw Error(blocks.length ? 'Vastauksessa on useita ehdotuslohkoja.' : 'Vastauksessa ei ole ehdotuslohkoa.')
  return JSON.parse(blocks[0][1])
}
const fields = {
  root: ['format', 'version', 'origin', 'request', 'understood', 'items', 'constraints', 'conflicts', 'questions', 'notes'],
  add: ['key', 'by', 'op', 'text', 'criteria', 'why', 'kind', 'depends', 'supersedes', 'source'],
  criterion: ['key', 'by', 'op', 'to', 'text', 'why'],
  change: ['key', 'by', 'op', 'ref', 'text', 'why'],
  retire: ['key', 'by', 'op', 'ref', 'why'],
  link: ['key', 'by', 'op', 'ref', 'check', 'component', 'why'],
  protect: ['key', 'by', 'op', 'ref', 'why'],
}
// Lenient reader. An entry that cannot be used is left out and named, so one bad entry does not
// hide the rest. `by` says who asked for an entry: only "user" means the person asked for it.
/** @returns {Proposal} */
export function readProposal(raw) {
  if (!raw || typeof raw !== 'object' || raw.format !== proposalFormat.name || raw.version !== proposalFormat.version || !Array.isArray(raw.items))
    throw Error('Tuntematon ehdotus. Tuettu muoto on ' + proposalFormat.name + ' ' + proposalFormat.version + '.')
  const problems = []
  const note = (target, message) => problems.push({ target, message })
  const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : '')
  const list = (v, max, ok) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && ok(x.trim())).map(text))].slice(0, max) : [])
  for (const k of Object.keys(raw)) if (!fields.root.includes(k)) note('ehdotus', 'Tuntematon kenttä jätettiin huomiotta: ' + k)
  const items = [],
    keys = new Set()
  for (const [i, x] of raw.items.slice(0, 40).entries()) {
    const key = str(x?.key, 20) || 'k' + (i + 1)
    const bad = (why) => note(key, why)
    if (!x || typeof x !== 'object' || !Object.hasOwn(fields, x.op) || x.op === 'root') {
      bad('Tuntematon muutoksen laji: ' + (x?.op ?? '?'))
      continue
    }
    if (keys.has(key) || !/^[\w.-]+$/.test(key)) {
      bad('Avain on jo käytössä tai virheellinen.')
      continue
    }
    for (const k of Object.keys(x)) if (!fields[x.op].includes(k)) bad('Tuntematon kenttä jätettiin huomiotta: ' + k)
    /** @type {ProposalItem} */
    const item = { key, by: x.by === 'user' ? 'user' : 'agent', op: x.op, ...(str(x.why, 1000) ? { why: str(x.why, 1000) } : {}) }
    if (['add', 'criterion', 'change'].includes(x.op)) {
      item.text = str(x.text, 2000)
      if (!item.text) {
        bad('Teksti puuttuu tai on liian pitkä.')
        continue
      }
    }
    if (x.op === 'add') {
      const criteria = Array.isArray(x.criteria) ? x.criteria.slice(0, 20).map((c) => str(c, 2000)) : []
      if (criteria.some((c) => !c)) {
        bad('Kriteerin teksti puuttuu tai on liian pitkä.')
        continue
      }
      Object.assign(item, {
        ...(criteria.length ? { criteria } : {}),
        ...(str(x.kind, 40) ? { kind: str(x.kind, 40) } : {}),
        ...(str(x.source, 300) ? { source: str(x.source, 300) } : {}),
        depends: list(x.depends, 8, (s) => idRe.test(s)),
        supersedes: list(x.supersedes, 8, (s) => idRe.test(s)),
      })
    } else if (x.op === 'criterion') {
      if (!idRe.test(str(x.to, 80))) {
        bad('Kohdevaatimus puuttuu.')
        continue
      }
      item.to = str(x.to, 80)
    } else {
      if (!(x.op === 'retire' ? idRe : refRe).test(str(x.ref, 80))) {
        bad('Viite puuttuu tai on virheellinen.')
        continue
      }
      item.ref = str(x.ref, 80)
      if (x.op === 'retire' && !item.why) {
        bad('Poistoehdotukselta puuttuu peruste.')
        continue
      }
      if (x.op === 'link') {
        const c = str(x.check, 400),
          m = str(x.component, 300)
        if (Boolean(c) === Boolean(m) || (c && !check(c))) {
          bad('Linkillä on oltava yksi kelvollinen tarkistus (TIEDOSTO#TESTI tai manual:KUVAUS) tai yksi komponentti.')
          continue
        }
        Object.assign(item, c ? { check: c } : { component: m })
      }
    }
    keys.add(key)
    items.push(item)
  }
  return {
    origin: str(raw.origin, 40) || 'tuntematon',
    request: str(raw.request, 4000),
    understood: str(raw.understood, 2000),
    items,
    constraints: list(raw.constraints, 40, (s) => refRe.test(s)),
    conflicts: (Array.isArray(raw.conflicts) ? raw.conflicts : [])
      .slice(0, 20)
      .filter((c) => c && str(c.text, 1000))
      .map((c) => ({ text: str(c.text, 1000), refs: list(c.refs, 12, (s) => s.length <= 80) })),
    questions: (Array.isArray(raw.questions) ? raw.questions : [])
      .slice(0, 10)
      .filter((q) => q && str(q.text, 1000))
      .map((q) => ({ text: str(q.text, 1000), options: list(q.options, 6, (s) => s.length <= 300) })),
    notes: list(raw.notes, 20, (s) => s.length <= 1000),
    problems,
  }
}
const plain = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '')
// What accepting a proposal would do, checked against the register and the decision in force.
// Deterministic: identifiers, references, duplicates and overlaps. Whether two sentences contradict
// each other in meaning is not judged here. Such a conflict is shown only when its producer names it.
/** @param {Proposal} proposal */
export function reviewProposal(proposal, { raw, decision, taken = [], tests = {}, files = {} }) {
  const rows = new Map(decision.criteria.map((c) => [c.ref, c]))
  const reqs = new Map(decision.requirements.map((r) => [r.id, r]))
  const force = (c) => c.accepted || c.proposed
  const live = (id) => reqs.has(id) && reqs.get(id).intent !== 'retired'
  const scratch = structuredClone(raw)
  const items = [],
    conflicts = [],
    seen = new Map()
  const known = [...rows.values()].filter((c) => c.intent !== 'retired').map((c) => [plain(force(c).text), c.ref])
  const clash = (kind, message, refs) => conflicts.push({ kind, text: message, refs, declared: false })
  const used = [...taken]
  for (const x of proposal.items) {
    const problems = []
    /** @type {ReviewRow} */
    const row = { key: x.key, by: x.by, op: x.op, problems, ...(x.why ? { why: x.why } : {}) }
    try {
      if (x.op === 'add') {
        for (const id of [...x.depends, ...x.supersedes]) if (!live(id) && !proposal.items.some((y) => y.op === 'add' && y.key === id)) problems.push('Viitattua vaatimusta ei ole voimassa: ' + id)
        row.target = amend(scratch, x, used)
        used.push(row.target)
        Object.assign(row, { text: x.text, criteria: (x.criteria || []).map((t, i) => ({ ref: row.target + '/C-' + (i + 1), text: t })), kind: x.kind, source: x.source, depends: x.depends, supersedes: x.supersedes })
        for (const t of [x.text, ...(x.criteria || [])]) {
          const same = known.find(([k]) => k === plain(t))
          if (same) clash('duplicate', 'Sama teksti on jo voimassa: ' + same[1] + ' · ' + t, [x.key, same[1]])
        }
      } else if (x.op === 'criterion') {
        if (!live(x.to)) throw Error('Vaatimus ei ole voimassa: ' + x.to)
        row.target = amend(scratch, x, used)
        used.push(row.target)
        row.text = x.text
        const same = known.find(([k]) => k === plain(x.text))
        if (same) clash('duplicate', 'Sama teksti on jo voimassa: ' + same[1] + ' · ' + x.text, [x.key, same[1]])
      } else {
        const ref = x.op === 'retire' ? x.ref : x.ref.includes('/') ? x.ref : x.ref + '/C-1'
        const mine = x.op === 'retire' ? [...rows.values()].filter((c) => c.requirement === x.ref) : [rows.get(ref)].filter(Boolean)
        if (!mine.length || mine.every((c) => c.intent === 'retired')) throw Error((x.op === 'retire' ? 'Vaatimus' : 'Kriteeri') + ' ei ole voimassa: ' + x.ref)
        row.target = x.op === 'retire' ? x.ref : ref
        row.protected = mine.some((c) => force(c).protected)
        // What the person is shown as the present content is the version in force.
        row.before = x.op === 'retire' ? (reqs.get(x.ref).accepted || reqs.get(x.ref).proposed).text : force(mine[0]).text
        // Everything an approval of this entry would put in question: tests and components linked to the versions in force.
        row.affects = {
          criteria: mine.map((c) => c.ref),
          tests: [...new Set(mine.flatMap((c) => force(c).checks.map((k) => k.ref)))].sort(cmp),
          components: [...new Set(mine.flatMap((c) => force(c).components))].sort(cmp),
        }
        if (x.op === 'change') {
          row.text = x.text
          if (plain(x.text) === plain(row.before)) problems.push('Teksti on jo voimassa.')
          // The tests were written for the present text, so their result will not show the new one.
          row.renew = row.affects.tests.filter((t) => !t.startsWith('manual:'))
        }
        if (x.op === 'retire') {
          const users = [...reqs.values()].filter((r) => r.intent !== 'retired' && ((r.accepted || r.proposed).depends || []).includes(x.ref)).map((r) => r.id)
          if (users.length) clash('dependency', 'Poistettavasta vaatimuksesta ' + x.ref + ' riippuu: ' + users.join(', '), [x.key, ...users])
        }
        if (x.op === 'link') {
          if (x.check && !x.check.startsWith('manual:')) {
            const c = check(x.check)
            if (!(tests[c.file]?.cases || []).some((t) => t.name === c.name)) problems.push('Testiä ei löydy: ' + x.check)
          }
          if (x.component && !Object.hasOwn(files, x.component)) problems.push('Komponenttia ei löydy: ' + x.component)
          Object.assign(row, x.check ? { check: x.check } : { component: x.component })
        }
        amend(scratch, x, used)
        if (['change', 'retire'].includes(x.op)) {
          if (seen.has(row.target)) clash('overlap', 'Kaksi kohtaa muuttaa samaa kohdetta: ' + row.target, [seen.get(row.target), x.key])
          seen.set(row.target, x.key)
        }
      }
    } catch (e) {
      problems.push(e.message)
    }
    items.push(row)
  }
  // A constraint is an existing criterion the change must leave true. One that the proposal itself rewrites is a conflict.
  const constraints = proposal.constraints.map((ref) => {
    const c = rows.get(ref.includes('/') ? ref : ref + '/C-1')
    const hit = items.find((i) => ['change', 'retire'].includes(i.op) && (i.target === c?.ref || i.target === c?.requirement))
    if (c && hit) clash('constraint', 'Ehdotus muuttaa rajoitetta, jota sen pitää noudattaa: ' + c.ref, [hit.key, c.ref])
    return c && c.intent !== 'retired' ? { ref: c.ref, text: force(c).text, protected: force(c).protected, found: true } : { ref, found: false }
  })
  const usable = items.filter((i) => !i.problems.length)
  return {
    origin: proposal.origin,
    request: proposal.request,
    understood: proposal.understood,
    items,
    // What one decision accepts unless the person chooses otherwise: what the person asked for.
    defaults: usable.filter((i) => i.by === 'user').map((i) => i.key),
    constraints,
    conflicts: [...proposal.conflicts.map((c) => ({ kind: 'declared', ...c, declared: true })), ...conflicts],
    questions: proposal.questions,
    notes: proposal.notes,
    problems: proposal.problems,
  }
}
// The chosen entries as edits of the register, in the order of the proposal. `edits` replaces the
// text of an entry by the person's own wording. Returns the new register and what was made.
export function applyProposal(raw, proposal, keys, edits = {}, taken = []) {
  const next = structuredClone(raw),
    made = [],
    used = [...taken]
  for (const x of proposal.items.filter((i) => keys.includes(i.key))) {
    const item = Object.hasOwn(edits, x.key) ? { ...x, text: edits[x.key] } : x
    const ref = amend(next, item, used)
    used.push(ref)
    made.push({ key: x.key, op: x.op, ref })
  }
  return { raw: next, made }
}
// Binds a confirmation to exactly what was shown: the chosen entries with their final wording and
// the state they would be applied to.
export const proposalToken = (proposal, keys, edits, state) => digest([proposal.items.filter((i) => keys.includes(i.key)).map((i) => (Object.hasOwn(edits, i.key) ? { ...i, text: edits[i.key] } : i)), state])
// One text form for every interface. What the person asked for comes first and apart from the rest.
export function proposalLines(r, chosen = r.defaults) {
  const rows = []
  if (r.request) rows.push('Pyyntö: ' + r.request)
  if (r.understood) rows.push('Ymmärretty: ' + r.understood)
  const names = { add: 'uusi vaatimus', criterion: 'uusi kriteeri', change: 'muutos', retire: 'poisto', link: 'linkki', protect: 'suojaus' }
  const show = (i) => {
    const mark = i.problems.length ? '✖' : chosen.includes(i.key) ? '✔' : '·'
    rows.push('  ' + mark + ' [' + i.key + '] ' + names[i.op] + ' ' + (i.target || '?') + (i.protected ? ' [suojattu]' : '') + (i.kind ? ' (' + i.kind + ')' : '') + (i.op === 'change' ? '' : ' · ' + (i.text || i.check || i.component || i.why || '')))
    if (i.op === 'change') rows.push('        − ' + i.before, '        + ' + i.text)
    if (i.op === 'retire') rows.push('        poistuu: ' + i.before)
    for (const c of i.criteria || []) rows.push('        ' + c.ref + ' · ' + c.text)
    if (i.supersedes?.length) rows.push('        korvaa: ' + i.supersedes.join(', '))
    if (i.depends?.length) rows.push('        riippuu: ' + i.depends.join(', '))
    if (i.why && i.op !== 'retire') rows.push('        perustelu: ' + i.why)
    if (i.affects?.criteria.length && i.op !== 'link' && i.op !== 'protect')
      rows.push('        vaikuttaa: ' + i.affects.criteria.join(', ') + (i.affects.tests.length ? ' · testit: ' + i.affects.tests.join(', ') : ' · ei testejä') + (i.affects.components.length ? ' · komponentit: ' + i.affects.components.join(', ') : ''))
    if (i.renew?.length) rows.push('        näyttö uusittava: nykyiset testit on kirjoitettu nykyiselle tekstille')
    for (const p of i.problems) rows.push('        ei voi hyväksyä: ' + p)
  }
  const mine = r.items.filter((i) => i.by === 'user'),
    extra = r.items.filter((i) => i.by !== 'user')
  if (mine.length) rows.push('Pyysit:')
  mine.forEach(show)
  if (extra.length) rows.push('Lisäehdotukset, joita et pyytänyt (' + r.origin + '). Mukaan vain valitsemalla:')
  extra.forEach(show)
  if (r.constraints.length) rows.push('Noudatettavat nykyiset rajoitteet:')
  for (const c of r.constraints) rows.push(c.found ? '  ' + c.ref + (c.protected ? ' [suojattu]' : '') + ' · ' + c.text : '  ' + c.ref + ' · ei löydy rekisteristä')
  if (r.conflicts.length) rows.push('Mahdolliset ristiriidat:')
  for (const c of r.conflicts) rows.push('  ! ' + c.text + (c.declared ? ' (ehdottajan havainto)' : ''))
  if (r.questions.length) rows.push('Päätettävä ennen toteutusta:')
  for (const q of r.questions) rows.push('  ? ' + q.text + (q.options.length ? ' · ' + q.options.join(' | ') : ''))
  for (const n of r.notes) rows.push('Huomio: ' + n)
  for (const p of r.problems) rows.push('Ohitettu ' + p.target + ': ' + p.message)
  return rows
}
