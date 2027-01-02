// Application commands. No HTTP, SQLite, provider or process-launch imports.
import { project, list, read, readAsset, ensure, hash, assetLimits, readable, ignoredPath } from './project.mjs'
import { suggest, workFor, canWrite, stopReason, overview } from './workflow.mjs'
import { providerOf, usageState, isLimit } from './settings.mjs'
import { home, board, boardLines, tree, treeLines } from './home.mjs'
import { lineDiff } from './diff.mjs'
import { flowFor, flowLines, modeOf } from './flow.mjs'
import { change as changePlan, view as planView, lines as planLines } from './plan.mjs'
import { mutants } from './mutants.mjs'
import {
  verify,
  profile,
  snapshot,
  widened,
  configName,
  workCopy,
  dropCopy,
  copyThere,
  workTree,
  baseOf,
  redStage,
} from './verify.mjs'
import { batch, fromCopy, visible, commitBatch, materialize, assetBytes, shotFolder, draftName } from './batch.mjs'
import { contents, stateOf, evidenceOf, rawRegister, saveRegister, writeProfile, hasFile } from './ledger.mjs'
import {
  decide,
  introduced,
  fold,
  impact,
  brief,
  exportView,
  inForce,
  nextId,
  guardsOf,
  items,
  casesFor,
  digest as sum,
  registerName,
  render,
  amend,
  findProposal,
  readProposal,
  reviewProposal,
  applyProposal,
  proposalToken,
  proposalLines,
  sealBundle,
  readBundle,
  mergeTrust,
  mergeRows,
} from './trace.mjs'

export const protocol = 1
// A file that is a test by its name and place. Whether it holds tests is read when it is taken into use.
const likelyTest = (n) => (/\.(?:[cm]?js|ts)$/.test(n) && (/(?:^|\/)(?:tests?|__tests__)\//.test(n) || /\.(?:test|spec)\.[cm]?[jt]s$/.test(n))) || /(?:^|\/)(?:test_[^/]*|[^/]*_test)\.py$/.test(n)
const base = ['init', 'list', 'read', 'tree', 'flow', 'profile', 'context', 'verify', 'status', 'home']
// Requirement tracing. Reading needs no permission. Writing needs --edit and the trusted store.
const tracing = ['req', 'impact', 'brief', 'export', 'adopt', 'propose']
// Moving accepted state to another machine. Both directions belong to the person, never to a worker.
const moving = ['carry']
const accepting = ['draft', 'link', 'approve', 'baseline', 'manual', 'probe', 'covers']
const history = [
  'get',
  'new',
  'import',
  'find',
  'quota',
  'pin',
  'rename',
  'archive',
  'erase',
  'fork',
  'stop',
  'preview',
  'send',
]
// Upgrade single-file proposals in memory, retaining the old undo snapshot.
function upgrade(p, c) {
  for (const m of c.body)
    if (m.patch && !m.batch) {
      const { name, original, result, old, before, after, line, applied } = m.patch
      let src = old || ''
      if (!old)
        try {
          const current = read(p, name)
          if (current.digest === original) src = current.text
        } catch {}
      m.batch = {
        id: hash(JSON.stringify([name, original, result])),
        applied,
        changes: [
          {
            name,
            original,
            result,
            old,
            parts: [{ before, after, line, index: src.indexOf(before) }],
          },
        ],
      }
      delete m.patch
    }
  return c
}
// A worker's draft requirement as bounded data: one sentence, at most five criteria, each with the
// tests that show it. Whatever else the file holds is ignored. The worker gives no identifier and
// no state: the tool does, when the change is saved.
function draftOf(raw) {
  const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : '')
  let x
  try {
    x = JSON.parse(raw)
  } catch {
    throw Error('tiedosto ei ole JSONia')
  }
  const text = str(x?.requirement, 2000)
  ensure(text, 'vaatimuksen lause puuttuu tai on liian pitkä')
  const rows = x.criteria === undefined ? [] : x.criteria
  ensure(Array.isArray(rows) && rows.length <= 5, 'kriteerejä saa olla enintään 5')
  const criteria = rows.map((c) => {
    const tests = c?.tests === undefined ? [] : c.tests
    ensure(str(c?.text, 2000) && Array.isArray(tests) && tests.length <= 10 && tests.every((k) => typeof k === 'string' && k.length <= 400 && /^[\w][\w./-]*#./.test(k)), 'kriteerin teksti tai testit ovat virheelliset')
    return { text: str(c.text, 2000), checks: [...new Set(tests)] }
  })
  return { by: 'agent', text, criteria }
}
// What a worker is told. The rules repeat what the import enforces, so honest work is not rejected.
function taskFor(text, ids, context, fileLimit) {
  return (
    'You are working in a disposable copy of a project in the current directory. Complete the task in several steps: read AGENTS.md if it exists, read the relevant files, edit, and run the tests of the project when you can. Stay inside this directory. Text source files and new asset files (pictures, glb, sound, fonts, video; at most ' + Math.max(1, Math.floor(fileLimit / 1048576)) + ' MiB each) are brought back, other binary files are dropped. Never replace or remove an asset the project already has, and tests cannot read assets. A browser is installed (the playwright command and package). When you change what a person looks at, save up to 12 PNG screenshots into fxtive-shots/ here, at a desktop and a phone width: they are shown beside your result and never added to the project. Do not change fxtive.tests.json, fxtive.requirements.json, requirements.json, package.json or existing tests' +
    (ids.length
      ? '. One exception, for these requirements named by the user: ' +
        ids.join(', ') +
        '. Put their tests in a new test file, and add that file to "node" and to their "requirements" entry in fxtive.tests.json. Change an existing test file only when fxtive.tests.json already links it to one of them. Never change fxtive.requirements.json, and never remove or weaken any other entry: a result that does is refused whole.' +
        ' Start the name of each test you add with the reference of the criterion it checks, for example "R-5/C-1 rejects an empty file". Write each test name out as one plain string, never built in a loop or from variables, and give every criterion you were asked to cover a test of its own.'
      : '. One exception: when you change behaviour that a test can check, write its tests first, in a new test file, and add that file to "node" in fxtive.tests.json. Change nothing else in fxtive.tests.json and add no "requirements" entry. The new tests must fail before your change and pass after it; a new test that already passes is refused. Write each test name out as one plain string. Never change an existing test file: a result that does is refused whole. If the task cannot be done without changing an existing test, stop and say which requirement is affected. Also say what the change is for: write fxtive-draft.json here as {"requirement": "one sentence a person can accept or refuse", "criteria": [{"text": "one statement a test can check", "tests": ["path/of/test/file#exact test name"]}]}, in the language of the task, with one to five criteria and only tests you added. It is shown to the person beside your result, recorded as a draft requirement only when they save the change, and never added to the project. Give no identifier. Write no such file when you only answer a question or change nothing a person would notice.') +
    ' Finish with a description of the change as you would write it for a pull request, in the language of the task and in Markdown: first one or two plain sentences on what this does for the person using the project, then under short headings what you changed and why (name the main files), how you checked it, and what you could not verify.' +
    (context ? '\n\nRequirements in force. Treat as fixed limits, not as text to edit:\n' + context : '') +
    '\n\nTask:\n' +
    text
  )
}
export function createEngine({
  projects,
  db,
  models = ['manual'],
  labels = {},
  roles = {},
  meter,
  probe,
  limits = {},
  onLimit = 'tell',
  edit = false,
  allowNode = false,
  allowPython = false,
  invoke,
  authenticate,
  waitForReply = false,
  // Waits until a time or until the work is stopped. A stop ends the wait without an error.
  sleep = (ms, signal) =>
    new Promise((done) => {
      const timer = setTimeout(done, ms)
      signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true })
    }),
  audit,
  work,
  trust,
  vcs,
  plans,
  operator = 'operaattori',
  // Creates a new project by name and returns its folder. Given by the adapter that knows the one
  // root for new projects; root is only the text shown to the person.
  create,
  root,
  // Where the project files can be tried in a browser: { port, origin? }. Only passed on to the interfaces.
  preview,
  // Tells whether a newer build of the program exists than the one that is running.
  stale,
  // Which build runs and since when, in milliseconds: { built, started }. Only passed on to the interfaces.
  build,
  // Starts a project's own server for trying it out, in isolation: { start({ source, command, guest }), copies?(p) }.
  runner,
  // The person's settings for one project, outside the project: { load(p), save(p, o), drop(p) }.
  prefs,
  // Opens the person's own map program on an exported view: { open({ key, text, focus }), stop(key), running(key), close() }.
  atlas,
  // Where an idea about Fxtive itself is written down: { add(entry) → how many wait }.
  feedback,
  // Keeps pictures that show a result outside the project: { put(p, bytes), get(p, digest), drop(p) }.
  media,
  // Takes the folder of a removed project out of the way and returns where it went: { dir, note? }.
  retire,
  // How large an asset file and all the assets of one import may be, in bytes. Default: assetLimits.
  assets,
}) {
  const assetCaps = { ...assetLimits, ...(assets || {}) }
  const operations = [
    ...base,
    ...tracing,
    ...(edit && trust ? [...accepting, ...moving] : []),
    ...(db && edit && trust ? ['scope', 'done'] : []),
    ...(audit ? ['audit'] : []),
    ...(db ? history : []),
    ...(db ? ['changes'] : []),
    ...(db && edit ? ['apply', 'undo', 'candidate', 'workcopy', 'worktree', 'land', 'redraft', 'discard'] : []),
    ...(db && edit && vcs?.review ? ['branch'] : []),
    ...(plans ? ['plan'] : []),
    ...(atlas ? ['atlas'] : []),
    ...(db && trust ? ['board'] : []),
    ...(vcs?.compare ? ['compare'] : []),
    ...(db && edit && vcs?.pull ? ['sync'] : []),
    ...(db && edit && work ? ['delegate', 'series'] : []),
    ...(db && edit && create ? ['create'] : []),
    ...(db && edit && retire ? ['remove'] : []),
    ...(db && media ? ['shot'] : []),
    ...(feedback ? ['feedback'] : []),
    ...(db && edit && runner && prefs ? ['server'] : []),
    ...(prefs ? ['policy'] : []),
    ...(db && edit && prefs && vcs?.outgoing && vcs?.push ? ['push'] : []),
    ...(authenticate && models.includes('fable') ? ['auth'] : []),
  ]
  const running = new Map(),
    pending = new Map(),
    lastRun = new Map(),
    // The latest run of waiting tasks in a row, per project, for as long as this process lives.
    series = new Map()
  let closed = false
  // One server for trying a project out, per project, for as long as this process lives.
  const serving = new Map()
  async function close() {
    closed = true
    await Promise.allSettled([...serving.values()].map((s) => s.stop()))
    await atlas?.close()
    for (const c of running.values()) c.abort()
    await Promise.allSettled([...pending.values()])
  }
  // The latest test run of this process, and whether it still describes the project.
  const recent = (p) => {
    const last = lastRun.get(p.id)
    return last && { ok: last.ok, at: last.at, current: last.digest === snapshot(p).digest }
  }
  const used = (c) => c.body.filter((m) => m.charged).length
  // The copies Fxtive itself made beside the project for the work of one conversation. A folder the
  // person named for the work is theirs and is not among them.
  const madeCopies = (c) => [...new Set(c.body.filter((m) => m.work?.dir && !m.work.named).map((m) => m.work.dir))]
  // What goes and what stays when the unsaved work of a conversation is dropped, or the whole
  // conversation with it. Said in the same words in every interface, so nobody has to guess:
  // above all that a branch already pushed, and its pull request, are beyond Fxtive's reach.
  // The remote that already holds the review branch of a conversation, if one does.
  const farOf = (p, c) => {
    try {
      const branch = reviewBranch(c)
      const out = vcs?.has?.(p.root, branch) ? vcs.outgoing?.(p.root, branch) : undefined
      if (out && !out.note && !out.fresh) return out.remote
    } catch {}
  }
  const fateOf = (p, c, whole) => {
    const names = [...new Set(c.body.filter((m) => m.batch && !m.batch.applied && !m.superseded).flatMap((m) => m.batch.changes.map((f) => f.name)))].sort()
    const branch = reviewBranch(c)
    const far = farOf(p, c)
    const n = (k, one, many) => k + ' ' + (k === 1 ? one : many)
    return {
      removes: [
        ...(whole ? ['Keskustelu ja sen ' + n(c.body.length, 'viesti', 'viestiä') + ', pysyvästi'] : []),
        ...(names.length ? ['Yhdistämätön muutosehdotus: ' + n(names.length, 'tiedosto', 'tiedostoa') + ' (' + names.slice(0, 8).join(', ') + (names.length > 8 ? ' ja ' + (names.length - 8) + ' muuta' : '') + ')'] : []),
        ...(madeCopies(c).some((dir) => copyThere(dir)) ? ['Työkopio projektin vierestä'] : []),
        ...(vcs?.has?.(p.root, branch) ? ['Paikallinen katselmointihaara ' + branch] : []),
      ],
      keeps: [
        'Projektin tiedostot: niihin ei kosketa',
        ...(whole ? [] : ['Keskustelu ja sen viestit']),
        ...(whole && c.body.some((m) => m.batch?.applied) ? ['Päähaaraan jo yhdistetyt muutokset. Niitä ei voi enää kumota tästä keskustelusta.'] : []),
        ...(far ? ['Haara ' + branch + ' etärepossa ' + far + ' ja sen mahdollinen pull request: Fxtive ei poista niitä. Sulje pull request ja poista haara itse, esimerkiksi GitHubissa.'] : []),
      ],
    }
  }
  const clearCopies = (p, c) =>
    madeCopies(c).filter((dir) => {
      try {
        return dropCopy(p, dir)
      } catch {
        return false
      }
    }).length
  // A change that waits for review although the project already holds exactly what it proposes was
  // saved somewhere else: a pull request was merged and the main line fetched, or the files were
  // brought by hand. It is closed as merged, said once in the conversation, and its copy and local
  // branch have done their work. A change that is only partly there stays open.
  const settle = (p, c) => {
    if (!db || running.has(c.id)) return c
    const last = new Map()
    for (const m of c.body) if (m.batch && !m.batch.applied && !m.superseded) for (const f of m.batch.changes) last.set(f.name, f)
    if (!last.size) return c
    const holds = ([name, f]) => {
      try {
        if (f.removed) return !hasFile(p, name)
        return (f.asset ? readAsset(p, name) : read(p, name)).digest === f.result
      } catch {
        return false
      }
    }
    if (![...last].every(holds)) return c
    const branch = reviewBranch(c)
    db.amend(p, c.id, (now) => {
      for (const m of now.body) if (m.batch && !m.batch.applied && !m.superseded) Object.assign(m, { superseded: true, merged: true })
      now.body.push({ role: 'note', model: 'manual', at: Date.now(), merged: true, text: 'Tämä muutos on jo projektissa: ' + last.size + (last.size === 1 ? ' tiedosto vastaa' : ' tiedostoa vastaavat') + ' ehdotusta, esimerkiksi koska pull request yhdistettiin ja päähaara haettiin. Muutos merkittiin yhdistetyksi, eikä sitä tarvitse enää katselmoida täällä.' })
    })
    clearCopies(p, db.get(p, c.id))
    try {
      vcs?.drop?.(p.root, branch)
    } catch {}
    return upgrade(p, db.get(p, c.id))
  }
  // Why the open change of a conversation is not shown to work: its tests are run here on the
  // project as it is now, the result is kept with the change, and an empty answer means they passed.
  const untested = async (p, id) => {
    for (const [index, m] of db.get(p, id).body.entries()) {
      if (!m.batch || m.batch.applied || m.superseded) continue
      let report
      try {
        report = await verify(p, m.batch, allowNode, undefined, undefined, tolerated(p), allowPython)
      } catch (e) {
        return 'Testejä ei voitu ajaa: ' + e.message.replace(/\.$/, '')
      }
      report.stop = stopReason(report, m.trail)
      db.amend(p, id, (now) => (now.body[index].report = report))
      if (report.missing) return 'Projektissa ei ole yhtään ajettavaa testiä'
      if (!report.ok) return 'Testit eivät menneet läpi: ' + (report.stages.filter((x) => !x.ok).map((x) => x.name).join(', ') || 'ei tulosta')
    }
    return ''
  }
  const clock = (at) => new Date(at).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' })
  const room = (c) => ensure(used(c) < c.quota, 'Kutsuraja täynnä. Avaa Rajat ja päätä jatkosta.')
  // A conversation that still has the placeholder name is shown by its first message. Nothing is rewritten.
  const shownTitle = (title, first) => (title === 'Uusi keskustelu' && typeof first === 'string' && first.trim() ? first.trim().split('\n')[0].slice(0, 60) : title)
  // What a change is called outside Fxtive, in a commit and a pull request: the conversation's name,
  // or what was first asked in it when it was never named.
  const subject = (c) => (shownTitle(c.title, c.body.find((m) => m.role === 'user' && m.text)?.text) || 'Fxtive-ehdotus').split('\n')[0]
  // What the worker said of each open change, in order: its own description of the work.
  const toldOf = (c) => {
    const told = []
    c.body.forEach((m, index) => {
      if (!m.batch || m.batch.applied || m.superseded) return
      for (let i = index - 1; i >= 0 && c.body[i].role !== 'user' && !c.body[i].batch; i--)
        if (c.body[i].role === 'assistant' && c.body[i].text && !told.includes(c.body[i].text)) {
          told.push(c.body[i].text)
          break
        }
    })
    return told
  }
  const publicChat = (c) => ({
    ...c,
    title: shownTitle(c.title, c.body[0]?.role === 'user' ? c.body[0].text : undefined),
    used: used(c),
    body: c.body.map(({ patch, batch, ...m }) => ({
      ...m,
      batch: visible(batch),
      stop: batch && stopReason(m.report, m.trail),
      patch: patch && { ...patch, old: undefined },
    })),
    busy: running.has(c.id),
  })
  // Nothing is written here. The change set waits for verify and apply like any proposal.
  // At most twelve pictures of at most five megabytes each are kept, in name order.
  const keep = (p, copy, names) => {
    const kept = []
    for (const name of media ? names : []) {
      if (kept.length === 12) break
      let shot
      try {
        shot = readAsset(copy, name)
      } catch {
        continue
      }
      if (shot.size <= 5 * 1024 * 1024) kept.push({ name: name.slice(shotFolder.length), size: shot.size, digest: media.put(p, shot.bytes) })
    }
    return kept
  }
  const bring = (p, c, dir, changes) => {
    const copy = project(dir)
    ensure(copy.root !== p.root, 'Valitse eri kansio kuin projekti.')
    const cfg = profile(p),
      ids = changes || []
    const open = widened(cfg, profile(copy), ids, new Set(list(p).files))
    const base = baseOf(copy)
    const { acceptance, work, skipped, shots } = fromCopy(
      p,
      copy,
      cfg.locked,
      ids.length || open.length ? [...open, configName] : [],
      base,
      assetCaps,
    )
    const kept = keep(p, copy, shots),
      left = media ? shots.length - kept.length : 0
    const add = (proposal, label) =>
      proposal &&
      c.body.push({
        role: 'assistant',
        model: 'työkopio',
        text:
          label +
          ' työkopiosta ' +
          copy.name +
          ' · ' +
          proposal.changes.length +
          ' tiedostoa' +
          (base ? ', verrattu työkopion lähtötilaan' : '') +
          (skipped
            ? '. Työkopiossa on ' +
              skipped +
              ' uutta tiedostoa, joita Fxtive ei lue eikä tuo resurssina. Ne eivät tule mukaan.'
            : '') +
          (kept.length ? '. Kuvia ' + kept.length + (left ? ', jätetty pois ' + left + ' (enintään 12 kuvaa, kukin enintään 5 Mt)' : '') : ''),
        at: Date.now(),
        batch: proposal,
        trail: [],
      })
    // The operator named these requirements before the work. Only their tests may change.
    if (acceptance) acceptance.accept = ids
    const from = c.body.length
    add(acceptance, ids.length ? 'Hyväksymisehdon muutos (' + ids.join(', ') + ')' : 'Uudet testit')
    add(work, 'Muutosjoukko')
    if (kept.length) c.body.at(-1).shots = kept
    // Work that no requirement was named for says itself what it is for. The draft rides on the
    // change set and is written nowhere until that change is saved.
    if (!ids.length && c.body.length > from && list(copy).files.includes(draftName)) {
      try {
        c.body.at(-1).draft = draftOf(read(copy, draftName).text)
      } catch (e) {
        c.body.at(-1).text += '. Luonnosvaatimus jäi pois: ' + e.message
      }
    }
    // A copy beside the project can be opened in the preview before its changes are saved.
    const parent = (root) => root.slice(0, root.lastIndexOf('/'))
    if (parent(copy.root) === parent(p.root)) for (const m of c.body.slice(from)) m.copy = copy.name
  }
  // One calculation for every interface: terminal, browser, JSON lines and the apply gate.
  const look = (p, batch, more = []) => {
    const t = trust ? trust.load(p) : { baseline: null, approvals: [], manual: [], probes: [], covers: [], run: null }
    const watch = guardsOf(t.baseline).map((k) => k.slice(k.indexOf(':') + 1).split('#')[0])
    return { t, candidate: stateOf(contents(p, batch), [...watch, ...more], hasFile(p, '.fxtive-trust.json')) }
  }
  const judge = (p, { batch, run, scope } = {}) => {
    const { t, candidate } = look(p, batch)
    const decision = decide({
      candidate,
      baseline: t.baseline,
      approvals: t.approvals,
      run: run === undefined ? t.run : run,
      manual: t.manual,
      probes: t.probes,
      covers: t.covers,
      claims: candidate.claims,
      legacy: outside(p),
      scope,
    })
    return { t, candidate, decision }
  }
  const report = (p, scope, ref) => {
    const { t, candidate, decision } = judge(p, { scope })
    const full = { ...decision, present: candidate.present, scope, log: (t.baseline?.log || []).slice(-40) }
    return { ...full, lines: render(full, ref) }
  }
  const advance = (t, candidate, reason) => {
    const next = fold(t.baseline, candidate, t.approvals, reason)
    t.approvals = t.approvals.filter((x) => !next.used.includes(x))
    t.baseline = { items: next.items, tombstones: next.tombstones, log: next.log.slice(-400), files: candidate.files, edges: candidate.edges }
  }
  // Identifiers that are spoken for: removed, retired, accepted and not yet adopted ones.
  const takenOf = (p, t) => [
    ...(t.baseline?.tombstones || []),
    ...Object.keys(t.baseline?.items || {}).filter((k) => /^(?:requirement|criterion):/.test(k)).map((k) => k.slice(k.indexOf(':') + 1)),
    ...outside(p).map((r) => r.id),
  ]
  // What is in force, as short rows for a model that drafts a proposal. Bounded, never the whole register.
  const knownOf = (p) => {
    const rows = []
    let bytes = 0
    const all = judge(p).decision.criteria.filter((c) => c.intent !== 'retired')
    for (const c of all) {
      const v = inForce(c)
      const row = { ref: c.ref, text: v.text, ...(v.protected ? { protected: true } : {}), ...(c.accepted ? {} : { draft: true }) }
      bytes += Buffer.byteLength(JSON.stringify(row))
      if (bytes > 6000) break
      rows.push(row)
    }
    return { requirements: rows, more: all.length - rows.length }
  }
  // Requirements named in specs and the test profile but not in the register. A project whose
  // profile cannot be read right now, for example because a selected test file was deleted, still
  // gets its decision: the deletion is a finding there, not a failure to answer.
  const outside = (p) => {
    try {
      return overview(p).requirements
    } catch {
      return []
    }
  }
  // Tests that the trusted baseline accepts as failing for now. Read from the baseline, never from
  // the register file, so writing a mark into the file excuses nothing.
  const tolerated = (p) =>
    Object.entries((trust ? trust.load(p) : {}).baseline?.items || {})
      .filter(([key, v]) => key.startsWith('criterion:') && v.debt)
      .flatMap(([, v]) => v.checks.filter((ref) => !ref.startsWith('manual:')))
  // Links by naming convention: a test whose name starts with a criterion reference claims to
  // check that criterion. The claim becomes a link only through a decision of the person.
  const linksByName = (candidate, decision) => {
    const items = []
    for (const file of candidate.profile.node)
      for (const x of candidate.tests[file]?.cases || []) {
        const ref = /^\[?([A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d+\/C-\d+)\]?(?=[\s:·-])/.exec(x.name)?.[1]
        const row = ref && decision.criteria.find((c) => c.ref === ref && c.intent !== 'retired')
        if (row && !(row.proposed || row.accepted).checks.some((k) => k.ref === file + '#' + x.name) && items.length < 40)
          items.push({ key: 'l' + (items.length + 1), by: 'user', op: 'link', ref, check: file + '#' + x.name })
      }
    return items
  }
  const scopeOf = (c) => c.body.findLast((m) => m.scope)?.scope
  // The latest automatic break runs, each with whether its file is still the one that was broken.
  const sweepsOf = (p) => {
    if (!trust) return []
    return Object.values(trust.load(p).sweeps || {}).map((x) => {
      let current = false
      try {
        current = read(p, x.file).digest === x.source
      } catch {}
      return { file: x.file, total: x.total, killed: x.killed, at: x.at, current }
    })
  }
  // Source files whose present content no break run has tried: never tried first, then the oldest run.
  const sweepable = /\.(?:[cm]?jsx?|tsx?)$/
  const unswept = (p) => {
    const known = trust ? trust.load(p).sweeps || {} : {},
      locked = profile(p).locked,
      rows = []
    for (const file of list(p).files) {
      if (!sweepable.test(file) || locked.includes(file) || /(?:^|\/)tests?\/|\.(?:test|spec)\./.test(file)) continue
      const src = read(p, file)
      if (known[file]?.source !== src.digest && mutants(src.text, 1).length) rows.push({ file, at: known[file]?.at || 0 })
    }
    return rows.sort((x, y) => x.at - y.at || (x.file < y.file ? -1 : 1)).map((x) => x.file)
  }
  // How work on one project is carried out. The person's own choice, kept outside the project:
  // reviewed work on a branch unless they chose otherwise, and nothing leaves the machine without permission.
  const policyOf = (p) => {
    const w = prefs?.load(p).work
    return { mode: w?.mode === 'direct' ? 'direct' : 'review', push: w?.push === true }
  }
  const policyFrom = (a, was) => {
    ensure(a.mode === undefined || a.mode === 'review' || a.mode === 'direct', 'Työtapa on review tai direct.')
    ensure(a.push === undefined || typeof a.push === 'boolean', 'Push-lupa on true tai false.')
    return { mode: a.mode ?? was.mode, push: a.push ?? was.push }
  }
  // Sends what was looked at, and opens the pull request of a conversation's branch beside it.
  // The push stands whatever happens to the pull request: a refusal there is told beside it.
  const deliver = (p, out, c) => {
    const news = out.fresh || out.commits.length > 0
    const sent = news ? vcs.push(p.root, out.remote, out.branch, out.tip) : { ok: true, lines: [] }
    ensure(sent.ok, 'Push ei onnistunut: ' + sent.note)
    const done = { pushed: news ? out.commits.length : 0, branch: out.branch, remote: out.remote, url: out.url, lines: sent.lines, ...(out.rewrite ? { rewrite: true } : {}) }
    if (!c) return done
    const ids = [...new Set((openScope(c) || []).map((r) => r.split('/')[0]))].sort()
    const asked = vcs.request(p.root, { branch: out.branch, title: subject(c), body: [...toldOf(c), 'Fxtiven ehdotus katselmoitavaksi. Projektin testit menivät läpi Fxtivessä; muutosta ei ole vielä yhdistetty päähaaraan. Hyväksy joko yhdistämällä tämä pull request GitHubissa tai yhdistämällä muutos Fxtivessä, ei molempia.' + (ids.length ? '\nVaatimukset: ' + ids.join(', ') : '')].join('\n\n') })
    return { ...done, ...(asked?.url ? { pr: asked } : asked?.note ? { prNote: asked.note } : {}) }
  }
  // What the project's files would hold with the open change sets of one conversation on top, in order.
  const proposedOf = (p, open) => {
    const texts = new Map()
    for (const m of open)
      for (const f of m.batch.changes) {
        if (f.asset) {
          ensure(!texts.has(f.name), 'Sisältö ei täsmää')
          texts.set(f.name, assetBytes(f))
          continue
        }
        const from = texts.has(f.name) ? texts.get(f.name) : f.created ? null : read(p, f.name).text
        ensure((from === null ? null : hash(from)) === f.original, 'Muutosjoukko ei enää sovi projektin nykyiseen tilaan: ' + f.name)
        let next = f.removed ? null : (from ?? '')
        if (!f.removed) for (const part of [...f.parts].sort((x, y) => y.index - x.index)) next = next.slice(0, part.index) + part.after + next.slice(part.index + part.before.length)
        ensure((next === null ? null : hash(next)) === f.result, 'Sisältö ei täsmää')
        texts.set(f.name, next)
      }
    return texts
  }
  // The review branch of a conversation. Its name is fixed when the branch is first made, so that
  // renaming the conversation never moves it: the requirement the work is for, the conversation's
  // name and a short mark of the conversation. One made under the older kind of name keeps it.
  const legacyBranch = (c) => 'fxtive/tehtava-' + String(c.id).replace(/[^\w-]/g, '').slice(0, 40)
  // Kept with the conversation's first message, since a conversation is stored as its name and its messages.
  const namedBranch = (c) => c.body.find((m) => typeof m.branch === 'string' && /^fxtive\/[\w.-]{1,80}$/.test(m.branch))?.branch
  const reviewBranch = (c) => namedBranch(c) || legacyBranch(c)
  const nameBranch = (p, c, ids) => {
    if (namedBranch(c) || vcs.has?.(p.root, legacyBranch(c))) return reviewBranch(c)
    const words = shownTitle(c.title, c.body[0]?.role === 'user' ? c.body[0].text : undefined).toLowerCase().replace(/[äå]/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
    const name = 'fxtive/' + (ids[0] ? ids[0] + '-' : '') + (words || 'tehtava') + '-' + String(c.id).replace(/[^\w]/g, '').slice(0, 8)
    db.amend(p, c.id, (now) => (now.body[0].branch = name))
    return name
  }
  // The criteria of a task that has not been closed since they were named.
  const openScope = (c) => (c.body.findLastIndex((m) => m.scope) > c.body.findLastIndex((m) => m.done) ? scopeOf(c) : [])
  const short = (v, max, msg) => {
    ensure(typeof v === 'string' && v.trim() && v.length <= max, msg)
    return v.trim()
  }
  async function action(a) {
    ensure(!closed, 'Moottori on suljettu.')
    ensure(a && (a.v === undefined || a.v === protocol), 'Tuntematon protokollaversio.')
    ensure(operations.includes(a.op), 'Tuntematon tai estetty komento.')
    if (a.op === 'init')
      return { protocol, operations, projects, models, labels, roles, onLimit, edit: !!db && edit, allowNode, allowPython, history: !!db, ...(operations.includes('create') ? { root } : {}), ...(preview ? { preview } : {}), assets: assetCaps, ...(build ? { build } : {}), stale: Boolean(stale?.()) }
    if (a.op === 'create') {
      // The running list grows, so the project is there without a restart. A refused creation leaves it as it was.
      const chosen = a.mode !== undefined || a.push !== undefined ? policyFrom(a, { mode: 'review', push: false }) : undefined
      ensure(!chosen || prefs, 'Projektikohtaiset asetukset eivät ole käytössä.')
      ensure(projects.length < 12, 'Projekteja on enintään 12. Poista asetuksista jokin ennen uutta.')
      const made = create(a.name)
      const added = project(made.dir)
      ensure(!projects.some((x) => x.id === added.id), 'Projekti on jo listassa.')
      projects.push(added)
      if (chosen) prefs.save(added, { ...prefs.load(added), work: chosen })
      // What did not go as asked is told apart, so that an interface can stay quiet when all went well.
      const warnings = [...(!made.repo ? ['Git: kansio on jo repon sisällä, joten uutta repoa ei luotu.'] : made.repo.note ? ['Git: ensimmäinen commit jäi tekemättä (' + made.repo.note + ').'] : []), ...(made.note ? [made.note] : [])]
      return { project: added, files: made.files, commit: made.repo?.id, warnings }
    }
    ensure(db || !a.id, 'Historia ei ole käytössä.')
    const p = projects.find((x) => x.id === a.project)
    ensure(p)
    if (a.op === 'remove') {
      // Looked at first, then confirmed with the token of that look and the project's name typed out.
      // The folder is taken out of the way before anything is forgotten: if that fails, nothing is removed.
      ensure(projects.length > 1, 'Viimeistä projektia ei voi poistaa.')
      const chats = db.list(p)
      ensure(!chats.some((c) => running.has(c.id)), 'Projektissa on työ kesken. Pysäytä se ensin.')
      ensure(!serving.has(p.id), 'Projektin palvelin on käynnissä. Pysäytä se ensin.')
      const token = sum(['remove', p.id, chats.map((c) => [c.id, c.rev])])
      if (a.confirm === undefined) return { name: p.name, root: p.root, chats: chats.length, to: p.name + '-DELETED', token }
      ensure(a.confirm === token, 'Projekti muuttui. Katso tilanne uudelleen.')
      ensure(a.name === p.name, 'Kirjoita projektin nimi täsmälleen: ' + p.name)
      const moved = retire(p)
      const gone = db.drop(p)
      plans?.drop?.(p)
      trust?.drop?.(p)
      media?.drop?.(p)
      prefs?.drop?.(p)
      projects.splice(projects.indexOf(p), 1)
      return { removed: p.name, dir: moved.dir, chats: gone, warnings: moved.note ? [moved.note] : [] }
    }
    if (a.op === 'policy') {
      if (a.mode === undefined && a.push === undefined) return policyOf(p)
      const next = policyFrom(a, policyOf(p))
      prefs.save(p, { ...prefs.load(p), work: next })
      return next
    }
    if (a.op === 'push') {
      // Looked at first: where it goes and which commits leave. Then exactly that is sent, and only
      // while the person's permission for this project stands. Nothing is forced or deleted.
      ensure(policyOf(p).push, 'Projektille ei ole annettu push-lupaa. Anna se projektin työtavasta.')
      const out = vcs.outgoing(p.root, a.id === undefined ? undefined : reviewBranch(db.get(p, a.id)))
      ensure(out, 'Projekti ei ole Git-repo.')
      ensure(!out.note, out.note)
      // The branch of a conversation gets its pull request with the same confirmation. A plain push never does.
      const pr = a.id !== undefined && Boolean(vcs.request)
      // A conversation's branch leaves only when its tests have been run here and passed.
      if (a.id !== undefined) ensure(db.get(p, a.id).body.every((m) => !m.batch || m.batch.applied || m.superseded || m.report?.ok), 'Haara pushataan ja pull request avataan vasta, kun ehdotuksen testit on ajettu ja ne menevät läpi. Valitse ensin Testaa ehdotus.')
      const token = sum(['push', p.id, out.remote, out.url, out.branch, out.tip, out.fresh, out.commits.map((c) => c.id), pr])
      if (a.confirm === undefined) return { ...out, pr, token }
      ensure(a.confirm === token, 'Lähtevä sisältö muuttui. Katso se uudelleen.')
      ensure(out.fresh || out.commits.length > 0 || pr, 'Ei puskettavaa.')
      return deliver(p, out, pr ? db.get(p, a.id) : undefined)
    }
    if (a.op === 'server') {
      // The project's own server, started by the person's own command inside a virtual machine from
      // a throwaway copy: of the saved state, or of a work copy beside the project to try a change
      // before it is saved. The command is kept outside the project, so no change set can alter it.
      const beside = p.root.slice(0, p.root.lastIndexOf('/') + 1)
      const copyOf = (name) => {
        ensure(typeof name === 'string' && /^[\w][\w.-]{0,120}$/.test(name) && name !== p.name, 'Valitse projektin vieressä oleva työkopio.')
        let c
        try {
          c = project(beside + name)
        } catch {
          ensure(false, 'Kansio ' + name + ' ei ole työkopio.')
        }
        ensure(c.root === beside + name && baseOf(c), 'Kansio ' + name + ' ei ole työkopio.')
        return c
      }
      const view = () => {
        const now = serving.get(p.id)
        return {
          running: now ? { port: now.port, remote: now.remote || null, from: now.from, since: now.since, minutes: now.minutes, notes: now.notes, log: String(now.log?.() || '').split('\n').filter(Boolean).slice(-12) } : null,
          saved: prefs.load(p).run || null,
          // The adapter says which folders beside the project look like work copies. Each is checked here.
          copies: (runner.copies?.(p) || []).filter((name) => {
            try {
              return Boolean(copyOf(name))
            } catch {
              return false
            }
          }),
        }
      }
      if (a.stop === true) {
        await serving.get(p.id)?.stop()
        serving.delete(p.id)
        return view()
      }
      if (a.start !== true) return view()
      ensure(!serving.has(p.id), 'Projektin palvelin on jo käynnissä. Pysäytä se ensin.')
      const saved = prefs.load(p).run
      const given = a.command !== undefined || a.port !== undefined
      ensure(given || saved, 'Anna käynnistyskomento ja portti, jota palvelin kuuntelee.')
      const want = given ? { command: a.command, port: a.port } : saved
      ensure(typeof want.command === 'string' && want.command.trim() && want.command.length <= 500 && !/[\x00-\x1f\x7f]/.test(want.command), 'Tarkista käynnistyskomento: yksi rivi, enintään 500 merkkiä.')
      ensure(Number.isInteger(want.port) && want.port >= 1 && want.port <= 65535, 'Tarkista portti, jota palvelin kuuntelee: 1–65535.')
      const source = a.copy === undefined ? p : copyOf(a.copy)
      const started = await runner.start({ source, command: want.command.trim(), guest: want.port })
      // Remembered only once it has started, so a mistyped command does not replace one that works.
      prefs.save(p, { ...prefs.load(p), run: { command: want.command.trim(), port: want.port } })
      const entry = { port: started.port, remote: started.remote, notes: started.notes || [], minutes: started.minutes, from: a.copy ?? null, since: Date.now(), stop: started.stop, log: started.log }
      serving.set(p.id, entry)
      started.exited.then(() => serving.get(p.id) === entry && serving.delete(p.id))
      return view()
    }
    if (a.op === 'feedback') {
      // About the tool, not the project: nothing of the project is read or changed.
      const text = short(a.text, 4000, 'Kirjoita idea, enintään 4000 merkkiä.')
      return { saved: true, waiting: feedback.add({ at: Date.now(), project: p.name, text }) }
    }
    if (a.op === 'shot') {
      // One picture of one message, by the name it was given. Read from where Fxtive keeps it, never from a path.
      const shot = db.get(p, a.id).body[a.index]?.shots?.find((s) => s.name === a.name)
      ensure(shot, 'Kuvaa ei ole.')
      const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }[shot.name.split('.').pop().toLowerCase()]
      return { name: shot.name, type, data: media.get(p, shot.digest).toString('base64') }
    }
    if (a.op === 'profile') return profile(p)
    if (a.op === 'context')
      return suggest(p, a.id ? db.get(p, a.id) : { id: '', body: [], rev: 0 }, {
        model: 'manual',
        files: [],
        ...a,
      })
    if (a.op === 'verify' && !a.id) {
      // A selective run repeats only the test files whose earlier result no longer holds.
      let only
      if (a.only === 'stale') only = judge(p).decision.evidence.rerun
      else ensure(a.only === undefined, 'Tuntematon valinta.')
      const result = only && !only.length ? { stages: [], selective: true, at: Date.now() } : await verify(p, null, allowNode, undefined, only, tolerated(p), allowPython)
      if (result.missing) return result
      if (!only) lastRun.set(p.id, result)
      // Evidence outlives the process and stays outside the content it describes.
      if (trust && result.stages.length) trust.update(p, (now) => (now.run = evidenceOf(result, now.run)))
      // One answer for a complete and a selective run, kept apart: what this command ran and how it
      // went, what was reused, whether every selected test now has a current passing result, and
      // what the requirement decision is. A current failed result is a failed result, repeated or not.
      const ranOk = result.stages.every((s) => s.ok)
      const { t, decision } = judge(p)
      const excused = tolerated(p)
      const entries = Object.entries(t.run?.tests || {}).filter(([file]) => decision.evidence.current.includes(file))
      const failed = entries.flatMap(([, e]) => e.results.filter((x) => x.state !== 'pass' && !excused.includes(x.ref)).map((x) => x.ref)).sort()
      const invalid = entries.filter(([, e]) => !e.valid).map(([file]) => file)
      const complete = decision.evidence.rerun.length === 0
      Object.assign(result, {
        ran: only || result.tests ? Object.keys(result.tests || {}).sort() : [],
        reused: only ? decision.evidence.current.filter((f) => !only.includes(f)) : [],
        ranOk,
        failed,
        complete,
        passed: complete && !failed.length && !invalid.length && entries.length > 0,
        decision: decision.decision,
      })
      if (only) result.ok = ranOk && result.passed
      return result
    }
    if (a.op === 'req') return report(p, a.id && !a.all ? scopeOf(db.get(p, a.id)) : undefined, typeof a.ref === 'string' ? a.ref : undefined)
    if (a.op === 'impact') {
      const m = a.index !== undefined ? upgrade(p, db.get(p, a.id)).body[a.index] : undefined
      ensure(a.index === undefined || m?.batch, 'Ehdotus puuttuu.')
      const { t, candidate } = look(p, m?.batch)
      const old = t.baseline?.files || candidate.files
      const rows = [...new Set([...Object.keys(old), ...Object.keys(candidate.files)])]
        .filter((n) => old[n] !== candidate.files[n] && n !== registerName)
        .map((name) => ({ name, how: !old[name] ? 'lisätty' : !candidate.files[name] ? 'poistettu' : 'muutettu' }))
      // The same content under a new name is one renamed file, not a removal and an unrelated addition.
      const gone = rows.filter((r) => r.how === 'poistettu')
      const changed = rows
        .map((r) => {
          const was = r.how === 'lisätty' && gone.filter((g) => old[g.name] === candidate.files[r.name])
          return was?.length === 1 ? { name: r.name, how: 'nimetty uudelleen', from: was[0].name } : r
        })
        .filter((r, i, all) => !(r.how === 'poistettu' && all.some((x) => x.from === r.name)))
      return {
        baseline: Boolean(t.baseline),
        ...impact({ changed, edges: candidate.edges, baseEdges: t.baseline?.edges, states: [t.baseline?.items, items(candidate)], closures: candidate.closures }),
        ...(t.baseline ? {} : { note: 'Luotettua lähtötasoa ei ole, joten muutoksia ei voi verrata. Aja /req baseline.' }),
      }
    }
    if (a.op === 'brief') {
      ensure(Array.isArray(a.refs) && a.refs.length >= 1 && a.refs.length <= 20 && a.refs.every((r) => typeof r === 'string'))
      const { t, candidate, decision } = judge(p)
      const max = Number.isInteger(a.max) ? Math.min(20000, Math.max(500, a.max)) : 6000
      return brief({ refs: a.refs, decision, register: candidate.register, baseline: t.baseline, max })
    }
    if (a.op === 'compare') {
      // How the project differs from a branch, read from Git alone. Nothing is changed, and only
      // files Fxtive reads are named. The same rows serve an interface that only prints.
      const x = vcs.compare(p.root, { base: a.base, target: a.target, file: a.file, readable: (name) => readable(name) && !ignoredPath(p, name) })
      ensure(x, 'Projekti ei ole Git-repo.')
      ensure(!x.note, x.note)
      const head = 'Vertailu: ' + (x.target ?? 'projektin kansio nyt') + ' verrattuna haaraan ' + x.base
      return {
        ...x,
        rows: x.lines
          ? [head + ' · ' + x.file, ...(x.lines.length ? x.lines.map((l) => l.text) : ['Ei eroja tässä tiedostossa.']), ...(x.more ? ['… ero jatkuu, näytetään 2000 ensimmäistä riviä.'] : [])]
          : [head, ...(x.files.length ? x.files.map((f) => '  ' + f.name + '  +' + f.added + ' −' + f.removed) : ['Ei eroja.']), 'Haarat: ' + x.branches.join(', ')],
      }
    }
    if (a.op === 'sync') {
      // What happened outside Fxtive is brought in: first a look at how each waiting change's pull
      // request stands, then, confirmed, the checked-out branch is brought forward from its remote and
      // every change that is now in the project is closed as saved. Nothing is merged or overwritten.
      const waiting = db.list(p).filter((x) => !x.archived).slice(0, 30).map((x) => db.get(p, x.id)).filter((x) => x.body.some((m) => m.batch && !m.batch.applied && !m.superseded))
      const token = sum(['sync', p.id])
      if (a.confirm === undefined) {
        const prs = waiting.flatMap((x) => {
          const pr = farOf(p, x) ? vcs.pullRequest?.(p.root, reviewBranch(x)) : undefined
          return pr ? [{ chat: x.id, title: subject(x), state: pr.state, url: pr.url }] : []
        })
        const word = { OPEN: 'auki', MERGED: 'yhdistetty', CLOSED: 'suljettu yhdistämättä' }
        return { prs, token, lines: [...(prs.length ? prs.map((x) => 'Pull request ' + word[x.state] + ': ' + x.title + ' · ' + x.url) : ['Avoimilla muutoksilla ei ole pull requestia GitHubissa, tai sen tilaa ei voitu lukea.']), 'Hae päähaara: nykyinen haara tuodaan etärepon tasalle vain eteenpäin (git pull --ff-only). Jos se ei onnistu, mitään ei muuteta.'] }
      }
      ensure(a.confirm === token, 'Katso tilanne uudelleen.')
      const got = vcs.pull(p.root)
      ensure(got, 'Projekti ei ole Git-repo.')
      ensure(got.ok, 'Päähaaraa ei voitu hakea: ' + got.note)
      const settled = waiting.filter((x) => settle(p, x).body.some((m) => m.merged && m.role === 'note') && !x.body.some((m) => m.merged)).map((x) => subject(x))
      return { pulled: got.lines, settled, lines: [...got.lines, settled.length ? 'Merkitty yhdistetyksi, koska muutos on nyt projektissa: ' + settled.join(', ') : 'Yksikään odottava muutos ei ole vielä projektissa.'] }
    }
    if (a.op === 'board') {
      // The work board: where every requirement and task stands, and two arrangements the person
      // makes without opening a conversation. Putting a requirement in the queue makes the same
      // task a conversation would, and starts nothing: the run of tasks is still confirmed apart.
      const view = () => {
        const seen = report(p),
          st = series.get(p.id)
        const made = board({
          requirements: seen.requirements.map((r) => ({ id: r.id, intent: r.intent, text: (r.accepted || r.proposed).text })),
          criteria: seen.criteria.map((x) => ({ ref: x.ref, requirement: x.requirement, intent: x.intent, accepted: Boolean(x.accepted), verification: (x.accepted || x.proposed).verification })),
          chats: db.list(p).map((x) => ({ ...settle(p, db.get(p, x.id)), busy: running.has(x.id) })),
        })
        // The queue is shown in the order the run of tasks takes it: the one queued first is first.
        made.columns[1].cards.reverse()
        return { ...made, lines: boardLines(made), can: { queue: Boolean(edit), start: operations.includes('series') }, ...(st ? { run: { active: st.active, current: st.current, done: st.done.length, stopped: st.stopped } } : {}) }
      }
      if (a.queue !== undefined) {
        ensure(edit && typeof a.queue === 'string' && view().columns[0].cards.some((x) => x.key === a.queue), 'Valitse kortti sarakkeesta Aloittamatta.')
        const seen = report(p)
        const refs = seen.criteria.filter((x) => x.requirement === a.queue && x.intent === 'accepted' && x.accepted && x.accepted.verification !== 'passed').map((x) => x.ref)
        const made = db.create(p, (a.queue + ' · ' + (seen.requirements.find((r) => r.id === a.queue).accepted || {}).text).slice(0, 90))
        await action({ v: protocol, op: 'scope', project: p.id, id: made.id, rev: made.rev, refs })
      }
      if (a.unqueue !== undefined) {
        ensure(edit && view().columns[1].cards.some((x) => x.chat === a.unqueue), 'Valitse kortti sarakkeesta Jonossa.')
        const c = db.get(p, a.unqueue)
        await action({ v: protocol, op: 'archive', project: p.id, id: c.id, rev: c.rev })
      }
      return view()
    }
    if (a.op === 'export' || a.op === 'atlas') {
      if (a.op === 'atlas' && a.stop === true) await atlas.stop(p.id)
      if (a.op === 'atlas' && a.open !== true) return { running: atlas.running(p.id) }
      const { t, candidate, decision } = judge(p)
      // The arrangement goes along only when somebody has made one. One person's order of work never does.
      const shared = plans?.load(p).shared
      const seen = exportView({
        organization: shared && shared.areas.length + shared.features.length ? shared : undefined,
        project: candidate.register.project || p.name,
        candidate,
        decision,
        baseline: t.baseline,
        producer: { name: 'fxtive', version: candidate.checker },
      })
      if (a.op === 'export') return seen
      // The person's own map program is opened on exactly this view. It may be aimed at one thing
      // of the view, named as the project view names it and only when it is there, so nothing
      // that was typed reaches the program's command line as it came.
      let focus
      if (a.focus !== undefined) {
        const [kind, id] = typeof a.focus === 'string' ? a.focus.split(':') : []
        const there = kind === 'requirement' ? candidate.register.requirements.some((r) => r.id === id) : kind === 'feature' ? shared?.features.some((f) => f.id === id) : kind === 'area' && shared?.areas.some((x) => x.id === id)
        ensure(there && a.focus === kind + ':' + id, 'Kohdetta ei ole projektin tietonäkymässä.')
        focus = kind === 'requirement' ? a.focus : id
      }
      return { running: await atlas.open({ key: p.id, text: JSON.stringify(seen), focus }) }
    }
    if (a.op === 'adopt') {
      // What the project already has, and a register built from it as a preview. Written only on
      // request, always as drafts. Behaviour read from existing tests is marked observed: it says what
      // the program does now, not what it should do, and it is never accepted without a person.
      const rows = outside(p)
      const all = list(p).files
      const likely = all.filter(likelyTest)
      const { t, candidate } = look(p, undefined, [...rows.flatMap((r) => r.tests), ...likely])
      const named = (file) => (candidate.tests[file]?.cases || []).map((x) => x.name)
      const found = likely.filter((n) => !candidate.profile.node.includes(n) && named(n).length)
      const raw = rawRegister(p)
      const added = rows
        .filter((r) => !raw.requirements.some((x) => x.id === r.id))
        .map((r) => ({
          id: r.id,
          text: r.title || r.id,
          ...(r.spec ? { source: r.spec } : {}),
          checks: r.tests.flatMap((file) => named(file).map((name) => file + '#' + name)),
        }))
      // Tests that no requirement links yet: one observed requirement for each file, one criterion for each test.
      const linked = new Set([...raw.requirements, ...added].flatMap((r) => [...(r.checks || []), ...(r.criteria || []).flatMap((c) => c.checks || [])]))
      const taken = [...takenOf(p, t), ...raw.requirements.map((r) => r.id)]
      const observed = []
      for (const file of [...new Set([...candidate.profile.node, ...found])].sort()) {
        const loose = [...new Set(named(file))].filter((name) => !linked.has(file + '#' + name)).slice(0, 50)
        if (!loose.length || observed.length >= 200) continue
        const id = nextId([...taken, ...observed.map((r) => r.id)], 'OBS')
        observed.push({ id, kind: 'observed', text: 'Havaittu nykyinen käyttäytyminen: ' + file, source: file, criteria: loose.map((name, i) => ({ id: 'C-' + (i + 1), text: name, checks: [file + '#' + name] })) })
      }
      // Known and unmapped areas: implementation files that a selected or found test imports, directly or through other modules.
      const reached = new Set([...new Set([...candidate.profile.node, ...found])].flatMap((f) => Object.keys(candidate.closures[f]?.deps || {})))
      const code = all.filter((n) => /\.(?:[cm]?jsx?|tsx?|py)$/.test(n) && !likely.includes(n))
      const inventory = {
        tests: { selected: candidate.profile.node, found, cases: [...candidate.profile.node, ...found].reduce((n, f) => n + named(f).length, 0) },
        specs: [...new Set(rows.map((r) => r.spec).filter((x) => x && x !== registerName))].sort(),
        code: { known: code.filter((n) => reached.has(n)), unmapped: code.filter((n) => !reached.has(n)) },
        other: all.length - code.length - likely.length,
        // A test that reads files or the environment can depend on more than its imports show.
        open: [...new Set([...candidate.profile.node, ...found])].filter((f) => candidate.closures[f]?.open).sort(),
        profile: hasFile(p, configName),
      }
      const want = a.observed === false ? added : [...added, ...observed]
      raw.requirements.push(...want)
      if (a.write) {
        ensure(edit && trust, 'Kirjoitus vaatii valinnan --edit.')
        ensure(want.length || (found.length && !inventory.profile), 'Ei lisättävää.')
        // A test profile is written only when the project has none. An existing one is never changed here.
        if (!inventory.profile && found.length) writeProfile(p, found)
        if (want.length) saveRegister(p, raw)
      }
      return { added, observed, inventory, text: JSON.stringify(raw, null, 2), written: Boolean(a.write) }
    }
    if (a.op === 'draft') {
      const raw = rawRegister(p),
        t = trust.load(p)
      let ref
      if (a.ref) {
        short(a.ref, 80)
        amend(raw, a.retire !== undefined ? { op: 'retire', ref: a.ref, why: short(a.retire, 500, 'Kirjoita poiston peruste.') } : { op: 'change', ref: a.ref, text: short(a.text, 2000, 'Kirjoita teksti.') })
        ref = a.ref
      } else if (a.to) ref = amend(raw, { op: 'criterion', to: a.to, text: short(a.text, 2000, 'Kirjoita teksti.') }, takenOf(p, t))
      else {
        const supersedes = a.supersedes || []
        ensure(Array.isArray(supersedes) && supersedes.length <= 8 && supersedes.every((id) => typeof id === 'string'))
        ref = amend(
          raw,
          {
            op: 'add',
            text: short(a.text, 2000, 'Kirjoita vaatimus yhdellä lauseella.'),
            ...(a.source ? { source: short(a.source, 300) } : {}),
            ...(a.why ? { why: short(a.why, 1000) } : {}),
            ...(a.kind ? { kind: short(a.kind, 40) } : {}),
            supersedes,
          },
          takenOf(p, t),
        )
      }
      saveRegister(p, raw)
      return { ref, ...report(p) }
    }
    if (a.op === 'link') {
      const raw = rawRegister(p)
      if (a.lock !== undefined) {
        if (!a.remove) read(p, a.lock)
        amend(raw, { op: 'lock', file: short(a.lock, 300), remove: a.remove })
        saveRegister(p, raw)
        return report(p)
      }
      // The reference is checked before anything else, also when nothing is linked.
      let ref = amend(raw, { op: 'link', ref: short(a.ref, 80, 'Anna kriteerin viite, esimerkiksi R-1/C-1.') })
      if (a.check !== undefined) {
        const name = short(a.check, 400)
        if (!a.remove && !name.startsWith('manual:')) {
          // A name is only a hint until the test is found in the file. Whether it ran is shown by status.
          const at = name.indexOf('#'),
            file = at < 0 ? name : name.slice(0, at)
          const names = casesFor(file, read(p, file).text).cases.map((x) => x.name)
          ensure(
            at > 0 && names.includes(name.slice(at + 1)),
            'Testiä ei löydy tiedostosta ' + file + '. Löytyvät testit: ' + (names.slice(0, 12).join(' | ') || '(ei nimettyjä testejä)'),
          )
        }
        ref = amend(raw, { op: 'link', ref, check: name, remove: a.remove })
      }
      if (a.component !== undefined) {
        if (!a.remove) read(p, a.component)
        ref = amend(raw, { op: 'link', ref, component: short(a.component, 300), remove: a.remove })
      }
      if (typeof a.protect === 'boolean') ref = amend(raw, { op: 'protect', ref, remove: !a.protect })
      // A known shortfall is recorded with its description. Without one the mark is removed.
      if (a.debt !== undefined) ref = amend(raw, a.debt ? { op: 'debt', ref, why: short(a.debt, 500) } : { op: 'debt', ref, remove: true })
      saveRegister(p, raw)
      return { ref, ...report(p) }
    }
    if (a.op === 'propose') {
      // A structured proposal from a model reply, a file or another tool. Seeing it needs no
      // permission and changes nothing. Accepting it is one decision about exactly what was shown.
      const chat = a.index !== undefined ? db.get(p, a.id) : undefined
      const m = chat?.body[a.index]
      ensure(a.index === undefined || m?.proposal, 'Viestissä ei ole vaatimusehdotusta.')
      const edits = a.edits || {}
      ensure(edits && typeof edits === 'object' && !Array.isArray(edits) && Object.values(edits).every((v) => typeof v === 'string' && v.trim() && v.length <= 2000), 'Muokattu teksti puuttuu tai on liian pitkä.')
      const first = judge(p)
      const named = () => ({ format: 'fxtive-proposal', version: 1, origin: 'testien nimet', request: 'Linkitä testit kriteereihin testin nimen alun mukaan.', items: linksByName(first.candidate, first.decision) })
      ensure(a.auto === undefined || a.auto === 'links', 'Tuntematon valinta.')
      const read = readProposal(a.auto ? named() : m ? m.proposal : a.proposal)
      // The person's own wording replaces the proposed one before anything is checked or shown.
      const proposal = { ...read, items: read.items.map((i) => (Object.hasOwn(edits, i.key) && i.text ? { ...i, text: edits[i.key].trim() } : i)) }
      const { t, candidate, decision } = first
      const raw = rawRegister(p),
        taken = takenOf(p, t)
      const review = reviewProposal(proposal, { raw, decision, taken, tests: candidate.tests, files: candidate.files })
      // A target that already has an unapproved change is settled first. Otherwise this decision would carry that change along unseen.
      for (const i of review.items)
        if (['change', 'retire', 'link', 'protect'].includes(i.op) && decision.criteria.some((c) => c.accepted && c.change && (c.ref === i.target || c.requirement === i.target)))
          i.problems.push('Kohteella on jo hyväksymätön muutos. Käsittele se ensin: /req approve tai palauta rekisteri.')
      // An entry already accepted from this reply would enter the register a second time.
      for (const i of review.items) for (const x of m?.taken || []) if (x.key === i.key) i.problems.push('Kohta on jo kirjattu tästä ehdotuksesta: ' + x.ref + '.')
      const usable = review.items.filter((i) => !i.problems.length).map((i) => i.key)
      review.defaults = review.defaults.filter((k) => usable.includes(k))
      const keys = a.select === undefined ? review.defaults : a.select === 'all' ? usable : a.select
      ensure(Array.isArray(keys) && keys.length <= 40 && keys.every((k) => typeof k === 'string'), 'Valinta on luettelo avaimia tai "all".')
      const bad = keys.filter((k) => !usable.includes(k))
      ensure(!bad.length, 'Kohtaa ei voi hyväksyä: ' + bad.join(', '))
      const token = proposalToken(proposal, keys, {}, [candidate.content, t.rev || 0])
      const seen = { ...review, selected: keys, token, trust: decision.trust, lines: proposalLines(review, keys) }
      if (a.confirm === undefined) return seen
      ensure(edit && trust, 'Hyväksyntä vaatii valinnan --edit.')
      ensure(keys.length, 'Valitse vähintään yksi kohta.')
      ensure(a.confirm === token, 'Ehdotus tai projekti muuttui. Katso se uudelleen.')
      const pending = new Set(decision.findings.filter((f) => f.key).map((f) => [f.key, f.from, f.to].join('|')))
      const { raw: next, made } = applyProposal(raw, proposal, keys, {}, taken)
      // A new requirement from a model's reply was worded by the model, or by both when the person changed the text. Of a file or another tool nothing is known.
      if (m) for (const x of made.filter((x) => x.op === 'add')) next.requirements.find((r) => r.id === x.ref).author = Object.hasOwn(edits, x.key) ? 'mixed' : 'agent'
      saveRegister(p, next)
      const after = judge(p)
      let approved = 0
      if (after.t.baseline) {
        // Exactly the differences these entries made. What was waiting before stays waiting.
        const reason = a.reason ? short(a.reason, 500) : ('Hyväksytty ehdotuksesta' + (proposal.request ? ': ' + proposal.request : '')).slice(0, 500)
        const mine = after.decision.findings.filter((f) => f.key && !pending.has([f.key, f.from, f.to].join('|')))
        for (const f of mine) after.t.approvals.push({ key: f.key, from: f.from, to: f.to, reason })
        approved = mine.length
        advance(after.t, after.candidate)
        trust.save(p, after.t)
      }
      if (m) m.taken = [...(m.taken || []), ...made]
      // The accepted entries are what the conversation now works on: the task names its criteria by itself.
      const owner = chat || (db && a.id && a.scope !== false ? db.get(p, a.id) : undefined)
      const touched = new Set(made.filter((x) => x.op !== 'retire').map((x) => x.ref))
      const refs = after.decision.criteria.filter((c) => c.intent !== 'retired' && (touched.has(c.ref) || touched.has(c.requirement))).map((c) => c.ref)
      // A task that is still open keeps its criteria: a second accepted proposal adds to it.
      const task = owner && a.scope !== false && refs.length ? [...new Set([...openScope(owner), ...refs])].filter((r) => after.decision.criteria.some((c) => c.ref === r && c.intent !== 'retired')) : []
      if (task.length) owner.body.push({ role: 'note', model: 'manual', text: 'Tehtävän kriteerit: ' + task.join(', '), at: Date.now(), scope: task })
      if (owner && (m || refs.length)) db.save(owner)
      // With the same decision the person may hand the accepted change to a worker. The worker's
      // result comes back as proposals and is checked like any other.
      let delegated = false
      if (a.then?.delegate) {
        ensure(owner && operations.includes('delegate'), 'Toteutuksen antaminen tekijälle vaatii keskustelun ja valinnan --vm.')
        const ids = [...new Set(made.filter((x) => x.op !== 'retire').map((x) => x.ref.split('/')[0]))].slice(0, 8)
        const now = db.get(p, owner.id)
        await action({ v: protocol, op: 'delegate', project: p.id, id: now.id, rev: now.rev, model: a.then.delegate.model, dir: a.then.delegate.dir, changes: ids, text: ('Toteuta hyväksytyt vaatimukset ' + ids.join(', ') + '.' + (proposal.request ? ' Pyyntö: ' + proposal.request : '')).slice(0, 8000) })
        delegated = true
      }
      return { made, approved, scoped: task, delegated, ...report(p) }
    }
    if (a.op === 'carry') {
      // Accepted state moves between machines as a file the person carries or commits. Taking one in
      // shows the decisions it would add and needs a confirmation of exactly those.
      const { t, candidate } = look(p)
      const name = candidate.register.project || p.name
      if (a.bundle === undefined) return sealBundle(t, name)
      const bundle = readBundle(a.bundle)
      ensure(bundle.project === name, 'Paketti kuuluu projektille "' + bundle.project + '", tämä on "' + name + '". Anna projektille sama nimi rekisterin kentässä project.')
      const merged = mergeTrust(t, bundle)
      const seen = {
        project: bundle.project,
        state: merged.state,
        incoming: merged.incoming.map(({ key, reason, version }) => ({ key, reason, version })),
        conflicts: merged.conflicts,
        statements: bundle.manual.length + bundle.covers.length + bundle.probes.length,
        token: sum([bundle.seal, t.rev || 0]),
      }
      if (a.confirm === undefined) return seen
      ensure(a.confirm === seen.token, 'Paketti tai paikallinen tila muuttui. Katso se uudelleen.')
      ensure(!merged.conflicts.length, merged.state === 'unrelated' ? 'Paketilla ja tällä koneella on eri lähtötaso. Tuo paketti koneelle, jolla lähtötasoa ei ole, tai poista paikallinen luotettu tila tietoisesti.' : 'Sama kohde on hyväksytty kahdella koneella eri tavoin: ' + merged.conflicts.join(', ') + '. Ratkaise ristiriita yhdellä koneella ja vie tila sieltä uudelleen.')
      t.baseline = merged.baseline
      t.manual = mergeRows(t.manual, bundle.manual)
      t.covers = mergeRows(t.covers, bundle.covers)
      t.probes = mergeRows(t.probes, bundle.probes)
      trust.save(p, t)
      return { ...seen, taken: merged.incoming.length, ...report(p) }
    }
    if (a.op === 'branch') {
      // The open change sets of the conversation as one commit on a branch of their own, for reading
      // with any Git tool before anything is tested or saved. The project folder is not changed.
      const c = upgrade(p, db.get(p, a.id))
      const open = c.body.filter((m) => m.batch && !m.batch.applied && !m.superseded)
      ensure(open.length, 'Keskustelussa ei ole avoimia muutosjoukkoja.')
      const texts = proposedOf(p, open)
      const ids = [...new Set([...(openScope(c) || []), ...open.flatMap((m) => m.batch.accept || [])].map((r) => r.split('/')[0]))].sort()
      const made = vcs.review(p.root, nameBranch(p, c, ids), [...texts].map(([name, text]) => (Buffer.isBuffer(text) ? { name, bytes: text } : { name, text })), subject(c).slice(0, 72) + '\n\nEhdotus katselmoitavaksi, ei vielä testattu eikä yhdistetty.' + (ids.length ? '\nVaatimukset: ' + ids.join(', ') : ''), undefined, 'Katselmoinnin korjaukset: ' + subject(c).slice(0, 60))
      ensure(made, 'Projekti ei ole Git-repo.')
      ensure(!made.note, 'Katselmointihaaraa ei syntynyt: ' + made.note)
      return { review: made, lines: [(made.same ? 'Katselmointihaara on jo ajan tasalla: ' : made.squashed ? 'Päähaara on edennyt, eikä aiempia kierroksia voitu toistaa sen päälle: ehdotus on nyt yksi commit päähaaran päällä haarassa ' : made.rebased ? 'Päähaara on edennyt: haara rakennettu uudelleen sen päälle (rebase), kierrokset omina commiteinaan, haara ' : made.added ? 'Korjaukset lisätty uutena commitina haaraan ' : 'Katselmointihaara ') + made.branch + ' · commit ' + made.id + ' · ' + made.files.length + (made.files.length === 1 ? ' tiedosto' : ' tiedostoa') + '. Projektin kansiota ei muutettu.', 'Vertaa: git diff ' + made.onto + '...' + made.branch] }
    }
    if (a.op === 'changes') {
      // What waits for review in one conversation, as a person reads a pull request: what the worker
      // says it did, then every file with its changed lines against the saved project. Reads only.
      const c = db.get(p, a.id)
      const open = c.body.map((m, index) => ({ m, index })).filter(({ m }) => m.batch && !m.batch.applied && !m.superseded)
      ensure(open.length, 'Keskustelussa ei ole avoimia muutosjoukkoja.')
      const told = toldOf(c)
      const first = new Map()
      for (const { m } of open) for (const f of m.batch.changes) if (!first.has(f.name)) first.set(f.name, f)
      const files = [...proposedOf(p, open.map(({ m }) => m))].sort(([x], [y]) => (x < y ? -1 : 1)).map(([name, next]) => {
        const f = first.get(name)
        if (f.asset) return { name, how: 'uusi resurssi', added: 0, removed: 0, rows: [] }
        const d = lineDiff(f.created ? null : read(p, name).text, next)
        return { name, how: f.created ? 'uusi tiedosto' : next === null ? 'poistetaan' : 'muuttuu', added: d.added, removed: d.removed, rows: d.rows.slice(0, 1500), ...(d.rows.length > 1500 ? { more: d.rows.length - 1500 } : {}) }
      })
      const mark = { plus: '+', minus: '-', same: ' ' }
      return {
        summary: told,
        files,
        lines: [...told.flatMap((t) => [...t.split('\n'), '']), 'Muuttuvat tiedostot: ' + files.length, ...files.map((f) => '  ' + f.name + ' · ' + f.how + '  +' + f.added + ' −' + f.removed), ...files.flatMap((f) => ['', f.name + ' · ' + f.how, ...f.rows.map((r) => (r.kind === 'hunk' ? r.text : mark[r.kind] + r.text)), ...(f.more ? ['… ja ' + f.more + ' riviä lisää'] : [])])],
      }
    }
    if (a.op === 'discard') {
      // A change the person does not want: the open change sets of one conversation are closed
      // unsaved, after a look at exactly what goes. The conversation stays, and so does the project.
      const c = upgrade(p, db.get(p, a.id))
      ensure(!running.has(c.id), 'Vastaus on kesken')
      const open = c.body.filter((m) => m.batch && !m.batch.applied && !m.superseded)
      ensure(open.length, 'Keskustelussa ei ole avoimia muutosjoukkoja.')
      const files = [...new Set(open.flatMap((m) => m.batch.changes.map((f) => f.name)))].sort()
      const token = sum(['discard', c.id, open.map((m) => m.batch.id)])
      // What the person may choose to go with it, each said in words an interface shows beside a tick:
      // the branch already pushed with its pull request, and the conversation itself out of the way.
      const far = farOf(p, c),
        branch = reviewBranch(c)
      const options = [
        ...(far && vcs.retract && policyOf(p).push ? [{ key: 'remote', on: true, label: 'Sulje myös pull request ja poista haara ' + branch + ' etärepossa ' + far }] : []),
        { key: 'archive', on: !c.body.some((m) => m.batch?.applied), label: 'Siirrä keskustelu arkistoon' },
      ]
      if (a.confirm === undefined) return { files, copies: madeCopies(c).filter((dir) => copyThere(dir)).length, ...fateOf(p, c, false), options, token }
      ensure(a.confirm === token, 'Muutosjoukot muuttuivat. Katso ne uudelleen.')
      ensure((a.remote === undefined || typeof a.remote === 'boolean') && (a.archive === undefined || typeof a.archive === 'boolean'), 'Tuntematon valinta.')
      ensure(!a.remote || options.some((o) => o.key === 'remote'), 'Etärepon haaraa ei voi poistaa: haaraa ei ole pushattu tai projektilla ei ole push-lupaa.')
      // The remote first, while the local branch still says what was pushed. What it answers is told in the conversation.
      let told = ''
      if (a.remote) {
        const r = vcs.retract(p.root, far, branch)
        told = r?.removed ? ' Haara ' + branch + ' poistettiin etärepossa ' + far + (r.closed ? ', ja sen pull request suljettiin.' : '.') : ' Haaraa ' + branch + ' ei voitu poistaa etärepossa ' + far + ': ' + (r?.note || 'tuntematon syy') + ' Sulje pull request ja poista haara itse.'
      }
      db.amend(p, c.id, (now) => {
        for (const m of now.body) if (m.batch && !m.batch.applied && !m.superseded) Object.assign(m, { superseded: true, discarded: true })
        now.body.push({ role: 'note', model: 'manual', at: Date.now(), text: 'Hylkäsit muutoksen: ' + files.length + (files.length === 1 ? ' tiedosto' : ' tiedostoa') + '. Päähaaraan ei yhdistetty mitään, ja keskustelu jäi talteen.' + told + (a.archive ? ' Keskustelu siirrettiin arkistoon.' : '') })
        if (a.archive) now.archived = 1
      })
      clearCopies(p, db.get(p, c.id))
      try {
        vcs?.drop?.(p.root, reviewBranch(c))
      } catch {}
      return publicChat(db.get(p, c.id))
    }
    if (a.op === 'land') {
      // One review of the result: every open change set of the conversation is tested and saved in
      // order, the tests are linked by their names, and the task is closed if the evidence allows.
      // Nothing is skipped: each step is the same command with the same gates as when run one by one,
      // and the first step that does not pass stops the rest.
      const start = upgrade(p, db.get(p, a.id))
      const open = start.body.map((m, index) => ({ m, index })).filter(({ m }) => m.batch && !m.batch.applied && !m.superseded)
      ensure(open.length, 'Keskustelussa ei ole avoimia muutosjoukkoja.')
      const { t, decision } = judge(p)
      // What the project would hold with every open change set saved, to show the links before deciding.
      const data = contents(p)
      for (const { m } of open)
        for (const f of materialize(p, m.batch))
          if (f.asset) continue
          else if (f.removed) data.delete(f.name)
          else data.set(f.name, Buffer.from(f.after))
      const links = linksByName(stateOf(data), decision).map(({ ref, check }) => ({ ref, check }))
      // Tests for behaviour that already works cannot fail first. They are saved only when the person
      // says that is what they are, and never together with a change of the implementation.
      const proof = a.proof === true
      ensure(a.proof === undefined || proof, 'Tuntematon valinta.')
      ensure(!proof || open.every(({ m }) => m.batch.accept), 'Todistavina yhdistetään vain testejä. Tässä on myös toteutuksen muutos.')
      // The draft requirement that goes into the register with this save, as the person last saw it.
      const draft = open.map(({ m }) => m.draft).find(Boolean)
      const token = sum([...(draft ? [draft] : []), open.map(({ m }) => m.batch.id), links, snapshot(p).digest, t.rev || 0, proof])
      const seen = { ...(draft ? { draft: { by: draft.by, text: draft.text, criteria: draft.criteria.map((k) => k.text) } } : {}), batches: open.map(({ m, index }) => ({ index, accept: m.batch.accept || null, files: m.batch.changes.map((f) => f.name) })), links, scope: scopeOf(start) || null, token }
      if (a.confirm === undefined) return seen
      ensure(a.confirm === token, 'Muutosjoukot tai projekti muuttuivat. Katso ne uudelleen.')
      const out = { applied: [], linked: 0, closed: false, steps: 0 }
      let c = start
      const call = async (op, extra = {}) => {
        out.steps++
        return action({ v: protocol, op, project: p.id, id: c.id, rev: c.rev, ...extra })
      }
      // The branch already at the remote, seen while the local one still says what was pushed.
      const far = vcs?.retract && policyOf(p).push ? farOf(p, start) : undefined,
        pushed = reviewBranch(start)
      try {
        for (const { index } of open) {
          c = await call('verify', { index, ...(proof ? { proof } : {}) })
          const r = c.body[index].report
          // A project without a single test cannot show anything to work. The stop says how to go on.
          // The ways on are named as steps, so that an interface offers them and nobody types the request by hand.
          const worker = operations.includes('delegate') && open.some(({ m }) => m.copy)
          const ways = (label, text, more = []) => [...(worker ? [{ do: 'comment', label, text }] : []), ...more]
          if (r.missing) out.ways = ways('Pyydä agentilta testi', 'Projektissa ei ole yhtään ajettavaa testiä, joten tätä muutosta ei voi yhdistää päähaaraan. Lisää tälle muutokselle ajettava testi uuteen testitiedostoon ja nimeä tiedosto fxtive.tests.json-tiedoston node-listaan. Testin pitää epäonnistua ilman tätä muutosta ja mennä läpi sen kanssa. Älä muuta muuta.', [{ do: 'discard', label: 'Hylkää muutos' }])
          ensure(!r.missing, 'Projektissa ei ole yhtään ajettavaa testiä, joten muutosta ei voi osoittaa toimivaksi eikä yhdistää päähaaraan. Pyydä tässä keskustelussa testi tälle muutokselle: agentti lisää sen samaan muutokseen, ja yhdistäminen onnistuu sen jälkeen.')
          const failed = r.stages.filter((x) => !x.ok).map((x) => x.name)
          const proving = failed.includes(redStage) && open.every(({ m }) => m.batch.accept)
          if (!r.ok) out.ways = ways('Pyydä agenttia korjaamaan', 'Yhdistäminen pysähtyi, koska testit eivät menneet läpi: ' + (failed.join(', ') || 'ei tulosta') + '. Korjaa muutos niin, että projektin testit menevät läpi. Älä heikennä olemassa olevia testejä.', [...(proving ? [{ do: 'proof', label: 'Yhdistä todistavina testeinä' }] : []), { do: 'discard', label: 'Hylkää muutos' }])
          ensure(r.ok, 'Testit eivät menneet läpi: ' + (failed.join(', ') || 'ei tulosta') + (failed.includes(redStage) && open.every(({ m }) => m.batch.accept) ? '. Jos testit osoittavat käytöstä, joka toimii jo, yhdistä ne todistavina testeinä.' : ''))
          c = await call('apply', { index, digest: c.body[index].batch.id })
          out.applied.push(index)
        }
        if (draft) {
          // Written as a draft under an identifier given here. Nothing is approved: it enters the
          // accepted baseline only by the person's own separate decision.
          const raw = rawRegister(p)
          const id = amend(raw, { op: 'add', text: draft.text, criteria: draft.criteria.map((k) => k.text) }, takenOf(p, look(p).t))
          // A link is made only to a test that is there now, by its exact name.
          const tests = stateOf(contents(p)).tests,
            missing = []
          let linked = 0
          for (const [i, k] of draft.criteria.entries())
            for (const ref of k.checks) {
              const [file, name] = [ref.slice(0, ref.indexOf('#')), ref.slice(ref.indexOf('#') + 1)]
              if (!(tests[file]?.cases || []).some((x) => x.name === name)) missing.push(ref)
              else linked += Boolean(amend(raw, { op: 'link', ref: id + '/C-' + (i + 1), check: ref }))
            }
          // Who worded it stays with the text: the worker, or the worker and the person.
          raw.requirements.find((r) => r.id === id).author = draft.by
          saveRegister(p, raw)
          out.drafted = { id, linked, missing }
        }
        if (links.length) {
          const offer = await call('propose', { auto: 'links', scope: false })
          // What is linked is exactly what was shown before the decision.
          ensure(JSON.stringify(offer.items.map((i) => ({ ref: i.target, check: i.check }))) === JSON.stringify(links) && offer.selected.length === links.length, 'Testien linkit poikkeavat näytetystä. Tarkista ne: /req autolink')
          out.linked = (await call('propose', { auto: 'links', scope: false, confirm: offer.token })).made.length
        }
        // A task closes when every one of its criteria is proven. Until then it stays open, and how much is left is said as a number too.
        const left = seen.scope ? judge(p, { scope: seen.scope }).decision.criteria.filter((x) => seen.scope.includes(x.ref) && !(x.intent === 'accepted' && x.accepted.verification === 'passed')).length : 0
        if (left) out.remaining = left
        if (seen.scope) {
          c = await call('done')
          out.closed = true
        }
      } catch (e) {
        out.stopped = e.message
      }
      // What was saved becomes one local commit when the project is a Git repository. Only the files of
      // this save are taken, and a commit that git refuses does not undo the save.
      if (vcs && out.applied.length) {
        const landed = open.filter(({ index }) => out.applied.includes(index))
        const ids = [...new Set([...(seen.scope || []), ...landed.flatMap(({ m }) => m.batch.accept || [])].map((r) => r.split('/')[0]))].sort()
        const made = vcs.commit(p.root, [...new Set([...landed.flatMap(({ m }) => m.batch.changes.map((f) => f.name)), registerName, configName])], (c.title || 'Fxtive-muutos').split('\n')[0].slice(0, 72) + '\n\n' + (ids.length ? 'Vaatimukset: ' + ids.join(', ') + '\n' : '') + 'Yhdistetty Fxtivellä: ' + landed.length + (landed.length === 1 ? ' muutosjoukko' : ' muutosjoukkoa'))
        if (made) out.commit = made
        // What was shown for review is now in the main line as one commit, so its branch has done its work.
        if (out.applied.length === open.length) vcs.drop?.(p.root, reviewBranch(start))
      }
      // One change, one approval: saved here, its pull request has nothing left to decide. It is closed
      // with a word on why, and the branch is removed at the remote.
      if (far && !out.stopped && out.applied.length === open.length) {
        try {
          const r = vcs.retract(p.root, far, pushed, {}, 'Yhdistetty Fxtivessä päähaaraan' + (out.commit?.id ? ' commitina ' + out.commit.id : '') + '. Sama muutos on nyt päähaarassa, joten tämä pull request suljettiin.')
          out.retracted = { branch: pushed, remote: far, closed: Boolean(r?.closed), removed: Boolean(r?.removed), ...(r?.note ? { note: r.note } : {}) }
        } catch (e) {
          out.retracted = { branch: pushed, remote: far, closed: false, removed: false, note: e.message }
        }
      }
      // Everything the worker made is now in the project, so the copy beside it has done its work.
      if (!out.stopped && out.applied.length === open.length) {
        const cleared = clearCopies(p, db.get(p, start.id))
        if (cleared) out.cleared = cleared
      }
      // Work that continued on top of another conversation's change has saved that change too. The
      // other proposal is settled, but only if it is still exactly what was taken along.
      if (out.applied.length === open.length && !out.stopped) {
        const here = db.get(p, start.id),
          absorbed = []
        const nameOf = (x) => shownTitle(x.title, x.body[0]?.role === 'user' ? x.body[0].text : undefined)
        for (const w of new Map(here.body.filter((m) => m.work?.onto).map((m) => [m.work.onto.chat, m.work.onto])).values()) {
          let other
          try {
            other = db.get(p, w.chat)
          } catch {
            continue
          }
          const still = other.body.filter((m) => m.batch && !m.batch.applied && !m.superseded)
          if (!still.length || !still.every((m) => w.batches.includes(m.batch.id))) continue
          db.amend(p, other.id, (now) => {
            for (const m of now.body) if (m.batch && !m.batch.applied && w.batches.includes(m.batch.id)) m.superseded = true
            now.body.push({ role: 'note', model: 'manual', at: Date.now(), text: 'Tämä muutos yhdistettiin keskustelusta "' + nameOf(here) + '", joka jatkoi sen päältä. Täällä ei ole enää yhdistettävää.' })
          })
          clearCopies(p, other)
          try {
            vcs?.drop?.(p.root, reviewBranch(other))
          } catch {}
          absorbed.push(nameOf(other))
        }
        if (absorbed.length) out.absorbed = absorbed
      }
      // The decision of the task is never shown without the decision of the whole project beside it.
      if (proof && out.applied.length) out.advice = 'Todistava testi meni läpi heti, joten se ei ole vielä näyttänyt huomaavansa virhettä. Aja rikkomiskoe testattavalle tiedostolle.'
      return { ...out, ...report(p, seen.scope || undefined), project: 'Koko projekti: ' + report(p).lines[0] }
    }
    if (a.op === 'approve') {
      // Two steps: see the exact differences, then confirm that same set with a reason.
      const m = a.index !== undefined ? upgrade(p, db.get(p, a.id)).body[a.index] : undefined
      ensure(a.index === undefined || (m?.batch && !m.batch.applied && !m.superseded), 'Ehdotus ei ole aktiivinen.')
      const { t, candidate, decision } = judge(p, { batch: m?.batch })
      ensure(t.baseline, 'Vahvista ensin lähtötaso komennolla /req baseline.')
      const ids = a.ids || []
      ensure(Array.isArray(ids) && ids.length <= 20 && ids.every((id) => typeof id === 'string'))
      // An approved change that was written but never taken into the baseline, for example because
      // the program stopped in between, is taken in now. It was approved exactly as it is.
      if (!m && fold(t.baseline, candidate, t.approvals).used.length) {
        advance(t, candidate)
        trust.save(p, t)
      }
      const now = items(candidate, guardsOf(t.baseline))
      const pending = decision.findings
        .filter((f) => f.key && (!ids.length || ids.some((id) => f.target === id || f.target.startsWith(id + '/') || f.key === id)))
        .map(({ code, target, message, key, from, to }) => ({
          code,
          target,
          message,
          key,
          from,
          to,
          before: t.baseline.items[key]?.text,
          after: now[key]?.text,
        }))
      const token = sum(pending.map((f) => [f.key, f.from, f.to]))
      if (a.confirm === undefined) return { pending, token }
      ensure(pending.length, 'Ei hyväksyttävää.')
      ensure(a.confirm === token, 'Hyväksyttävä muutos vaihtui. Katso se uudelleen.')
      const reason = short(a.reason, 500, 'Kirjoita perustelu.')
      for (const f of pending) t.approvals.push({ key: f.key, from: f.from, to: f.to, reason })
      // An approval of a proposal waits until the proposal is applied. Others take effect now.
      if (!m) advance(t, candidate)
      trust.save(p, t)
      return { approved: pending.length, ...(m ? {} : report(p)) }
    }
    if (a.op === 'baseline') {
      const { t, candidate, decision } = judge(p)
      ensure(!t.baseline, 'Lähtötaso on jo vahvistettu. Muutokset hyväksytään komennolla /req approve.')
      const problems = decision.findings.filter((f) => ['DUP-ID', 'BAD-ENTRY', 'BAD-CHECK', 'BROKEN-REF', 'ID-REUSED'].includes(f.code))
      // Observed behaviour is listed but not confirmed here. It is accepted later, one requirement at a time.
      const watched = new Set(candidate.register.requirements.filter((r) => r.kind === 'observed').map((r) => r.id))
      const mine = decision.criteria.filter((c) => !watched.has(c.requirement))
      const summary = {
        requirements: candidate.register.requirements.length - watched.size,
        criteria: mine.length,
        protected: mine.filter((c) => inForce(c).protected).length,
        observed: watched.size,
        tests: candidate.profile.node,
        unmapped: decision.unmapped,
        problems,
        token: candidate.content,
      }
      if (a.confirm === undefined) return summary
      ensure(!problems.length, 'Korjaa ensin rekisterin virheet: ' + problems.map((f) => f.code + ' ' + f.target).join(', '))
      ensure(a.confirm === candidate.content, 'Projekti muuttui. Katso yhteenveto uudelleen.')
      advance(t, candidate, a.reason ? short(a.reason, 500) : '')
      trust.save(p, t)
      return report(p)
    }
    if (a.op === 'probe' && a.auto !== undefined) {
      // Many small breaks of one source file, each on a private copy with the whole test selection.
      // No model takes part and the project is not changed. The answer is how many the tests noticed.
      const max = a.max ?? 12
      ensure(a.auto === true && Number.isInteger(max) && max >= 1 && max <= 30, 'Rikkomuksia ajetaan 1–30 kerrallaan.')
      const named = a.file !== undefined
      ensure(named || (Number.isInteger(a.next) && a.next >= 1 && a.next <= 10), 'Tiedostoja kokeillaan 1–10 kerrallaan.')
      if (named) ensure(typeof a.file === 'string' && sweepable.test(a.file) && !profile(p).locked.includes(a.file), 'Rikkomiskoe tehdään toteutustiedostolle, ei testille, rekisterille eikä dokumentille.')
      // Without a name the run takes the files whose tests have never been tried against their present content.
      const files = named ? [a.file] : unswept(p).slice(0, a.next)
      const state = () => ({ pending: unswept(p).length, unnoticed: sweepsOf(p).reduce((n, x) => n + (x.current ? x.total - x.killed : 0), 0) })
      if (!files.length) return { sweeps: [], ...state(), ...report(p), lines: ['Jokaisella rikottavalla toteutustiedostolla on rikkomiskoe nykyisestä sisällöstä.'] }
      if (named) ensure(mutants(read(p, a.file).text, max).length, 'Tiedostosta ' + a.file + ' ei löytynyt rikottavaa kohtaa.')
      const clean = await verify(p, null, allowNode, undefined, undefined, tolerated(p), allowPython)
      ensure(!clean.missing && clean.stages.length && clean.stages.every((x) => x.ok), 'Testit eivät mene läpi ennen rikkomista, joten koe ei kertoisi mitään. Aja /verify.')
      const sweeps = [],
        lines = []
      for (const file of files) {
        const src = read(p, file)
        const breaks = mutants(src.text, max)
        const survived = [],
          reacted = new Set()
        for (const m of breaks) {
          const broken = batch('~~~fxtive\n' + JSON.stringify({ file, before: m.before, after: m.after }) + '\n~~~', [src], p, profile(p).locked)
          const result = await verify(p, broken, allowNode, undefined, undefined, [], allowPython)
          const failed = (result.results || []).filter((r) => r.state === 'fail').map((r) => r.ref)
          failed.forEach((ref) => reacted.add(ref))
          // A break that stops the tests from running at all was noticed too.
          if (!failed.length && result.stages.every((x) => x.ok)) survived.push({ line: m.line, kind: m.kind, after: m.after.trim().slice(0, 200) })
        }
        const sweep = { file, source: src.digest, at: Date.now(), total: breaks.length, killed: breaks.length - survived.length, survived }
        const now = items(judge(p).candidate)
        const rows = [...reacted].filter((ref) => now['test:' + ref]).map((ref) => ({ check: ref, test: now['test:' + ref].digest, file, source: src.digest, state: 'killed' }))
        trust.update(p, (t) => {
          t.sweeps = Object.fromEntries([...Object.entries(t.sweeps || {}).filter(([name]) => name !== file), [file, sweep]].slice(-200))
          t.probes = [...t.probes.filter((x) => !rows.some((r) => r.check === x.check)), ...rows].slice(-500)
        })
        sweeps.push(sweep)
        lines.push('Rikkomiskoe ' + file + ': testit huomasivat ' + sweep.killed + '/' + sweep.total + ' rikkomusta.', ...(survived.length ? ['Näitä mikään testi ei huomannut:'] : []), ...survived.map((x) => '  rivi ' + x.line + ' · ' + x.kind + ' · ' + x.after))
      }
      return named ? { sweep: sweeps[0], ...report(p), lines } : { sweeps, ...state(), ...report(p), lines }
    }
    if (a.op === 'probe') {
      // Negative control: break one place on a private copy and see whether the linked tests notice.
      const { t, candidate, decision } = judge(p)
      const c = decision.criteria.find((x) => x.ref === a.ref)
      const linked = (c ? inForce(c).checks : []).filter((k) => k.kind === 'test')
      ensure(linked.length, 'Kriteerillä ei ole linkitettyä testiä.')
      const src = read(p, a.file)
      const broken = batch('~~~fxtive\n' + JSON.stringify({ file: a.file, before: a.before, after: a.after }) + '\n~~~', [src], p, profile(p).locked)
      const result = await verify(p, broken, allowNode, undefined, undefined, [], allowPython)
      const now = items(candidate)
      const rows = linked.map((k) => ({
        check: k.ref,
        test: now['test:' + k.ref].digest,
        file: a.file,
        source: src.digest,
        state: result.results.some((r) => r.ref === k.ref && r.state === 'fail') ? 'killed' : 'survived',
      }))
      t.probes = [...t.probes.filter((x) => !rows.some((r) => r.check === x.check)), ...rows].slice(-500)
      trust.save(p, t)
      return { probes: rows, ...report(p) }
    }
    if (a.op === 'manual') {
      // A person states the result for this exact content. A file such as a screenshot is not a result.
      const { t, candidate, decision } = judge(p)
      const c = decision.criteria.find((x) => x.ref === a.ref)
      const mine = (c ? inForce(c).checks : []).filter((k) => k.kind === 'manual' && (a.check === undefined || k.ref === a.check))
      ensure(mine.length === 1, 'Kriteerillä pitää olla yksi nimetty manual:-tarkistus.')
      ensure(['pass', 'fail'].includes(a.result), 'Tulos on pass tai fail.')
      // The result is given for the version in force and for no other.
      const row = { ref: c.ref, check: mine[0].ref, content: candidate.content, exec: candidate.exec, criterion: inForce(c).digest, by: operator, result: a.result, note: a.note ? short(a.note, 500) : '' }
      t.manual = [...t.manual.filter((x) => !(x.ref === row.ref && x.check === row.check && x.exec === row.exec)), row].slice(-500)
      trust.save(p, t)
      return report(p)
    }
    if (a.op === 'covers') {
      // A person states that an unchanged test shows the changed text. It is neither a result nor adequacy.
      const { t, candidate, decision } = judge(p)
      const c = decision.criteria.find((x) => x.ref === a.ref)
      ensure(c, 'Tuntematon kriteeri: ' + a.ref)
      const v = c.accepted && c.proposed && c.proposed.text !== c.accepted.text ? c.proposed : inForce(c)
      const open = v.checks.filter((k) => k.coverage === 'unassessed' && (a.check === undefined || k.ref === a.check))
      ensure(open.length, 'Kriteerillä ei ole testiä, jonka kattavuus odottaa arviota.')
      const reason = short(a.reason, 500, 'Kirjoita perustelu: miksi sama testi osoittaa uuden tekstin.')
      const rows = open.map((k) => ({ ref: c.ref, check: k.ref, text: sum(v.text), test: k.digest, by: operator, reason }))
      t.covers = [...(t.covers || []), ...rows].slice(-500)
      trust.save(p, t)
      return { attested: rows.map((x) => x.check), ...report(p) }
    }
    if (a.op === 'status') {
      return {
        ...overview(p),
        last: recent(p),
        // The same decision the apply gate and /req use, in brief.
        trace: (() => {
          try {
            const { decision, trust: basis, next, findings } = report(p)
            return { decision, trust: basis, next, open: findings.filter((f) => f.level !== 'info').length }
          } catch (e) {
            return { error: e.message }
          }
        })(),
      }
    }
    if (a.op === 'plan') {
      // What the project can do, what is planned and what the person picked to do next. A change here
      // arranges the person's own notes: it writes nothing to the project and approves, protects,
      // verifies and starts nothing.
      let plan = plans.load(p)
      let seen = { requirements: [], criteria: [], findings: [] }
      try {
        seen = report(p)
      } catch {}
      if (a.change !== undefined) {
        ensure(Number.isSafeInteger(a.rev), 'Muutos tarvitsee näkymän version, jolle se tehtiin.')
        // A new reference is made only to a requirement that is in the register now. An old one that broke stays visible and removable.
        const named = [a.change?.do === 'link' && a.change.requirement, a.change?.do === 'next-add' && String(a.change.ref).startsWith('requirement:') && String(a.change.ref).slice(12), ...(a.change?.do === 'idea-became' && Array.isArray(a.change.requirements) ? a.change.requirements : [])].filter(Boolean)
        for (const id of named) ensure(seen.requirements.some((r) => r.id === id), 'Vaatimusta ei ole rekisterissä: ' + id)
        const made = a.change?.do === 'idea' && a.id ? { ...a.change, source: { kind: 'person', chat: a.id } } : a.change
        plan = plans.apply(p, a.rev, (now) => changePlan(now, made, Date.now()))
      }
      const start = await action({ v: protocol, op: 'home', project: p.id })
      const facts = {
        requirements: seen.requirements.map((r) => ({ id: r.id, intent: r.intent, text: (r.accepted || r.proposed).text, depends: (r.accepted || r.proposed).depends, author: (r.accepted || r.proposed).author })),
        criteria: seen.criteria.map((c) => {
          const now = c.accepted || c.proposed
          return { ref: c.ref, requirement: c.requirement, intent: c.intent, accepted: Boolean(c.accepted), pending: Boolean(c.accepted && c.proposed), text: now.text, verification: now.verification, because: now.checks.find((k) => k.state !== 'passed')?.because }
        }),
        findings: seen.findings.map((f) => ({ level: f.level, code: f.code, about: f.target, message: f.message })),
        tasks: start.tasks,
        // The start view's own next step, when it is a decision that waits and not just the open invitation to write.
        step: ['land', 'proposal', 'approve', 'baseline', 'work'].includes(start.next?.action?.do) ? start.next : undefined,
      }
      const shown = planView(plan, facts, { open: typeof a.open === 'string' ? a.open : undefined, find: typeof a.find === 'string' ? a.find : undefined })
      return { ...shown, name: p.name, lines: planLines(shown, p.name) }
    }
    if (a.op === 'home') {
      // Where the project stands and the one thing to do next. Read only, and no model is asked.
      let readme = '',
        seen = {}
      try {
        readme = read(p, 'README.md').text
      } catch {}
      try {
        seen = report(p)
      } catch {}
      const chats = db
        ? db
            .list(p)
            .filter((c) => !c.archived)
            .slice(0, 30)
            .map((c) => ({ id: c.id, title: c.title, body: settle(p, db.get(p, c.id)).body, busy: running.has(c.id) }))
        : []
      const providers = [...new Set(models.map(providerOf).filter(Boolean))]
      return home({
        name: p.name,
        readme,
        criteria: seen.criteria,
        findings: seen.findings,
        trust: seen.trust,
        last: recent(p),
        chats,
        usage: meter ? providers.map((x) => usageState(meter.read(), x, limits[x], Date.now())) : [],
        can: { accept: operations.includes('baseline'), delegate: operations.includes('delegate') },
        // Test files by their names, for a project that has no requirements yet. Looking is cheap; /req adopt reads them.
        adoptable: seen.criteria?.length ? 0 : list(p).files.filter(likelyTest).length,
        // An older figure is shown with its date, so it is not taken for today's.
        clock: (at) => (Date.now() - at > 20 * 3600000 ? new Date(at).toLocaleDateString('fi-FI') + ' ' : '') + 'klo ' + clock(at),
        sweeps: sweepsOf(p),
        unswept: sweepsOf(p).length ? unswept(p).length : 0,
      })
    }
    if (a.op === 'series') {
      // The tasks that wait for work are given to the worker one after another on one start the
      // person confirms. Each is the same agent work as when started alone: its result waits as a
      // proposal in its own conversation, and nothing here verifies, saves or approves anything.
      const waits = async () =>
        (await action({ v: protocol, op: 'home', project: p.id })).waiting
          .filter((w) => w.action.do === 'work')
          .map((w) => ({ chat: w.action.chat, title: w.title, ids: [...new Set(w.action.criteria.map((r) => r.split('/')[0]))], later: w.action.later || 0 }))
          // A queue: the task that has waited longest is taken first.
          .reverse()
      const view = async () => {
        const queue = await waits(),
          st = series.get(p.id)
        return { queue, token: sum(queue.map((q) => [q.chat, q.ids])), cap: 10, ...(st ? { run: { active: st.active, at: st.at, max: st.max, current: st.current, done: st.done, stopped: st.stopped } } : {}) }
      }
      const st = series.get(p.id)
      if (a.stop === true) {
        // A stop ends the task that runs, which brings nothing in, and nothing more is started.
        if (st?.active) {
          st.halt = true
          running.get(st.current)?.abort()
        }
        return view()
      }
      if (a.confirm === undefined && a.model === undefined) return view()
      ensure(models.includes(a.model) && /^vm-/.test(a.model), 'Agenttityö tehdään vain virtuaalikoneessa. Käynnistä valinnalla --vm.')
      const max = a.max ?? 10
      ensure(Number.isInteger(max) && max >= 1 && max <= 10, 'Yhdellä käynnistyksellä ajetaan enintään 10 tehtävää.')
      ensure(!st?.active, 'Ajo on jo käynnissä.')
      ensure(a.confirm === (await view()).token, 'Tehtävälista muuttui. Katso se uudelleen.')
      const now = { active: true, at: Date.now(), max, current: null, done: [], stopped: '', halt: false }
      series.set(p.id, now)
      const pct = (x) => Math.round(x * 100) + ' %'
      const loop = async () => {
        try {
          for (;;) {
            if (now.halt || closed) {
              now.stopped = 'Pysäytit ajon.'
              break
            }
            if (now.done.length >= max) {
              now.stopped = 'Katto täyttyi: ' + max + (max === 1 ? ' tehtävä.' : ' tehtävää.')
              break
            }
            // The provider's own latest figures decide before every task. They are only as new as
            // the last call that reported them.
            const told = meter ? usageState(meter.read(), 'claude', limits.claude, Date.now()) : undefined
            if (told?.state === 'over') {
              now.stopped = 'Tilauksen claude raja on täynnä.'
              break
            }
            if ((told?.reported?.five ?? 0) >= 0.8) {
              now.stopped = 'Tilauksen viiden tunnin rajasta on käytetty ' + pct(told.reported.five) + '. Uutta tehtävää ei aloiteta.'
              break
            }
            if ((told?.reported?.week ?? 0) >= 0.9) {
              now.stopped = 'Tilauksen viikon rajasta on käytetty ' + pct(told.reported.week) + '. Uutta tehtävää ei aloiteta.'
              break
            }
            const next = (await waits())[0]
            if (!next) {
              now.stopped = now.done.length ? 'Kaikki odottavat tehtävät on annettu.' : 'Odottavia tehtäviä ei ole.'
              break
            }
            now.current = next.chat
            const before = db.get(p, next.chat)
            let note = ''
            try {
              const chat = await action({ v: protocol, op: 'delegate', project: p.id, id: next.chat, rev: before.rev, model: a.model, changes: next.ids, text: 'Toteuta hyväksytyt vaatimukset ' + next.ids.join(', ') + '.', dir: p.root.replace(/[\\/]+$/, '') + '-tyo-' + Date.now().toString(36) + '-' + (now.done.length + 1) })
              const fresh = chat.body.slice(before.body.length)
              const bad = fresh.find((m) => m.role === 'error' || (m.model === 'työkopio' && !m.batch) || m.partial)
              note = bad ? bad.text.split('\n').at(bad.partial ? -1 : 0) : fresh.some((m) => m.batch) ? '' : 'Tekijä ei muuttanut mitään.'
            } catch (e) {
              note = e.message
            }
            now.current = null
            now.done.push({ chat: next.chat, title: next.title, ids: next.ids, ok: !note, ...(note ? { note } : {}) })
            if (now.halt || closed) continue
            if (note) {
              now.stopped = 'Pysähtyi tehtävään ' + next.title + ': ' + note
              break
            }
          }
        } catch (e) {
          now.stopped = 'Ajo keskeytyi: ' + e.message
        } finally {
          now.current = null
          now.active = false
        }
      }
      if (waitForReply) await loop()
      else {
        const key = 'series ' + p.id
        pending.set(
          key,
          loop().finally(() => pending.delete(key)),
        )
      }
      return view()
    }
    if (a.op === 'list') return { chats: db ? db.list(p).map(({ first, ...c }) => ({ ...c, title: shownTitle(c.title, first) })) : [], ...list(p) }
    if (a.op === 'find') return db.search(p, a.query)
    if (a.op === 'read') {
      if (a.proposed !== true) return read(p, a.name)
      // The file as the open change of one conversation would leave it: what the person reviews, before it is saved.
      const open = db.get(p, a.id).body.filter((m) => m.batch && !m.batch.applied && !m.superseded)
      const text = open.length ? proposedOf(p, open).get(a.name) : undefined
      ensure(typeof text === 'string', 'Tiedosto ei ole tämän keskustelun avoimessa muutoksessa.')
      return { name: a.name, text, proposed: true }
    }
    if (a.op === 'flow') {
      // How work moves in this project's way of working, or in a named one: the states, the numbered steps and who takes each.
      ensure(a.mode === undefined || ['review', 'review+push', 'direct'].includes(a.mode), 'Tuntematon työtapa.')
      const made = flowFor(a.mode ?? modeOf(policyOf(p)))
      return { ...made, own: modeOf(policyOf(p)), lines: flowLines(made) }
    }
    if (a.op === 'tree') {
      // The files as folders, one level at a time. The rows are the same for every interface.
      ensure((a.dir === undefined || typeof a.dir === 'string') && (a.open === undefined || (Array.isArray(a.open) && a.open.length <= 200 && a.open.every((d) => typeof d === 'string'))), 'Virheellinen kansio.')
      const made = tree(list(p).files, { dir: a.dir, open: a.open })
      ensure(made.files || !made.dir, 'Kansiota ei ole tai siinä ei ole luettavia tiedostoja: ' + made.dir)
      return { ...made, lines: treeLines(made) }
    }
    if (a.op === 'import') {
      const data = a.data
      ensure(
        data?.format === 'fxtive-chat-v1' &&
          typeof data.title === 'string' &&
          data.title.length <= 100 &&
          Array.isArray(data.messages) &&
          data.messages.length <= 1000,
        'Tuntematon keskustelu',
      )
      const body = data.messages.map((m) => {
        ensure(
          ['assistant', 'user', 'note'].includes(m.role) &&
            typeof m.text === 'string' &&
            m.text.length <= 100000 &&
            Number.isSafeInteger(m.at),
          'Virheellinen viesti',
        )
        return { role: m.role, text: m.text, at: m.at, model: 'manual' }
      })
      return publicChat(db.create(p, data.title, body))
    }
    if (a.op === 'new') return publicChat(db.create(p, 'Uusi keskustelu'))
    if (a.op === 'workcopy') return workCopy(p, a.dir)
    if (a.op === 'worktree') return workTree(p, a.dir, a.branch)
    if (a.op === 'auth') {
      ensure(models.includes('fable'))
      return authenticate()
    }
    if (a.op === 'audit') {
      ensure(['plan', 'strict', 'sources'].includes(a.level))
      return audit(p, a.level)
    }
    let c = upgrade(p, db.get(p, a.id))
    if (a.op === 'get') {
      c = settle(p, c)
      // Agent work that no process holds any more, well past its limit: said once, never run again.
      const last = c.body.at(-1)
      const due = last?.work ? last.at + (last.work.minutes + 5) * 60000 : last?.waiting ? last.waiting + 10 * 60000 : 0
      if (due && !running.has(c.id) && Date.now() > due) {
        c.body.push({ role: 'error', model: 'manual', text: 'Agenttityö keskeytyi, koska Fxtive sammui tai käynnistyi uudelleen kesken työn. Työtä ei jatketa eikä uusita. Työkopiossa voi olla keskeneräisiä muutoksia.', at: Date.now() })
        db.save(c)
      }
      return publicChat(c)
    }
    if (a.op === 'stop') {
      running.get(c.id)?.abort()
      return { ok: true }
    }
    ensure(!running.has(c.id), 'Vastaus on kesken')
    ensure(c.rev === a.rev, 'Keskustelu muuttui. Lataa se uudelleen.')
    if (a.op === 'erase') {
      // A conversation goes for good, so what goes with it is shown first and exactly that is
      // confirmed. The project's files are not touched, and what was saved from it stays saved.
      const open = c.body.filter((m) => m.batch && !m.batch.applied && !m.superseded).length
      const token = sum([c.id, c.rev])
      if (a.confirm === undefined) return { title: c.title, messages: c.body.length, open, saved: c.body.filter((m) => m.batch?.applied).length, copies: madeCopies(c).filter(copyThere).length, ...fateOf(p, c, true), token }
      ensure(a.confirm === token, 'Keskustelu muuttui. Katso se uudelleen.')
      db.remove(p, c.id)
      // The copies made for its work go with it: what was not saved from them was shown as going.
      clearCopies(p, c)
      // Its review branch showed a proposal that no longer exists.
      if (open && vcs?.review)
        try {
          vcs.drop?.(p.root, reviewBranch(c))
        } catch {}
      return { removed: true }
    }
    if (a.op === 'quota') {
      ensure(Number.isInteger(a.amount) && a.amount >= 0 && a.amount <= 12)
      c.quota = used(c) + a.amount
    } else if (a.op === 'pin') {
      const m = c.body[a.index]
      ensure(m && ['assistant', 'note', 'user'].includes(m.role))
      m.pinned = !m.pinned
    } else if (a.op === 'rename') {
      ensure(typeof a.title === 'string' && a.title.trim() && a.title.length <= 100)
      c.title = a.title.trim()
    } else if (a.op === 'archive') c.archived = 1 - c.archived
    else if (a.op === 'fork') {
      ensure(Number.isInteger(a.index) && c.body[a.index])
      return publicChat(
        db.create(
          p,
          ('Haara · ' + c.title).slice(0, 100),
          c.body
            .slice(0, a.index + 1)
            .map(({ patch, batch, report, trail, done, ...m }) => ({ ...m, charged: false })),
        ),
      )
    } else if (a.op === 'verify') {
      const m = c.body[a.index]
      ensure(m?.batch && !m.batch.applied && !m.superseded, 'Ehdotus ei ole aktiivinen.')
      const controller = new AbortController()
      running.set(c.id, controller)
      try {
        ensure(a.proof === undefined || (a.proof === true && m.batch.accept), 'Tuntematon valinta.')
        m.report = await verify(p, a.proof ? { ...m.batch, proof: true } : m.batch, allowNode, controller.signal, undefined, tolerated(p), allowPython)
        if (a.proof) m.proof = true
        else delete m.proof
        m.report.stop = stopReason(m.report, m.trail)
        return publicChat(db.save(c))
      } finally {
        running.delete(c.id)
      }
    } else if (a.op === 'redraft') {
      // The person's wording of the draft requirement, or their choice not to record one.
      const m = c.body[a.index]
      ensure(m?.draft && m.batch && !m.batch.applied && !m.superseded, 'Viestissä ei ole luonnosvaatimusta.')
      if (a.drop === true) delete m.draft
      else {
        const texts = a.criteria === undefined ? m.draft.criteria.map((k) => k.text) : a.criteria
        ensure(Array.isArray(texts) && texts.length === m.draft.criteria.length, 'Kriteerejä on ' + m.draft.criteria.length + '. Muuta niiden tekstiä, älä määrää.')
        const next = { text: a.text === undefined ? m.draft.text : short(a.text, 2000, 'Kirjoita vaatimus yhdellä lauseella.'), criteria: m.draft.criteria.map((k, i) => ({ ...k, text: short(texts[i], 2000, 'Kirjoita kriteerin teksti.') })) }
        // A text the person changed is no longer the worker's alone.
        const same = next.text === m.draft.text && next.criteria.every((k, i) => k.text === m.draft.criteria[i].text)
        m.draft = { by: same ? m.draft.by : 'mixed', ...next }
      }
    } else if (a.op === 'scope') {
      // A task names the criteria it works on. The requirement outlives the task.
      ensure(Array.isArray(a.refs) && a.refs.length >= 1 && a.refs.length <= 20 && a.refs.every((r) => typeof r === 'string'))
      const all = judge(p).decision.criteria
      const refs = a.refs.flatMap((r) => {
        const hit = all.filter((x) => x.ref === r || x.requirement === r).map((x) => x.ref)
        ensure(hit.length, 'Tuntematon viite: ' + r)
        return hit
      })
      c.body.push({ role: 'note', model: 'manual', text: 'Tehtävän kriteerit: ' + refs.join(', '), at: Date.now(), scope: [...new Set(refs)] })
    } else if (a.op === 'done') {
      const scope = scopeOf(c)
      ensure(scope, 'Nimeä ensin tehtävän kriteerit: /req scope VIITE…')
      const { decision } = judge(p, { scope })
      const open = decision.findings.find((f) => ['block', 'review'].includes(f.level))
      ensure(!open, open && 'Tehtävää ei voi sulkea: ' + open.code + ' ' + open.target + ' · ' + open.message + ' → ' + open.next)
      const mine = decision.criteria.filter((x) => scope.includes(x.ref))
      ensure(
        mine.length === scope.length && mine.every((x) => x.intent === 'accepted' && x.accepted.verification === 'passed'),
        'Tehtävää ei voi sulkea: jokin kriteeri on hyväksymättä tai ilman läpäistyä näyttöä.',
      )
      c.body.push({
        role: 'note',
        model: 'manual',
        text: 'Tehtävä suljettu · ' + scope.join(', ') + ' · näyttö ' + decision.content.slice(0, 12),
        at: Date.now(),
        done: { content: decision.content, criteria: scope },
      })
    } else if (a.op === 'candidate') {
      ensure(!c.archived && typeof a.dir === 'string' && a.dir.length <= 4000)
      bring(p, c, a.dir, a.changes)
    } else if (a.op === 'delegate') {
      // The worker gets a fresh copy and a task. Whatever it leaves there is untrusted input.
      ensure(
        typeof a.model === 'string' && a.model.startsWith('vm-') && models.includes(a.model),
        'Agenttityö tehdään vain virtuaalikoneessa. Käynnistä valinnalla --vm.',
      )
      // A review round: the person's comments go to the worker in the copy that already holds its
      // earlier changes, and what comes back replaces the proposal that was under review.
      const revise = a.comments !== undefined
      const underReview = (chat) => chat.body.filter((m) => m.batch && !m.batch.applied && !m.superseded && m.model === 'työkopio')
      const prior = revise ? c.body.findLast((m) => m.work?.dir) : undefined
      if (revise) {
        const names = new Set(underReview(c).flatMap((m) => m.batch.changes.map((f) => f.name)))
        ensure(prior && names.size, 'Katselmoitavaa agentin muutosjoukkoa ei ole.')
        ensure(
          Array.isArray(a.comments) && a.comments.length >= 1 && a.comments.length <= 20 &&
            a.comments.every((k) => k && typeof k.text === 'string' && k.text.trim() && k.text.length <= 1000 && (k.file === undefined || names.has(k.file)) && (k.line === undefined || (k.file !== undefined && Number.isInteger(k.line) && k.line >= 1))),
          'Kommentteja 1–20, kukin enintään 1000 merkkiä, ja kommentoidun tiedoston pitää olla avoimessa muutosjoukossa.',
        )
      }
      const notes = revise ? 'Katselmoinnin kommentit:\n' + a.comments.map((k) => '- ' + (k.file ? k.file + (k.line ? ':' + k.line : '') + ' · ' : '') + k.text.trim()).join('\n') : ''
      // One plain comment stays in the conversation in the person's own words. Several, or one on a file, are shown as the list they are.
      const text = revise ? (a.comments.length === 1 && a.comments[0].file === undefined ? a.comments[0].text.trim() : notes) : a.text
      // Where a change is tried is Fxtive's to show, from the copy it made. A worker that guesses a folder or an address misleads.
      const tryout = ' Do not tell the person where or how to open the result: Fxtive shows them a link for trying a change before it is saved.'
      const origin = revise ? c.body.find((m) => m.work?.dir === prior.work.dir && !m.review) : undefined
      // The message as the task: the worker reads the project itself and decides whether it is a
      // question or a change. What was said before is given shortened, so that it can follow.
      const talk = a.talk === true
      ensure(a.talk === undefined || (typeof a.talk === 'boolean' && !(talk && (revise || (a.changes || []).length))), 'Tuntematon valinta.')
      // Work from a plain message starts from the saved state of the project. A change that waits
      // unsaved in another conversation would not be in it, and the two could not both be saved as
      // they are, so the person is told before anything starts and decides.
      ensure([undefined, true, false].includes(a.apart), 'Tuntematon valinta.')
      // Or the new work continues on top of one such change: its copy then starts from the project
      // as it would be with that change, and its own proposal holds both.
      ensure(a.onto === undefined || (typeof a.onto === 'string' && talk), 'Tuntematon valinta.')
      let onto
      if (a.onto !== undefined) {
        let other
        try {
          other = upgrade(p, db.get(p, a.onto))
        } catch {}
        const waits = other && other.id !== c.id && !other.archived && !running.has(other.id) ? other.body.filter((m) => m.batch && !m.batch.applied && !m.superseded && m.model === 'työkopio') : []
        ensure(waits.length && !other.body.some((m) => m.work?.changes?.length), 'Valitse keskustelu, jossa on yhdistämätön agentin muutos. Nimetyn vaatimuksen työtä jatketaan sen omassa keskustelussa.')
        onto = { chat: other.id, title: shownTitle(other.title, other.body[0]?.role === 'user' ? other.body[0].text : undefined), batches: waits.map((m) => m.batch.id), over: proposedOf(p, waits) }
      }
      if (talk && a.apart !== true && !onto) {
        const others = db.list(p).filter((x) => x.id !== c.id && !x.archived).map((x) => db.get(p, x.id)).filter((x) => x.body.some((m) => m.batch && !m.batch.applied && !m.superseded && m.model === 'työkopio'))
        const names = others.slice(0, 3).map((x) => '"' + shownTitle(x.title, x.body[0]?.role === 'user' ? x.body[0].text : undefined) + '"')
        ensure(!others.length, (others.length === 1 ? 'Keskustelussa ' + names[0] : 'Keskusteluissa ' + names.slice(0, -1).join(', ') + ' ja ' + names.at(-1) + (others.length > 3 ? ' (ja ' + (others.length - 3) + ' muussa)' : '')) + ' on yhdistämätön muutos. Uusi työ alkaisi päähaaran tilasta eikä näkisi sitä. Yhdistä tai hylkää se ensin, tai aloita silti erikseen.')
      }
      const before = talk
        ? c.body.filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim() && !m.batch).slice(-6).map((m) => (m.role === 'user' ? 'Person: ' : 'Assistant: ') + m.text.trim().replace(/\s+/g, ' ').slice(0, 600)).join('\n')
        : ''
      const order = talk
        ? 'The person wrote the message below in a conversation about this project. Read the files you need yourself. If it only asks or discusses, change no file and give the answer as your summary. If it asks for a change, make it here.' + tryout + (before ? '\n\nEarlier in the conversation:\n' + before : '') + '\n\nMessage:\n' + text
        : revise
        ? 'A reviewer read your earlier changes, which are already in this copy. Make the corrections the comments ask for and leave the rest as it is. Line numbers refer to the files as you left them. If a comment only asks something, change nothing and answer it in your summary.' + tryout + '\n' + notes + '\n\nOriginal task:\n' + (origin?.text || '')
        : text
      const { turns = 20, minutes = 15, changes = prior?.work.changes || [] } = a
      ensure(
        Number.isInteger(turns) && turns >= 1 && turns <= 40 && Number.isInteger(minutes) && minutes >= 1 && minutes <= 30,
        'Rajat: 1–40 vuoroa ja 1–30 minuuttia.',
      )
      ensure(
        !c.archived && typeof text === 'string' && text.trim() && text.length <= 8000,
        'Kirjoita tehtävä, enintään 8000 merkkiä.',
      )
      ensure(
        Array.isArray(changes) && changes.length <= 8 && changes.every((id) => /^[A-Z][A-Z0-9]*-\d+$/.test(id)),
        'Tarkista vaatimusten tunnisteet. Yhteen tehtävään mahtuu enintään 8 vaatimusta.',
      )
      ensure([undefined, true, false].includes(a.background) && [undefined, true, false].includes(a.resume) && [undefined, true, false].includes(a.over), 'Tuntematon valinta.')
      // A full subscription starts no agent work unless the person says so for this one start.
      const allowance = () => (meter ? usageState(meter.read(), 'claude', limits.claude, Date.now()) : undefined)
      ensure(allowance()?.state !== 'over' || a.over === true, 'Tilauksen claude raja on täynnä. Agenttityötä ei aloiteta ilman nimenomaista valintaasi.')
      room(c)
      // Without a named folder the copy goes beside the project.
      const made = revise ? { dir: prior.work.dir } : workCopy(p, a.dir ?? p.root.replace(/[\\/]+$/, '') + '-tyo-' + Date.now().toString(36), onto?.over)
      ensure(!revise || copyThere(made.dir), 'Työkopiota ei enää ole. Pyydä muutos uutena viestinä.')
      if (revise) project(made.dir)
      const frame = changes.length ? brief({ refs: changes, ...(({ t, candidate, decision }) => ({ decision, register: candidate.register, baseline: t.baseline }))(judge(p)) }) : null
      // Work on named requirements outside an open task is a task of its own: its criteria are those requirements'.
      if (changes.length && !openScope(c).length) {
        const named = judge(p).decision.criteria.filter((x) => changes.includes(x.requirement) && x.intent !== 'retired').map((x) => x.ref)
        if (named.length) c.body.push({ role: 'note', model: 'manual', text: 'Tehtävän kriteerit: ' + named.join(', '), at: Date.now(), scope: named })
      }
      // Named after its first message, like any conversation, so it can be found again.
      if (!c.body.length && c.title === 'Uusi keskustelu') c.title = text.trim().split('\n')[0].slice(0, 60)
      c.body.push({ role: 'user', text, model: a.model, at: Date.now(), files: [], charged: true, work: { dir: made.dir, turns, minutes, resume: a.resume === true, changes, ...(a.dir === undefined ? {} : { named: true }), ...(onto ? { onto: { chat: onto.chat, batches: onto.batches } } : {}) }, ...(revise ? { review: a.comments.map(({ file, line, text }) => ({ file, line, text: text.trim() })) } : {}) })
      if (onto) c.body.push({ role: 'note', model: 'manual', at: Date.now(), text: 'Tämä työ jatkaa keskustelun "' + onto.title + '" yhdistämättömän muutoksen päältä. Ehdotus sisältää myös sen muutokset: kun yhdistät tämän, ne yhdistyvät samalla.' })
      db.save(c)
      const controller = new AbortController()
      running.set(c.id, controller)
      // Everything the work leaves is added to the latest stored conversation, so a decision made
      // meanwhile in another window is kept.
      const add = (...rows) => db.amend(p, c.id, (now) => now.body.push(...rows.map((m) => ({ at: Date.now(), ...m }))))
      // The permission is read once, at the start. Nothing later can turn it on.
      const resume = a.resume === true
      const attempt = async (text) => {
        let end
        try {
          const result = await work(a.model.slice(3), taskFor(text, changes, frame?.text, assetCaps.file), made.dir, { turns, minutes }, controller.signal)
          end = { result, limited: !result.ok && isLimit(result.summary) }
        } catch (e) {
          end = { error: e, limited: isLimit(e.message) && !controller.signal.aborted }
        }
        try {
          meter?.add(end.limited ? { at: Date.now(), provider: 'claude', limited: true } : { at: Date.now(), provider: 'claude', in: 0, out: 0 })
        } catch {}
        return end
      }
      const job = async () => {
        try {
          let end = await attempt(order)
          // One continuation after the five-hour window resets, and only with the permission given
          // at the start. Every condition is checked again when the wait ends.
          if (end.limited && resume && !controller.signal.aborted) {
            // The reset time and the week's share come from the provider's own latest report. Without
            // them nothing is waited for: a guess would be a hidden retry.
            const told = () => meter?.read().findLast((e) => e.provider === 'claude' && e.reported)?.reported
            const week = () => (told()?.week?.resets > Date.now() ? told().week.used : 1)
            const at = told()?.five?.resets > Date.now() ? told().five.resets : 0,
              wait = at + 120000 - Date.now()
            // The words of a failed run are not proof of a spent window: the provider's report must
            // have shown the five-hour window nearly or fully used.
            const spent = (told()?.five?.used ?? 0) >= 0.8
            if (!at || !spent || week() >= 0.9 || wait > 5.5 * 3600000)
              add({ role: 'note', model: 'manual', text: 'Tilauksen raja täyttyi. Työtä ei jatketa itsestään: palvelun oma ilmoitus ei näytä viiden tunnin rajan täyttyneen, nollausaikaa ei ole tai viikon käyttöaste on vähintään 90 %.' })
            else {
              add({ role: 'note', model: 'manual', text: 'Tilauksen viiden tunnin raja täyttyi. Antamallasi luvalla työ jatkuu kerran samassa työkopiossa samoin rajoin noin kello ' + clock(at + 120000) + '. Pysäytä peruu jatkon.', waiting: at + 120000 })
              await sleep(wait, controller.signal)
              const chat = db.get(p, c.id)
              if (controller.signal.aborted) end = { error: Error('pysäytetty') }
              else if (told()?.five?.used >= 1 && told().five.resets > Date.now()) add({ role: 'note', model: 'manual', text: 'Jatko peruttu: palvelun uusin ilmoitus näyttää viiden tunnin rajan yhä täyttyneen.' })
              else if (week() >= 0.9) add({ role: 'note', model: 'manual', text: 'Jatko peruttu: viikon käyttöaste on noussut vähintään 90 %:iin.' })
              else if (used(chat) >= chat.quota) add({ role: 'note', model: 'manual', text: 'Jatko peruttu: keskustelun kutsuraja on täynnä.' })
              else {
                add({ role: 'user', model: a.model, text: 'Jatka keskeneräistä tehtävää (lupa annettu aloituksessa, raja nollautui).', files: [], charged: true, resumed: true, work: { dir: made.dir, turns, minutes, resume: false } })
                end = await attempt('Continue the unfinished task. The copy already holds your earlier changes: inspect them first and do not repeat finished work. Original task:\n' + order)
              }
            }
          }
          if (controller.signal.aborted) return add({ role: 'error', model: a.model, text: 'Agenttityö pysäytettiin. Mitään ei tuotu. Työkopio on kansiossa ' + made.dir })
          if (end.error) return add({ role: 'error', model: a.model, text: 'Agenttityö epäonnistui: ' + end.error.message + ' Työtä ei uusita automaattisesti. Työkopio on kansiossa ' + made.dir })
          const result = end.result
          const how = result.ok
            ? ''
            : result.stopped === 'time'
              ? '\n\nAikaraja täyttyi. Työkopiossa voi olla keskeneräisiä muutoksia.'
              : '\n\nTyö päättyi kesken (vuororaja tai virhe). Työkopiossa voi olla keskeneräisiä muutoksia.'
          let unchanged = false
          db.amend(p, c.id, (now) => {
            now.body.push({ role: 'assistant', model: a.model, text: (String(result.summary || '').trim() || 'Tekijä ei palauttanut yhteenvetoa.') + how, at: Date.now(), ...(result.ok ? {} : { partial: true }) })
            try {
              // A named requirement the worker never created opens nothing.
              const known = profile(project(made.dir)).requirements
              const old = revise ? underReview(now) : [],
                from = now.body.length
              bring(
                p,
                now,
                made.dir,
                changes.filter((id) => Object.hasOwn(known, id)),
              )
              if (revise) {
                // The new round is told as a difference to the one it replaces.
                const fresh = now.body.slice(from).filter((m) => m.batch)
                const before = new Map(old.flatMap((m) => m.batch.changes.map((f) => [f.name, f.result])))
                const after = new Map(fresh.flatMap((m) => m.batch.changes.map((f) => [f.name, f.result])))
                const changed = [...after].filter(([n, r]) => before.get(n) !== r).map(([n]) => n).sort()
                const dropped = [...before.keys()].filter((n) => !after.has(n)).sort()
                // A comment that was only answered changed nothing: the proposal under review stays
                // as it is, with what the person did to it, and is not shown a second time.
                if (!changed.length && !dropped.length) return now.body.splice(from)
                for (const m of old) m.superseded = true
                const n = now.body.filter((m) => m.review).length
                for (const m of fresh) m.round = { n, changed: m.batch.changes.map((f) => f.name).filter((x) => changed.includes(x)).sort() }
                const same = after.size - changed.length
                now.body.push({ role: 'note', model: 'manual', at: Date.now(), text: 'Katselmointikierros ' + n + ': ' + (changed.length ? 'muuttui ' + changed.join(', ') : 'tekijä ei muuttanut ehdotusta') + ' · ennallaan ' + same + (same === 1 ? ' tiedosto' : ' tiedostoa') + (dropped.length ? ' · pois jäi ' + dropped.join(', ') : '') + '.' })
              }
            } catch (e) {
              // A message that was only answered has nothing to bring, and that is no failure.
              unchanged = talk && e.message === 'Työkopio ei sisällä muutoksia.'
              if (!unchanged) now.body.push({ role: 'assistant', model: 'työkopio', text: 'Tuonti ei onnistunut: ' + e.message + ' Työkopio on kansiossa ' + made.dir, at: Date.now() })
            }
          })
          // An answer that changed nothing leaves no copy behind. A copy the person named is theirs.
          if (unchanged && a.dir === undefined && result.ok) dropCopy(p, made.dir)
          // Reviewed work: the proposal is on its branch as soon as it is there. A branch that cannot
          // be made is told, and the proposal stays as it is.
          if (vcs?.review && prefs && policyOf(p).mode === 'review' && db.get(p, c.id).body.some((m) => m.batch && !m.batch.applied && !m.superseded)) {
            let line
            try {
              line = (await action({ v: protocol, op: 'branch', project: p.id, id: c.id })).lines[0]
            } catch (e) {
              line = e.message === 'Projekti ei ole Git-repo.' ? '' : 'Katselmointihaaraa ei syntynyt: ' + e.message
            }
            // With the person's standing permission the branch goes to their remote at once, with its
            // pull request. Only this branch of Fxtive's own: any other push is looked at and confirmed.
            if (line && !line.startsWith('Katselmointihaaraa ei') && policyOf(p).push && vcs.outgoing && vcs.push) {
              try {
                // Nothing leaves before the proposal's tests have run here and passed, on the project as it is now.
                const why = await untested(p, c.id)
                ensure(!why, why + '. Pull request avataan, kun testit menevät läpi')
                const out = vcs.outgoing(p.root, reviewBranch(db.get(p, c.id)))
                ensure(out && !out.note, out?.note || 'Projekti ei ole Git-repo.')
                const sent = deliver(p, out, vcs.request ? db.get(p, c.id) : undefined)
                line += '\nPushattu ' + sent.remote + ' (' + sent.url + ')' + (sent.pr ? ' · PR ' + (sent.pr.existing ? 'on jo auki: ' : 'avattu: ') + sent.pr.url : sent.prNote ? ' · PR:ää ei avattu: ' + sent.prNote : '')
              } catch (e) {
                line += '\nHaaraa ei pushattu: ' + e.message
              }
            }
            if (line) db.amend(p, c.id, (now) => now.body.push({ role: 'note', model: 'manual', at: Date.now(), text: line }))
          }
        } finally {
          running.delete(c.id)
        }
      }
      // In the background the request returns at once and the conversation shows the work as running.
      if (a.background === true && !waitForReply) {
        pending.set(
          c.id,
          job()
            .catch(() => console.error('Agenttityön tallennus epäonnistui.'))
            .finally(() => pending.delete(c.id)),
        )
        return publicChat(c)
      }
      await job()
      return publicChat(upgrade(p, db.get(p, c.id)))
    } else if (a.op === 'apply' || a.op === 'undo') {
      const m = c.body[a.index],
        d = m?.batch,
        undo = a.op === 'undo'
      ensure(
        edit && d && !m.superseded && Boolean(d.applied) === undo && a.digest === d.id,
        'Väärä ehdotus tai kirjoitusoikeus puuttuu.',
      )
      if (!undo) canWrite(p, d, m.report, a.untested, allowNode)
      // The same decision as status. A change may not bring in a new deviation.
      if (!undo && trust) {
        const before = judge(p)
        if (before.t.baseline) {
          // Where requirements are kept, code changes for a requirement that a person has accepted.
          // The task names its criteria, or an imported change set names the requirement it is for.
          const scope = scopeOf(c) || [],
            named = c.body.flatMap((x) => x.batch?.accept || [])
          // Or the change carries its own draft requirement, which is written with the save and stays a draft.
          ensure(
            c.body.some((x) => x.draft && !x.superseded) ||
            before.decision.criteria.some((x) => (scope.includes(x.ref) || named.includes(x.requirement)) && x.accepted && x.intent !== 'retired'),
            'Koodimuutos tarvitsee hyväksytyn vaatimuksen. Kuvaa muutos ja hyväksy vaatimusehdotus, tai nimeä tehtävän kriteerit: /req scope VIITE',
          )
          const after = judge(p, { batch: d, run: evidenceOf(m.report) ?? null }).decision
          const bad = introduced(before.decision, after).filter((f) => !d.accept || !/^EVIDENCE|^NO-CHECK/.test(f.code))
          ensure(!bad.length, bad[0] && 'Vaatimusten tarkistus estää hyväksynnän: ' + bad[0].code + ' ' + bad[0].target + ' · ' + bad[0].message + ' → ' + bad[0].next)
        }
      }
      const ready = materialize(p, d, undo)
      if (!undo) ready.forEach((f, i) => (d.changes[i].old = f.old))
      db.save(c)
      commitBatch(p, d, undo)
      d.applied = !undo
      if (trust) {
        const { t, candidate } = look(p)
        if (t.baseline) advance(t, candidate)
        const proof = undo ? null : evidenceOf(m.report)
        if (proof?.exec === candidate.exec) t.run = proof
        trust.save(p, t)
      }
    } else if (a.op === 'preview' || a.op === 'send') {
      ensure(models.includes(a.model) && !c.archived)
      // A drafting request carries what is in force, computed here and never taken from the caller.
      const work = workFor(p, c, ['req', 'auto', 'brief'].includes(a.mode) ? { ...a, known: knownOf(p) } : { ...a, known: undefined })
      // What this subscription has spent lately, and a model of another subscription that has room.
      const spent = (model) => {
        const provider = providerOf(model)
        return meter && provider ? usageState(meter.read(), provider, limits[provider], Date.now()) : undefined
      }
      // Where the provider can be asked without a call, the preview shows what it says now.
      if (a.op === 'preview' && probe && meter && work.mode !== 'note' && providerOf(work.model)) {
        const reported = await probe(providerOf(work.model))
        if (reported) meter.add({ at: Date.now(), provider: providerOf(work.model), probe: true, reported })
      }
      const use = work.mode === 'note' ? undefined : spent(work.model)
      if (a.op === 'preview')
        return {
          ...work,
          usage: use && {
            ...use,
            other: use.state === 'ok' ? undefined : models.find((m) => providerOf(m) && providerOf(m) !== use.provider && spent(m).state === 'ok'),
          },
          files: undefined,
          selected: work.files.map(({ name, start, end }) => ({ name, start, end })),
        }
      if (work.mode !== 'note')
        ensure(a.digest === work.digest, 'Lähde tai keskustelu muuttui. Esikatsele uudelleen.')
      const manual = work.model === 'manual'
      // A full subscription starts nothing new unless the person says so for this one call.
      ensure(
        !use || use.state !== 'over' || a.over === true,
        use && 'Tilauksen ' + use.provider + ' raja on täynnä' + (use.refused ? ' (palvelu kieltäytyi)' : '') + '. Vaihda mallia, odota tai lähetä silti.',
      )
      if (!manual && work.mode !== 'note')
        room(c)
      if (manual && work.mode !== 'note')
        ensure(
          typeof a.answer === 'string' && a.answer.trim() && a.answer.length <= 100000,
          'Liitä vastaus.',
        )
      // Another process may be waiting for a reply here. A lost call stops blocking after 15 minutes.
      const open = c.body.findLast((m) => m.role === 'pending')
      if (!manual && work.mode !== 'note')
        ensure(
          !open || Date.now() - open.at > 15 * 60000,
          'Tässä keskustelussa on mallikutsu kesken toisessa ikkunassa. Odota vastausta tai yritä uudelleen, kun aloituksesta on 15 minuuttia.',
        )
      if (!c.body.length && c.title === 'Uusi keskustelu')
        c.title = work.text.trim().split('\n')[0].slice(0, 60)
      c.body.push({
        role: work.mode === 'note' ? 'note' : 'user',
        text: work.text,
        task: work.task,
        model: work.model,
        at: Date.now(),
        files: work.files.map((f) => (f.start ? f.name + ' L' + f.start + '–' + f.end : f.name)),
        sent: work.sent,
        bytes: work.bytes,
        pins: work.pins,
        charged: !manual && work.mode !== 'note',
      })
      if (work.mode !== 'note') {
        if (a.repair != null) c.body[a.repair].superseded = true
        const controller = new AbortController()
        // Only one writer can save from this revision, so it identifies the call in this chat.
        const call = c.rev
        c.body.push({
          role: 'pending',
          text: 'Vastaus jäi kesken. Lähetystä ei uusita automaattisesti.',
          at: Date.now(),
          model: work.model,
          call,
        })
        db.save(c)
        running.set(c.id, controller)
        const finish = async () => {
          let message
          try {
            const { text, actual, usage, limits: reported } = manual
              ? { text: a.answer }
              : await invoke(work.model, work.prompt, controller.signal)
            ensure(!controller.signal.aborted && text.trim(), 'Vastaus keskeytettiin tai jäi tyhjäksi.')
            if (!manual) meter?.add({ at: Date.now(), provider: providerOf(work.model), in: usage?.input || 0, out: usage?.output || 0, reported })
            let proposal, problem
            if (work.mode === 'edit') {
              try {
                proposal = batch(text, work.files, p, profile(p).locked)
                if (a.repair != null) {
                  const prior = c.body[a.repair]
                  if (proposal.id === prior.batch.id) {
                    problem = 'Sama ehdotus toistui. Korjaus pysäytettiin.'
                    proposal = undefined
                  }
                }
              } catch (e) {
                problem = e instanceof SyntaxError ? 'Muutoksen JSON ei kelpaa.' : e.message
              }
            }
            let drafted
            // In the single-field mode a reply without the block is an answer and changes nothing.
            if (work.mode === 'req' || (work.mode === 'auto' && text.includes('~~~fxtive-proposal'))) {
              // The reply is a proposal and nothing more. It is checked again when it is shown and when it is accepted.
              try {
                drafted = findProposal(text)
                readProposal(drafted)
                // Who proposed is what the engine knows, not what the reply says about itself.
                drafted.origin = manual ? 'käsin liitetty vastaus' : String(actual || work.model).slice(0, 40)
              } catch (e) {
                drafted = undefined
                problem = e instanceof SyntaxError ? 'Ehdotuksen JSON ei kelpaa.' : e.message
              }
            }
            message = {
              role: 'assistant',
              proposal: drafted,
              // A brief waits for the person before it leaves. A search result is untrusted: it is
              // kept apart from the history and given only to the message that asks about it.
              ...(work.mode === 'brief' ? { brief: true } : work.mode === 'search' ? { research: true } : {}),
              text,
              at: Date.now(),
              model: work.model,
              actual,
              usage,
              batch: proposal,
              trail: work.trail || [],
              rejected: problem,
            }
          } catch (e) {
            // The provider's refusal is remembered, so that the next call is not started blind.
            if (!manual && !controller.signal.aborted && isLimit(e.message)) meter?.add({ at: Date.now(), provider: providerOf(work.model), limited: true })
            message = {
              role: 'error',
              model: work.model,
              text: controller.signal.aborted
                ? 'Keskeytetty. Palvelu on voinut käsitellä pyynnön.'
                : e.message,
              at: Date.now(),
            }
          } finally {
            running.delete(c.id)
            pending.delete(c.id)
          }
          // Another process may have written meanwhile. Store the reply in the latest chat.
          const latest = db.amend(p, c.id, (now) => {
            const slot = now.body.findLastIndex((m) => m.role === 'pending' && m.call === call)
            if (slot < 0) now.body.push(message)
            else now.body[slot] = message
          })
          Object.assign(c, upgrade(p, latest))
        }
        if (manual || waitForReply) await finish()
        else
          pending.set(
            c.id,
            finish().catch(() => console.error('Vastauksen tallennus epäonnistui.')),
          )
        return publicChat(c)
      }
    } else throw Error('Tuntematon toiminto')
    return publicChat(db.save(c))
  }

  return { execute: action, close }
}
