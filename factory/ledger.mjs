// Files behind requirement tracing: the register in the project and the trusted state outside it.
// Reading and writing only. Every decision is made by the pure functions in trace.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { ensure, hash } from './project.mjs'
import { snapshot, contentOf, execOf, checker, settingsOf, platformOf, configName } from './verify.mjs'
import { materialize } from './batch.mjs'
import { register, registerName, casesFor, edgesOf } from './trace.mjs'
import { adapterFor } from './adapters.mjs'
const utf8 = (b) => b.toString('utf8')
const code = (n) => /\.(?:[cm]?jsx?|tsx?)$/.test(n)
// The project as a file map, optionally with a proposal applied. Nothing is written.
export function contents(p, batch) {
  const { data } = snapshot(p)
  if (batch)
    for (const f of materialize(p, batch))
      if (f.asset) continue
      else if (f.removed) data.delete(f.name)
      else data.set(f.name, Buffer.from(f.after))
  return data
}
// Everything a decision needs from one version of the project. `watch` names files that a
// trusted baseline guards, so they are fingerprinted even when no link points to them any more.
export function stateOf(data, watch = [], carried = false) {
  const json = (name, fallback) => {
    if (!data.has(name)) return fallback
    try {
      return JSON.parse(utf8(data.get(name)))
    } catch {
      throw Error(name + ' ei ole kelvollista JSONia.')
    }
  }
  const reg = register(json(registerName))
  const { node: js = [], python = [], minTests = 1, audit = 'off', requirements = {} } = json(configName, {})
  // Every selected test file, whatever framework runs it. The field keeps the name `node` because
  // trusted baselines made earlier store the selection under it.
  const node = [...js, ...(Array.isArray(python) ? python : [])]
  const profile = { node, minTests, audit, requirements }
  const files = {},
    sources = {},
    scripts = {},
    claims = []
  for (const name of [...data.keys()].sort()) {
    const bytes = data.get(name)
    files[name] = hash(bytes)
    if (code(name) && bytes.length <= 128000) sources[name] = utf8(bytes)
    if (name.endsWith('.py') && bytes.length <= 128000) scripts[name] = utf8(bytes)
    // A guide states what it believes about a criterion on a line that starts with [ID/C-n].
    if (name.endsWith('.md') && bytes.length <= 128000)
      for (const [, ref, text] of utf8(bytes).matchAll(/^\s*(?:[-*>]\s*)?\[([A-Z][A-Z0-9]*-\d+\/C-\d+)\][ \t]*(\S.*)$/gm))
        claims.push({ ref, file: name, text: text.trim() })
  }
  const tests = {}
  const wanted = [
    ...node,
    ...watch,
    ...reg.requirements.flatMap((r) => r.criteria.flatMap((c) => c.checks.filter((k) => k.kind === 'test').map((k) => k.file))),
  ]
  for (const name of wanted) if ((sources[name] ?? scripts[name]) !== undefined) tests[name] = casesFor(name, sources[name] ?? scripts[name])
  // What each test file can be shown to depend on, for deciding whether an earlier result still holds.
  const closures = {}
  for (const name of new Set(wanted)) if (files[name]) closures[name] = adapterFor(name).closure(name, sources, files)
  return {
    register: reg,
    present: data.has(registerName),
    carried: Boolean(carried),
    profile,
    tests,
    files,
    checker,
    content: contentOf(data),
    exec: execOf(data),
    closures,
    settings: settingsOf(profile),
    platform: platformOf(),
    edges: edgesOf(sources),
    claims,
  }
}
// A verify report as evidence: one entry for each test file that ran, with what it depended on.
// A report without individual results proves nothing. A selective run adds to earlier evidence of
// the same checker and settings. A complete run replaces it.
export function evidenceOf(report, earlier) {
  if (!report || report.missing || report.red || !report.tests) return null
  const keep = report.selective && earlier?.tests && earlier.checker === report.version && earlier.settings === report.settings && earlier.platform === report.platform ? earlier.tests : {}
  return { checker: report.version, settings: report.settings, platform: report.platform, exec: report.exec, files: report.files, tests: { ...keep, ...report.tests } }
}
export function rawRegister(p) {
  const file = path.join(p.root, registerName)
  // A new register names its project, so the accepted state can be recognised on another machine and under another folder name.
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return { schema: 1, project: p.name, requirements: [] }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  register(raw)
  return raw
}
function replace(file, text) {
  const s = fs.lstatSync(file, { throwIfNoEntry: false })
  ensure(!s || (s.isFile() && s.nlink === 1), 'Kohde ei ole tavallinen tiedosto.')
  const temp = path.join(path.dirname(file), '.fxtive-' + randomUUID())
  try {
    fs.writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
    if (s) fs.chmodSync(temp, s.mode & 0o777)
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}
export function saveRegister(p, raw) {
  register(raw)
  const file = path.join(p.root, registerName)
  ensure(fs.realpathSync(path.dirname(file)) === p.root)
  replace(file, JSON.stringify(raw, null, 2) + '\n')
  if (!fs.lstatSync(file).mode.toString(8).endsWith('644')) fs.chmodSync(file, 0o644)
}
export const hasFile = (p, name) => Boolean(fs.lstatSync(path.join(p.root, name), { throwIfNoEntry: false }))
// The first test profile of a project that has none. An existing profile is never replaced.
export function writeProfile(p, found) {
  const py = found.filter((n) => n.endsWith('.py')).slice(0, 20)
  const conf = { schema: 1, node: found.filter((n) => !n.endsWith('.py')).slice(0, 20), ...(py.length ? { python: py } : {}), minTests: 1 }
  const file = path.join(p.root, configName)
  ensure(!fs.lstatSync(file, { throwIfNoEntry: false }) && fs.realpathSync(path.dirname(file)) === p.root, 'Testiprofiili on jo olemassa.')
  fs.writeFileSync(file, JSON.stringify(conf, null, 2) + '\n', { flag: 'wx', mode: 0o644 })
}
// Trusted state lives outside every project and work copy: the confirmed baseline, approvals,
// manual checks and the latest evidence. A worker inside the project cannot reach or edit it.
// One writer at a time. A lock left by a process that died is removed after ten seconds.
function lockedFile(dir, target, busy, work) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const lock = target + '.lock',
    mine = randomUUID()
  // The lock names its holder. A writer that was paused so long that another took the lock over
  // finds that out before it writes, and never removes a lock that is no longer its own.
  const held = () => {
    try {
      return fs.readFileSync(lock, 'utf8') === mine
    } catch {
      return false
    }
  }
  for (let i = 0; ; i++) {
    try {
      fs.writeFileSync(lock, mine, { flag: 'wx', mode: 0o600 })
      break
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      const s = fs.lstatSync(lock, { throwIfNoEntry: false })
      if (s && Date.now() - s.mtimeMs > 10000) fs.rmSync(lock, { force: true })
      ensure(i < 200, busy)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
    }
  }
  try {
    return work(() => ensure(held(), 'Tallennus keskeytyi liian pitkäksi aikaa ja varaus siirtyi toiselle. Katso tilanne uudelleen ja toista toiminto.'))
  } finally {
    if (held()) fs.rmSync(lock, { force: true })
  }
}
/**
 * The person's arrangement of the project: areas, features, ideas and the Next list. Kept beside
 * the trusted state and apart from it, outside the project folder, so arranging never changes the
 * project's content or what its evidence is worth. A change is written only from the revision it
 * was made on, and the file is replaced whole or not at all.
 */
export function planStore(dir, { emptyPlan, valid }) {
  const file = (p) => {
    ensure(typeof p?.id === 'string' && /^[\w-]{1,64}$/.test(p.id), 'Projektin tunniste ei kelpaa.')
    return path.join(dir, p.id + '.json')
  }
  const load = (p) => {
    const s = fs.lstatSync(file(p), { throwIfNoEntry: false })
    if (!s) return emptyPlan(p.id)
    ensure(s.isFile() && s.nlink === 1 && s.size <= 8e6, 'Projektin suunnitelma ei kelpaa.')
    let plan
    try {
      plan = JSON.parse(fs.readFileSync(file(p), 'utf8'))
    } catch {
      ensure(false, 'Projektin suunnitelma ei kelpaa.')
    }
    ensure(valid(plan, p.id), 'Projektin suunnitelma ei kelpaa tai kuuluu toiseen projektiin.')
    return plan
  }
  return {
    load,
    drop: (p) => fs.rmSync(file(p), { force: true }),
    apply(p, rev, change) {
      return lockedFile(dir, file(p), 'Projektin suunnitelma on varattu toiselle prosessille. Yritä uudelleen.', (still) => {
        const now = load(p)
        ensure(now.rev === rev, 'Suunnitelma muuttui toisessa ikkunassa. Katso tilanne uudelleen ja toista muutos.')
        const next = { ...change(now), rev: now.rev + 1 }
        ensure(valid(next, p.id), 'Muutos ei kelpaa.')
        const text = JSON.stringify(next)
        // Nothing is written that could not be read back.
        ensure(text.length <= 4e6, 'Suunnitelma on liian suuri.')
        still()
        replace(file(p), text)
        return next
      })
    },
  }
}
/**
 * Pictures that show a result, such as a worker's screenshots. Kept outside the project by their
 * digest, one folder per project, so they never become project files and outlive the work copy.
 */
export function mediaStore(dir) {
  const folder = (p) => {
    ensure(/^[\w-]{1,64}$/.test(String(p?.id ?? '')), 'Kuvien projektitunniste ei kelpaa.')
    return path.join(dir, p.id)
  }
  return {
    put(p, bytes) {
      const digest = hash(bytes),
        file = path.join(folder(p), digest)
      fs.mkdirSync(folder(p), { recursive: true, mode: 0o700 })
      if (!fs.existsSync(file)) replace(file, bytes)
      return digest
    },
    get(p, digest) {
      ensure(typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest), 'Kuvaa ei ole.')
      const file = path.join(folder(p), digest),
        s = fs.lstatSync(file, { throwIfNoEntry: false })
      ensure(s?.isFile() && s.nlink === 1, 'Kuvaa ei ole.')
      return fs.readFileSync(file)
    },
    drop: (p) => fs.rmSync(folder(p), { recursive: true, force: true }),
  }
}
/**
 * The person's own settings for one project, such as the command that starts its server. Kept
 * outside the project, so that no change set can alter what is run.
 */
export function projectPrefs(dir) {
  const file = (p) => {
    ensure(/^[\w-]{1,64}$/.test(String(p?.id ?? '')), 'Asetusten projektitunniste ei kelpaa.')
    return path.join(dir, p.id + '.json')
  }
  return {
    load(p) {
      const s = fs.lstatSync(file(p), { throwIfNoEntry: false })
      if (!s) return {}
      ensure(s.isFile() && s.nlink === 1 && s.size <= 64000, 'Projektin asetukset eivät kelpaa.')
      const o = JSON.parse(fs.readFileSync(file(p), 'utf8'))
      ensure(o && typeof o === 'object' && !Array.isArray(o), 'Projektin asetukset eivät kelpaa.')
      return o
    },
    save(p, o) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
      replace(file(p), JSON.stringify(o, null, 2) + '\n')
    },
    drop: (p) => fs.rmSync(file(p), { force: true }),
  }
}
/**
 * Ideas about Fxtive itself, written down while using it. One line each in a file of the person's
 * own, outside every project, for the maintainer session to read. Never sent anywhere.
 */
export function feedbackBox(file) {
  return {
    add(entry) {
      const s = fs.lstatSync(file, { throwIfNoEntry: false })
      ensure(!s || (s.isFile() && s.nlink === 1), 'Ideoiden tiedosto ei kelpaa.')
      ensure(!s || s.size < 2e6, 'Ideoiden tiedosto on täynnä. Käy ne läpi ylläpitoistunnossa: ./dev feedback')
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
      fs.appendFileSync(file, JSON.stringify(entry) + '\n', { mode: 0o600 })
      return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length
    },
  }
}
/** Fxtive's own calls per subscription, kept for a week. Only times, provider, token counts and what the service told of its limits. */
export function usageMeter(file) {
  const meter = {
    read() {
      try {
        const rows = JSON.parse(fs.readFileSync(file, 'utf8'))
        return Array.isArray(rows) ? rows : []
      } catch {
        return []
      }
    },
    add(entry) {
      const rows = [...meter.read().filter((e) => e.at > Date.now() - 7 * 86400000).slice(-4999), entry]
      fs.writeFileSync(file + '.tmp', JSON.stringify(rows), { mode: 0o600 })
      fs.renameSync(file + '.tmp', file)
    },
  }
  return meter
}
export function trustStore(dir) {
  const file = (p) => path.join(dir, p.id + '.json')
  const empty = { schema: 1, rev: 0, baseline: null, approvals: [], manual: [], probes: [], covers: [], run: null }
  const load = (p) => {
    const s = fs.lstatSync(file(p), { throwIfNoEntry: false })
    if (!s) return { ...empty }
    ensure(s.isFile() && s.nlink === 1 && s.size <= 16e6, 'Luotettu tila ei kelpaa.')
    const t = JSON.parse(fs.readFileSync(file(p), 'utf8'))
    ensure(t?.schema === 1 && Array.isArray(t.approvals) && Array.isArray(t.manual), 'Luotettu tila ei kelpaa.')
    return { ...empty, ...t }
  }
  // One writer at a time, and only from the state it read. Two windows that approve at the same
  // moment cannot silently drop each other's decision: the later one is told to look again.
  const locked = (p, work) => lockedFile(dir, file(p), 'Luotettu tila on varattu toiselle prosessille. Yritä uudelleen.', work)
  return {
    load,
    // The accepted state of a removed project. The folder is renamed, so nothing could find it again.
    drop: (p) => locked(p, () => fs.rmSync(file(p), { force: true })),
    save(p, t) {
      locked(p, (still) => {
        ensure(load(p).rev === (t.rev || 0), 'Luotettu tila muuttui toisessa ikkunassa. Katso tilanne uudelleen ja toista toiminto.')
        t.rev = (t.rev || 0) + 1
        still()
        replace(file(p), JSON.stringify(t))
      })
    },
    // For a change that does not depend on what else the state holds, such as storing a test run.
    update(p, change) {
      return locked(p, (still) => {
        const t = load(p)
        change(t)
        t.rev = (t.rev || 0) + 1
        still()
        replace(file(p), JSON.stringify(t))
        return t
      })
    },
  }
}
