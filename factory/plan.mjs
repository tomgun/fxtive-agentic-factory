// The project view: what the project can do, what is planned and what the person has picked to do
// next. Pure functions. Areas, features, ideas and the Next list are the person's own arrangement of
// things that live elsewhere: a requirement is always referred to by its id and never copied, and
// nothing here approves, protects, verifies or starts anything.
const ensure = (ok, message) => {
  if (!ok) throw Error(message)
}
const limits = { areas: 40, features: 600, ideas: 5000, next: 30, name: 80, text: 300, links: 200 }
/** A plan nobody has touched. `shared` is the arrangement of the product, `personal` one person's order and view. */
export const emptyPlan = (project) => ({ schema: 1, project, rev: 0, seq: 0, shared: { areas: [], features: [], ideas: [], offers: {} }, personal: { next: [], skipped: [], view: {} } })
const isText = (x, max) => typeof x === 'string' && x.trim().length > 0 && x.length <= max && !/[\x00-\x1f\x7f]/.test(x)
const isId = (x, letter = '[afi]') => typeof x === 'string' && new RegExp('^' + letter + '\\d{1,9}$').test(x)
const isReq = (x) => typeof x === 'string' && x.length <= 40 && /^[A-Z][A-Z0-9-]*-\d+$/.test(x)
const isSource = (x) => x === undefined || (x && ['person', 'agent'].includes(x.kind) && (x.chat === undefined || (typeof x.chat === 'string' && x.chat.length <= 80)))
const isRef = (x) => typeof x === 'string' && /^(?:idea:i\d{1,9}|feature:f\d{1,9}|requirement:[A-Z][A-Z0-9-]*-\d+)$/.test(x)
const states = ['open', 'later', 'dropped', 'done']
/** Whether a stored plan is one this version can read. A plan that is not is refused whole, never repaired by guessing. */
export function valid(plan, project) {
  const s = plan?.shared,
    me = plan?.personal
  if (!Array.isArray(s?.areas) || !Array.isArray(s.features) || !Array.isArray(s.ideas)) return false
  // Every thing has an id of its own kind that the counter has already passed, so a new one can never repeat it.
  const ids = [...s.areas, ...s.features, ...s.ideas].map((x) => x?.id)
  const numbered = ids.every((id) => isId(id) && Number(id.slice(1)) <= plan.seq) && new Set(ids).size === ids.length
  const areas = new Set(s.areas.map((a) => a?.id)),
    features = new Set(s.features.map((f) => f?.id))
  return Boolean(
    numbered &&
    plan?.schema === 1 &&
      plan.project === project &&
      Number.isSafeInteger(plan.rev) &&
      Number.isSafeInteger(plan.seq) &&
      Array.isArray(s?.areas) &&
      s.areas.length <= limits.areas &&
      s.areas.every((a) => isId(a?.id, 'a') && isText(a.name, limits.name)) &&
      Array.isArray(s.features) &&
      s.features.length <= limits.features &&
      s.features.every((f) => isId(f?.id, 'f') && isText(f.name, limits.name) && (f.area === null || areas.has(f.area)) && Array.isArray(f.requirements) && f.requirements.length <= limits.links && f.requirements.every(isReq) && new Set(f.requirements).size === f.requirements.length) &&
      Array.isArray(s.ideas) &&
      s.ideas.length <= limits.ideas &&
      s.ideas.every((i) => isId(i?.id, 'i') && isText(i.text, limits.text) && (i.feature === null || features.has(i.feature)) && states.includes(i.state) && isSource(i.source) && (i.became === undefined || (Array.isArray(i.became) && i.became.length <= 50 && i.became.every(isReq)))) &&
      s.offers &&
      typeof s.offers === 'object' &&
      Array.isArray(me?.next) &&
      me.next.length <= limits.next &&
      me.next.every(isRef) &&
      Array.isArray(me.skipped) &&
      me.skipped.length <= 200 &&
      me.skipped.every((k) => typeof k === 'string' && k.length <= 200),
  )
}
const moved = (list, from, to) => {
  const out = [...list],
    [x] = out.splice(from, 1)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x)
  return out
}
/**
 * The plan after one small command. The command is checked against the plan as it is: an unknown
 * thing, a double or a text that does not fit is refused, and the plan is returned unchanged in kind.
 */
export function change(plan, c, now = 0) {
  ensure(c && typeof c.do === 'string', 'Tuntematon muutos.')
  const s = plan.shared,
    me = plan.personal
  let seq = plan.seq
  const fresh = (letter) => letter + ++seq
  const area = (id) => s.areas.find((a) => a.id === id),
    feature = (id) => s.features.find((f) => f.id === id),
    idea = (id) => s.ideas.find((i) => i.id === id)
  const name = (x) => {
    ensure(isText(x, limits.name), 'Anna nimi, enintään ' + limits.name + ' merkkiä.')
    return x.trim()
  }
  const text = (x) => {
    ensure(isText(x, limits.text), 'Kirjoita idea yhdellä rivillä, enintään ' + limits.text + ' merkkiä.')
    return x.trim()
  }
  const place = (id) => {
    ensure(id === null || id === undefined || feature(id), 'Ominaisuutta ei ole: ' + id)
    return id ?? null
  }
  const out = (shared, personal = me) => ({ ...plan, seq, shared: { ...s, ...shared }, personal: { ...me, ...personal } })
  // A thing that is gone leaves the Next list with it, so the list never points at nothing of the person's own making.
  const without = (ref) => me.next.filter((r) => r !== ref)
  switch (c.do) {
    case 'area':
      ensure(s.areas.length < limits.areas, 'Alueita on jo ' + limits.areas + '.')
      ensure(!s.areas.some((a) => a.name.toLowerCase() === name(c.name).toLowerCase()), 'Samanniminen alue on jo.')
      return out({ areas: [...s.areas, { id: fresh('a'), name: name(c.name) }] })
    case 'area-rename':
      ensure(area(c.id), 'Aluetta ei ole: ' + c.id)
      ensure(!s.areas.some((a) => a.id !== c.id && a.name.toLowerCase() === name(c.name).toLowerCase()), 'Samanniminen alue on jo.')
      return out({ areas: s.areas.map((a) => (a.id === c.id ? { ...a, name: name(c.name) } : a)) })
    case 'area-move':
      ensure(area(c.id) && Number.isInteger(c.to), 'Aluetta ei ole: ' + c.id)
      return out({ areas: moved(s.areas, s.areas.indexOf(area(c.id)), c.to) })
    case 'area-remove':
      ensure(area(c.id), 'Aluetta ei ole: ' + c.id)
      // The features stay, without an area.
      return out({ areas: s.areas.filter((a) => a.id !== c.id), features: s.features.map((f) => (f.area === c.id ? { ...f, area: null } : f)) })
    case 'feature':
      ensure(s.features.length < limits.features, 'Ominaisuuksia on jo ' + limits.features + '.')
      ensure(c.area === undefined || c.area === null || area(c.area), 'Aluetta ei ole: ' + c.area)
      return out({ features: [...s.features, { id: fresh('f'), name: name(c.name), area: c.area ?? null, requirements: [], by: c.by === 'agent' ? 'agent' : 'person' }] })
    case 'feature-rename':
      ensure(feature(c.id), 'Ominaisuutta ei ole: ' + c.id)
      return out({ features: s.features.map((f) => (f.id === c.id ? { ...f, name: name(c.name) } : f)) })
    case 'feature-area':
      ensure(feature(c.id) && (c.area === null || area(c.area)), 'Ominaisuutta tai aluetta ei ole.')
      return out({ features: s.features.map((f) => (f.id === c.id ? { ...f, area: c.area } : f)) })
    case 'feature-remove':
      ensure(feature(c.id), 'Ominaisuutta ei ole: ' + c.id)
      // Its ideas go back to the inbox. The requirements it referred to are untouched.
      return out({ features: s.features.filter((f) => f.id !== c.id), ideas: s.ideas.map((i) => (i.feature === c.id ? { ...i, feature: null } : i)) }, { next: without('feature:' + c.id) })
    case 'link':
    case 'unlink': {
      const f = feature(c.feature)
      ensure(f && isReq(c.requirement), 'Anna ominaisuus ja vaatimuksen tunniste.')
      const has = f.requirements.includes(c.requirement)
      ensure(c.do === 'unlink' ? has : !has, c.do === 'unlink' ? 'Vaatimus ei ole tässä ominaisuudessa.' : 'Vaatimus on jo tässä ominaisuudessa.')
      ensure(c.do === 'unlink' || f.requirements.length < limits.links, 'Ominaisuudessa on jo ' + limits.links + ' vaatimusta.')
      const next = c.do === 'unlink' ? f.requirements.filter((r) => r !== c.requirement) : [...f.requirements, c.requirement]
      return out({ features: s.features.map((x) => (x === f ? { ...f, requirements: next } : x)) })
    }
    case 'idea': {
      ensure(s.ideas.length < limits.ideas, 'Ideoita on jo ' + limits.ideas + '.')
      const from = typeof c.source?.chat === 'string' && c.source.chat.length <= 80 ? { chat: c.source.chat } : {}
      const source = { kind: c.source?.kind === 'agent' ? 'agent' : 'person', ...from }
      return out({ ideas: [...s.ideas, { id: fresh('i'), text: text(c.text), feature: place(c.feature), state: 'open', source, at: now }] })
    }
    case 'idea-text':
      ensure(idea(c.id), 'Ideaa ei ole: ' + c.id)
      return out({ ideas: s.ideas.map((i) => (i.id === c.id ? { ...i, text: text(c.text) } : i)) })
    case 'idea-move':
      ensure(idea(c.id), 'Ideaa ei ole: ' + c.id)
      return out({ ideas: s.ideas.map((i) => (i.id === c.id ? { ...i, feature: place(c.feature) } : i)) })
    case 'idea-state':
      ensure(idea(c.id) && ['open', 'later', 'dropped'].includes(c.state), 'Idean tila on open, later tai dropped.')
      return out({ ideas: s.ideas.map((i) => (i.id === c.id ? { ...i, state: c.state } : i)) }, { next: c.state === 'open' ? me.next : without('idea:' + c.id) })
    case 'idea-became':
      // One idea can become several requirements. It keeps where it came from and what it became.
      ensure(idea(c.id) && Array.isArray(c.requirements) && c.requirements.length >= 1 && c.requirements.length <= 20 && c.requirements.every(isReq), 'Anna idea ja siitä syntyneet vaatimukset.')
      ensure(new Set([...(idea(c.id).became || []), ...c.requirements]).size <= 50, 'Ideasta on jo syntynyt 50 vaatimusta.')
      return out({ ideas: s.ideas.map((i) => (i.id === c.id ? { ...i, state: 'done', became: [...new Set([...(i.became || []), ...c.requirements])] } : i)) }, { next: without('idea:' + c.id) })
    case 'next-add':
      ensure(isRef(c.ref), 'Anna kohde: idea, vaatimus tai ominaisuus.')
      ensure(!me.next.includes(c.ref), 'Kohde on jo Seuraavaksi-listalla.')
      ensure(me.next.length < limits.next, 'Seuraavaksi-listalla on jo ' + limits.next + ' kohdetta. Poista jokin ensin.')
      ensure(!c.ref.startsWith('idea:') || idea(c.ref.slice(5))?.state === 'open', 'Vain avoimen idean voi nostaa listalle.')
      ensure(!c.ref.startsWith('feature:') || feature(c.ref.slice(8)), 'Ominaisuutta ei ole.')
      return out({}, { next: c.first ? [c.ref, ...me.next] : [...me.next, c.ref] })
    case 'next-remove':
      ensure(me.next.includes(c.ref), 'Kohde ei ole Seuraavaksi-listalla.')
      return out({}, { next: without(c.ref) })
    case 'next-move':
      ensure(me.next.includes(c.ref) && Number.isInteger(c.to), 'Kohde ei ole Seuraavaksi-listalla.')
      return out({}, { next: moved(me.next, me.next.indexOf(c.ref), c.to) })
    case 'skip':
      ensure(typeof c.key === 'string' && c.key.length <= 200, 'Tuntematon ehdotus.')
      return out({}, { skipped: [...new Set([...me.skipped, c.key])].slice(-200) })
    default:
      ensure(false, 'Tuntematon muutos: ' + c.do)
  }
}
const order = ['attention', 'unverified', 'verified', 'planned']
export const words = { attention: 'Huomiota', unverified: 'Osoittamatta', verified: 'Osoitettu', planned: 'Suunniteltu', retired: 'Poistettu', gone: 'Kohde puuttuu' }
const why = { missing: 'testiä ei ole ajettu', stale: 'näyttö on vanhentunut', unassessed: 'testin kattavuutta uudelle tekstille ei ole arvioitu', unlinked: 'testi puuttuu', skipped: 'testi ohitettiin', failed: 'testi epäonnistuu', invalid: 'testin tulos ei kelpaa' }
// A criterion's state in the person's words.
const wordings = { agent: 'Tekstin muotoili agentti.', mixed: 'Tekstin muotoilivat agentti ja ihminen yhdessä.', human: 'Tekstin muotoili ihminen.' }
const says = { passed: 'osoitettu testillä', missing: 'testiä ei ole ajettu', stale: 'näyttö vanhentunut', unassessed: 'kattavuus arvioimatta', unlinked: 'testi puuttuu', skipped: 'testi ohitettu', failed: 'testi epäonnistuu', invalid: 'tulos ei kelpaa', retired: 'poistettu' }
const meant = { draft: 'luonnos', proposed: 'muutosehdotus', approved: 'hyväksytty muutos', retired: 'poistettu' }
const cut = (t, n) => (Array.from(t).length > n ? Array.from(t).slice(0, n - 1).join('') + '…' : t)
/**
 * What is true of each requirement now, from the decision the engine already made. Three different
 * things are kept apart: whether the behaviour is shown to work, whether something is wrong, and
 * whether there is new work on it. A proven requirement stays proven when a new idea arrives.
 */
function judged(facts) {
  const by = new Map()
  for (const r of facts.requirements) {
    const live = facts.criteria.filter((c) => c.requirement === r.id && c.intent !== 'retired')
    const accepted = live.filter((c) => c.accepted)
    const about = (f) => f.about === r.id || live.some((c) => c.ref === f.about)
    const failed = live.find((c) => ['failed', 'invalid'].includes(c.verification))
    // Something is wrong, as opposed to not yet shown: a reference that leads nowhere, an id used twice, a guide that says otherwise.
    const block = facts.findings.find((f) => about(f) && ['BROKEN-REF', 'ID-REUSED', 'DOC-CONFLICT'].includes(f.code))
    const open = accepted.find((c) => c.verification !== 'passed')
    const pending = live.filter((c) => !c.accepted || c.pending).length
    let status, reason
    if (r.intent === 'retired') [status, reason] = ['retired', 'Vaatimus on poistettu käytöstä.']
    else if (failed) [status, reason] = ['attention', failed.ref + ': ' + why[failed.verification]]
    else if (block) [status, reason] = ['attention', cut(block.message, 160)]
    else if (open) [status, reason] = ['unverified', open.ref + ': ' + (why[open.verification] || open.verification)]
    else if (accepted.length) [status, reason] = ['verified', accepted.length === 1 ? 'Kriteeri on osoitettu testillä.' : 'Kaikki ' + accepted.length + ' kriteeriä on osoitettu testillä.']
    else [status, reason] = ['planned', live.length ? 'Luonnos, ei vielä hyväksytty.' : 'Ei vielä kriteerejä.']
    by.set(r.id, { id: r.id, text: r.text, status, reason, pending, proven: accepted.filter((c) => c.verification === 'passed').length, criteria: live.length, depends: r.depends || [] })
  }
  // What a requirement rests on must itself be shown to work, all the way down, before this one can be relied on.
  const shaky = (id, seen = new Set()) => {
    const r = by.get(id)
    if (!r || seen.has(id)) return !r
    seen.add(id)
    return r.status !== 'verified' || r.depends.some((d) => shaky(d, seen))
  }
  for (const r of by.values()) r.waits = r.depends.filter((id) => shaky(id))
  return by
}
/**
 * The whole view for one project, the same for the browser and the terminal. `open` asks for the
 * detail of one thing and `find` for a search over everything, finished work included.
 */
export function view(plan, facts, { open, find } = {}) {
  const s = plan.shared,
    me = plan.personal
  const reqs = judged(facts)
  const live = [...reqs.values()].filter((r) => r.status !== 'retired')
  const working = new Set(facts.tasks.filter((t) => t.stage > 0 && t.stage < 4).flatMap((t) => (t.criteria || []).map((ref) => ref.split('/')[0])))
  const featuresOf = (id) => s.features.filter((f) => f.requirements.includes(id))
  const ideasOf = (id) => s.ideas.filter((i) => i.feature === id && i.state === 'open')
  const row = (f) => {
    const mine = [...new Set(f.requirements)].map((id) => reqs.get(id)).filter((r) => r && r.status !== 'retired')
    const lead = order.map((st) => mine.find((r) => r.status === st)).find(Boolean)
    const ideas = ideasOf(f.id).length,
      shown = mine.filter((r) => r.status === 'verified').length
    return {
      ref: 'feature:' + f.id,
      id: f.id,
      name: f.name,
      area: f.area,
      status: lead ? lead.status : 'planned',
      // Said as it is: a feature that works and has more planned says both, never that everything is shown.
      reason: lead ? (lead.status === 'verified' ? (shown === mine.length ? (mine.length === 1 ? 'Vaatimus on osoitettu testeillä.' : 'Kaikki ' + mine.length + ' vaatimusta on osoitettu testeillä.') : shown + '/' + mine.length + ' vaatimusta on osoitettu testeillä, ' + (mine.length - shown) + ' on suunniteltu.') : (lead.reason.startsWith(lead.id) ? '' : lead.id + ' · ') + lead.reason) : ideas ? 'Vain ideoita, ei vielä vaatimuksia.' : 'Ei vielä vaatimuksia.',
      whole: Boolean(lead) && lead.status === 'verified' && shown === mine.length && f.requirements.every((id) => reqs.has(id)),
      working: mine.some((r) => working.has(r.id)),
      ideas,
      requirements: mine.length,
      planned: mine.filter((r) => r.status === 'planned').length,
      // A requirement that is no longer in the register is shown, so the link can be removed by the person.
      broken: f.requirements.filter((id) => !reqs.has(id)),
    }
  }
  const reqRow = (r) => ({ ref: 'requirement:' + r.id, id: r.id, text: r.text, status: r.status, reason: r.reason, working: working.has(r.id), pending: r.pending, waits: r.waits, also: featuresOf(r.id).map((f) => f.name) })
  const ideaRow = (i) => ({ ref: 'idea:' + i.id, id: i.id, text: i.text, state: i.state, feature: i.feature, source: i.source, at: i.at, ...(i.became ? { became: i.became } : {}) })
  const rows = s.features.map(row)
  const linked = new Set(s.features.flatMap((f) => f.requirements))
  const unsorted = live.filter((r) => !linked.has(r.id)).map(reqRow)
  const count = (st) => live.filter((r) => r.status === st).length
  // The Next list is the person's own. It is never reordered here: a thing that changed says so and waits to be removed.
  const next = me.next.map((ref) => {
    const [kind, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)]
    if (kind === 'idea') {
      const i = s.ideas.find((x) => x.id === id)
      return i ? { ref, kind, title: i.text, status: 'idea', reason: s.features.find((f) => f.id === i.feature)?.name || 'Saapuneet' } : { ref, kind, title: id, status: 'gone', reason: 'Idea on poistettu.' }
    }
    if (kind === 'feature') {
      const f = rows.find((x) => x.id === id)
      return f ? { ref, kind, title: f.name, status: f.status, reason: f.reason, working: f.working } : { ref, kind, title: id, status: 'gone', reason: 'Ominaisuus on poistettu.' }
    }
    const r = reqs.get(id)
    return r ? { ref, kind, title: r.text, status: r.status, reason: r.waits.length ? 'Odottaa: ' + r.waits.join(', ') : r.reason, working: working.has(id), ...(r.status === 'verified' && !r.pending && !r.waits.length ? { settled: true } : {}) } : { ref, kind, title: id, status: 'gone', reason: 'Vaatimusta ei ole enää rekisterissä.' }
  })
  // One suggestion, with its reason. The start view's own next step comes first, so two views never advise differently.
  // A skipped suggestion makes room for the next one. Its key holds the reason, so a new reason is offered again.
  const fresh = (x) => !me.skipped.includes(x.key)
  const pick = () => {
    const first = facts.step && { text: facts.step.text, action: facts.step.action, key: cut('step:' + facts.step.text, 180) }
    if (first && fresh(first)) return first
    const forReq = (r) => ({ ref: 'requirement:' + r.id, text: r.id + ' · ' + cut(r.text, 90), why: r.reason, key: cut('requirement:' + r.id + ':' + r.status + ':' + r.reason, 180) })
    for (const st of ['attention', 'unverified', 'planned']) {
      const r = live.map(forReq).find((x, i) => live[i].status === st && !me.next.includes(x.ref) && fresh(x))
      if (r) return r
    }
    const i = s.ideas.map((x) => ({ ref: 'idea:' + x.id, text: cut(x.text, 100), why: 'Vanhin avoin idea.', key: 'idea:' + x.id, state: x.state })).find((x) => x.state === 'open' && !me.next.includes(x.ref) && fresh(x))
    return i ? { ref: i.ref, text: i.text, why: i.why, key: i.key } : null
  }
  const offered = pick()
  const out = {
    rev: plan.rev,
    totals: { requirements: live.length, verified: count('verified'), attention: count('attention'), unverified: count('unverified'), planned: count('planned'), features: s.features.length, ideas: s.ideas.filter((i) => i.state === 'open').length, later: s.ideas.filter((i) => i.state === 'later').length },
    suggestion: offered,
    next,
    inbox: s.ideas.filter((i) => i.feature === null && i.state === 'open').map(ideaRow),
    areas: s.areas.map((a) => ({ id: a.id, name: a.name, features: rows.filter((f) => f.area === a.id) })),
    loose: rows.filter((f) => f.area === null),
    unsorted,
  }
  if (typeof find === 'string' && find.trim()) {
    const q = find.trim().toLowerCase(),
      has = (t) => String(t).toLowerCase().includes(q)
    const areaOf = (f) => s.areas.find((a) => a.id === f.area)?.name || ''
    // Each kind gets its share of the room, so many hits of one kind never hide the others, and what is left out is counted.
    const kinds = [
      rows.filter((f) => has(f.name) || has(areaOf(f))).map((f) => ({ ref: f.ref, title: f.name, status: f.status, where: areaOf(f) })),
      [...reqs.values()].filter((r) => has(r.id) || has(r.text) || facts.criteria.some((c) => c.requirement === r.id && has(c.text))).map((r) => ({ ref: 'requirement:' + r.id, title: r.id + ' · ' + r.text, status: r.status, where: featuresOf(r.id).map((f) => f.name).join(', ') })),
      s.ideas.filter((i) => has(i.text)).map((i) => ({ ref: 'idea:' + i.id, title: i.text, status: i.state, where: s.features.find((f) => f.id === i.feature)?.name || 'Saapuneet' })),
    ]
    out.found = kinds.flatMap((k) => k.slice(0, 20))
    out.more = kinds.reduce((n, k) => n + Math.max(0, k.length - 20), 0)
  }
  if (typeof open === 'string') {
    const id = open.slice(open.indexOf(':') + 1)
    // Who worded the text, where the register knows it. It says nothing about approval or proof.
    const authorOf = (id) => facts.requirements.find((x) => x.id === id)?.author
    const detail = (r) => ({
      ...reqRow(r),
      author: Object.hasOwn(wordings, authorOf(r.id) || '') ? authorOf(r.id) : '',
      wording: (Object.hasOwn(wordings, authorOf(r.id) || '') && wordings[authorOf(r.id)]) || '',
      criteria: facts.criteria.filter((c) => c.requirement === r.id).map((c) => ({ ref: c.ref, text: c.text, intent: c.intent, verification: c.verification, says: [meant[c.intent], says[c.verification] || c.verification].filter(Boolean).join(' · '), ...(c.verification !== 'passed' && why[c.verification] ? { because: c.because || why[c.verification] } : {}) })),
      findings: facts.findings.filter((f) => f.about === r.id || f.about?.startsWith(r.id + '/')).map((f) => ({ level: f.level, code: f.code, about: f.about, message: f.message })),
      tasks: facts.tasks.filter((t) => (t.criteria || []).some((ref) => ref.split('/')[0] === r.id)).map((t) => ({ chat: t.chat, title: t.title, stage: t.stage, label: t.label })),
    })
    if (open.startsWith('feature:')) {
      const f = s.features.find((x) => x.id === id)
      ensure(f, 'Ominaisuutta ei ole: ' + id)
      out.detail = { ...row(f), kind: 'feature', requirementRows: [...new Set(f.requirements)].map((x) => reqs.get(x)).filter(Boolean).map(detail), ideaRows: s.ideas.filter((i) => i.feature === f.id).map(ideaRow) }
    } else if (open.startsWith('requirement:')) {
      ensure(reqs.has(id), 'Vaatimusta ei ole: ' + id)
      out.detail = { kind: 'requirement', ...detail(reqs.get(id)), ideaRows: s.ideas.filter((i) => i.became?.includes(id)).map(ideaRow) }
    } else {
      const i = s.ideas.find((x) => x.id === id)
      ensure(open.startsWith('idea:') && i, 'Kohdetta ei ole: ' + open)
      out.detail = { kind: 'idea', ...ideaRow(i), place: s.features.find((f) => f.id === i.feature)?.name || 'Saapuneet' }
    }
  }
  return out
}
/** The view as lines of text, for the terminal. Every thing is named by the short handle that the commands take. */
export function lines(v, name = '') {
  const t = v.totals,
    out = []
  const handle = (ref) => ref.slice(ref.indexOf(':') + 1)
  const mark = (x) => words[x.status] + (x.working ? ' · työn alla' : '')
  const feature = (f) => '  ' + f.id + '  ' + f.name + ' · ' + mark(f) + ' · ' + f.requirements + (f.requirements === 1 ? ' vaatimus' : ' vaatimusta') + (f.ideas ? ' · ' + f.ideas + (f.ideas === 1 ? ' idea' : ' ideaa') : '') + (f.whole ? '' : ' · ' + f.reason) + (f.broken.length ? ' · viite katkennut: ' + f.broken.join(', ') : '')
  if (v.detail) {
    const d = v.detail
    const req = (r) => {
      out.push(r.id + ' · ' + r.text, '  ' + mark(r) + ' · ' + r.reason + (r.also.length > 1 ? ' · myös: ' + r.also.join(', ') : '') + (r.waits.length ? ' · odottaa: ' + r.waits.join(', ') : ''))
      if (r.wording) out.push('  ' + r.wording)
      for (const c of r.criteria) out.push('    ' + c.ref + ' · ' + c.text + ' · ' + c.says + (c.because && c.because !== says[c.verification] ? ' (' + c.because + ')' : ''))
      for (const f of r.findings) out.push('    ! ' + f.code + ' · ' + f.message)
      for (const k of r.tasks) out.push('    Tehtävä: ' + k.title + ' · ' + k.label)
    }
    if (d.kind === 'feature') {
      out.push('Ominaisuus ' + d.id + ' · ' + d.name + ' · ' + mark(d), '  ' + d.reason)
      d.requirementRows.forEach(req)
      if (d.broken.length) out.push('Viite katkennut: ' + d.broken.join(', ') + ' (poista: /plan unlink TUNNISTE ' + d.id + ')')
      if (d.ideaRows.length) out.push('Ideat:')
      for (const i of d.ideaRows) out.push('  ' + i.id + '  ' + i.text + (i.state === 'open' ? '' : ' · ' + i.state))
    } else if (d.kind === 'requirement') req(d)
    else out.push('Idea ' + d.id + ' · ' + d.text, '  ' + d.place + ' · ' + d.state + (d.source?.kind === 'agent' ? ' · agentin yhteenvedosta' : '') + (d.became ? ' · syntyi: ' + d.became.join(', ') : ''))
    return out
  }
  if (v.found) {
    out.push(v.found.length ? 'Löytyi ' + (v.found.length + v.more) + (v.more ? ', näytetään ' + v.found.length + '. Tarkenna hakua.' : ':') : 'Ei osumia.')
    for (const f of v.found) out.push('  ' + handle(f.ref) + '  ' + cut(f.title, 100) + ' · ' + (words[f.status] || f.status) + (f.where ? ' · ' + f.where : ''))
    return out
  }
  out.push((name ? name + ' · ' : '') + (t.requirements ? t.requirements + (t.requirements === 1 ? ' vaatimus: ' : ' vaatimusta: ') + [t.verified && t.verified + ' osoitettu', t.attention && t.attention + ' vaatii huomiota', t.unverified && t.unverified + ' osoittamatta', t.planned && t.planned + ' suunniteltu'].filter(Boolean).join(' · ') : 'ei vielä vaatimuksia') + (t.ideas ? ' · ' + t.ideas + (t.ideas === 1 ? ' avoin idea' : ' avointa ideaa') : ''))
  if (v.suggestion) out.push('', 'Ehdotus seuraavaksi: ' + v.suggestion.text + (v.suggestion.why ? ' · ' + v.suggestion.why : ''), v.suggestion.ref ? '  Nosta listalle: /next add ' + handle(v.suggestion.ref) + ' · ohita: /next skip' : '  Ohita: /next skip')
  out.push('', v.next.length ? 'Seuraavaksi:' : 'Seuraavaksi: lista on tyhjä. Nosta kohde: /next add TUNNISTE')
  v.next.forEach((n, i) => out.push('  ' + (i + 1) + '. ' + handle(n.ref) + '  ' + cut(n.title, 80) + ' · ' + (n.status === 'idea' ? 'idea · ' + n.reason : words[n.status] + (n.working ? ' · työn alla' : '') + (n.status === 'verified' && !n.reason.startsWith('Odottaa') ? '' : ' · ' + n.reason)) + (n.settled ? ' · valmis, voit poistaa listalta' : '')))
  if (v.inbox.length) out.push('', 'Saapuneet ideat:')
  for (const i of v.inbox) out.push('  ' + i.id + '  ' + i.text)
  for (const a of v.areas) {
    out.push('', a.name + ' (' + a.id + ')')
    if (!a.features.length) out.push('  (ei ominaisuuksia)')
    a.features.forEach((f) => out.push(feature(f)))
  }
  if (v.loose.length) out.push('', v.areas.length ? 'Ominaisuudet ilman aluetta' : 'Ominaisuudet')
  v.loose.forEach((f) => out.push(feature(f)))
  if (v.unsorted.length) out.push('', v.areas.length || v.loose.length ? 'Vaatimukset ilman ominaisuutta' : 'Vaatimukset')
  for (const r of v.unsorted) out.push('  ' + r.id + '  ' + cut(r.text, 80) + ' · ' + mark(r) + (r.status === 'verified' ? '' : ' · ' + r.reason) + (r.waits.length ? ' · odottaa: ' + r.waits.join(', ') : ''))
  if (t.later) out.push('', 'Myöhemmäksi siirrettyjä ideoita: ' + t.later + ' (/plan find ja /plan state TUNNISTE open)')
  return out
}
