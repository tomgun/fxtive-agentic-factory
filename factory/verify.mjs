import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { project, list, read, hash, ensure } from './project.mjs'
import { materialize, isLocked } from './batch.mjs'
import { register, registerName } from './trace.mjs'
import { adapters } from './adapters.mjs'
export const configName = 'fxtive.tests.json'
// Evidence is bound to the checker version and to the settings a run used.
export const checker = '0.12.0'
// The environment of a run. Which tests are selected is not part of it: a result belongs to its
// own test file, and a test outside the selection has no evidence at all.
// Where a run happened. A result of another operating system, processor or Node version is not reused.
export const platformOf = () => [process.platform, process.arch, process.version].join(' ')
export const settingsOf = (cfg) => hash(JSON.stringify([cfg.audit, process.version.split('.')[0]]))
export function profile(p) {
  let conf = {},
    linked = []
  if (fs.existsSync(path.join(p.root, configName))) {
    conf = JSON.parse(read(p, configName).text)
    ensure(
      conf.schema === 1 &&
        Object.keys(conf).every((k) => ['schema', 'audit', 'node', 'python', 'minTests', 'requirements'].includes(k)),
      'Tuntematon testiasetus.',
    )
  }
  if (fs.existsSync(path.join(p.root, 'requirements.json'))) {
    try {
      const r = JSON.parse(read(p, 'requirements.json').text)
      if (r.schema === 1 && Array.isArray(r.requirements)) {
        conf.audit ??= 'strict'
        linked = r.requirements.map((x) => x?.test).filter((n) => typeof n === 'string')
      }
    } catch {
      throw Error('Tarkista requirements.json')
    }
  }
  // Files the requirement register locks by name are closed to every proposal, like tests.
  let explicit = [],
    registered = []
  if (fs.existsSync(path.join(p.root, registerName))) {
    try {
      const reg = register(JSON.parse(read(p, registerName).text))
      explicit = reg.locked
      registered = reg.requirements
    } catch {
      throw Error('Tarkista ' + registerName)
    }
  }
  const { audit = 'off', node = [], python = [], minTests = 1, requirements: own = {} } = conf
  // Tests linked in the register count as linked here too, so a link is written only once.
  const requirements = own && typeof own === 'object' && !Array.isArray(own) ? { ...own } : own
  for (const r of registered) {
    const files = r.criteria.flatMap((c) => c.checks.filter((k) => k.kind === 'test').map((k) => k.file))
    const names = [...new Set([...(requirements[r.id] || []), ...files.filter((n) => fs.existsSync(path.join(p.root, n)))])]
    if (names.length && names.length <= 20) requirements[r.id] = names
  }
  ensure(
    requirements &&
      typeof requirements === 'object' &&
      !Array.isArray(requirements) &&
      Object.keys(requirements).length <= 200,
    'Virheellinen testiprofiili.',
  )
  for (const [id, names] of Object.entries(requirements)) {
    ensure(
      /^[A-Z][A-Z0-9]*-\d+$/.test(id) && Array.isArray(names) && names.length >= 1 && names.length <= 20,
      'Virheellinen vaatimuslinkki: ' + id,
    )
    for (const name of names) read(p, name)
  }
  ensure(
    ['off', 'strict', 'sources'].includes(audit) &&
      Array.isArray(node) &&
      node.length <= 20 &&
      new Set(node).size === node.length &&
      Number.isInteger(minTests) &&
      minTests >= 1,
    'Virheellinen testiprofiili.',
  )
  for (const name of node) {
    ensure(
      typeof name === 'string' && /^[\w][\w./-]*\.(?:[cm]?js|ts)$/.test(name),
      'Virheellinen testipolku',
    )
    ensure(fs.existsSync(path.join(p.root, name)), 'Testivalinnan tiedosto puuttuu: ' + name + '. Palauta tiedosto tai poista se testivalinnasta ja hyväksy muutos.')
    read(p, name)
  }
  // Test files of another framework, run by their own adapter and only with their own permission.
  ensure(Array.isArray(python) && python.length <= 20 && new Set(python).size === python.length, 'Virheellinen testiprofiili.')
  for (const name of python) {
    ensure(typeof name === 'string' && adapters.python.file.test(name), 'Virheellinen testipolku')
    ensure(fs.existsSync(path.join(p.root, name)), 'Testivalinnan tiedosto puuttuu: ' + name + '. Palauta tiedosto tai poista se testivalinnasta ja hyväksy muutos.')
    read(p, name)
  }
  const tied = Object.values(requirements).flat()
  return {
    node,
    python,
    audit,
    minTests,
    requirements,
    explicit,
    registered: registered.map(({ id, text }) => ({ id, text })),
    locked: [...node, ...python, ...linked, ...tied, ...explicit],
  }
}
// A work copy may only add to the profile, and only for requirements the operator named:
// new tests for them, in files the project did not have. Returns the files those names open.
export const redStage = 'Muutetut testit epäonnistuvat vanhalla koodilla'
export function widened(old, next, ids, existing) {
  const same = (a, b) => a.length === b.length && a.every((n) => b.includes(n))
  ensure(
    next.audit === old.audit &&
      next.minTests >= old.minTests &&
      old.node.every((n) => next.node.includes(n)) &&
      Object.keys(old.requirements).every((id) => Object.hasOwn(next.requirements, id)),
    'Testiprofiilia saa vain laajentaa.',
  )
  // A work copy cannot yet bring tests of another framework: that selection must stay as it is.
  ensure(old.python.length === next.python.length && old.python.every((n) => next.python.includes(n)), 'Python-testien valintaa ei voi muuttaa työkopiosta.')
  // Without a named requirement only new test files may join the selection, linked to nothing.
  const open = ids.length ? opened(next, ids) : next.node.filter((n) => !old.node.includes(n))
  for (const [id, names] of Object.entries(next.requirements)) {
    const before = old.requirements[id] || []
    ensure(
      before.every((n) => names.includes(n)) &&
        (ids.includes(id)
          ? names.every((n) => before.includes(n) || !existing.has(n))
          : same(names, before)),
      'Testiprofiilia saa vain laajentaa nimetyn vaatimuksen uusilla testeillä: ' + id,
    )
  }
  ensure(
    next.node.every((n) => old.node.includes(n) || (open.includes(n) && !existing.has(n))),
    'Testiprofiilia saa vain laajentaa nimetyn vaatimuksen uusilla testeillä.',
  )
  return open
}
// Test files an approved task may change: only those linked to the requirements it names.
export function opened(cfg, ids = []) {
  ensure(Array.isArray(ids) && ids.length <= 8 && new Set(ids).size === ids.length)
  return ids.flatMap((id) => {
    ensure(Object.hasOwn(cfg.requirements, id), 'Tuntematon vaatimus: ' + id)
    return cfg.requirements[id]
  })
}
export function snapshot(p) {
  const { files, limited } = list(p)
  ensure(!limited && files.length <= 4000, 'Rajaa testi pienempään projektikansioon.')
  const data = new Map(),
    hashes = []
  let size = 0
  for (const name of files) {
    const file = path.join(p.root, name),
      s = fs.lstatSync(file)
    ensure(
      s.isFile() && s.nlink === 1 && fs.realpathSync(file) === file && s.size <= 2e6,
      'Testikopioon sopimaton tiedosto: ' + name,
    )
    const bytes = fs.readFileSync(file)
    size += bytes.length
    ensure(size <= 32e6, 'Testikopion koko ylittää 32 Mt.')
    data.set(name, bytes)
    hashes.push([name, hash(bytes)])
  }
  return { data, digest: hash(JSON.stringify(hashes)) }
}
// Same identifier as snapshot().digest for a file set held in memory.
export const contentOf = (data) =>
  hash(JSON.stringify([...data.keys()].sort().map((name) => [name, hash(data.get(name))])))
// The content a test run can depend on: everything except the requirement register, which is
// removed from the test copy. An edit of the register alone therefore never makes a result old.
export const execOf = (data) =>
  hash(JSON.stringify([...data.keys()].sort().filter((name) => name !== registerName).map((name) => [name, hash(data.get(name))])))
// A new folder outside the project, so a copy can never be mistaken for or nested in the original.
function place(p, target) {
  ensure(
    typeof target === 'string' && path.isAbsolute(target) && !fs.existsSync(target),
    'Valitse uusi kansio täydellä polulla.',
  )
  const dir = path.join(fs.realpathSync(path.dirname(target)), path.basename(target))
  ensure(dir !== p.root && !dir.startsWith(p.root + '/'), 'Valitse kansio projektin ulkopuolelta.')
  return dir
}
// The files a worker may see: the same set Fxtive reads, never Git data, dotfiles or private names.
// over: contents to lay on top of the project's own, as if the worker had already written them (null removes a file).
export function workCopy(p, target, over) {
  const dir = place(p, target)
  const { data, digest } = snapshot(p)
  fs.mkdirSync(dir, { mode: 0o700 })
  for (const [name, value] of data) {
    const dest = path.join(dir, name)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, value, { flag: 'wx' })
  }
  for (const [name, value] of over || []) {
    const dest = path.join(dir, name)
    ensure(dest.startsWith(dir + '/') && !name.split('/').includes('..'), 'Virheellinen tiedostonimi.')
    if (value === null) fs.rmSync(dest, { force: true })
    else {
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.writeFileSync(dest, value)
    }
  }
  // A locked file is read-only for the worker. The import refuses a change to it in any case.
  for (const name of profile(p).explicit) if (data.has(name)) fs.chmodSync(path.join(dir, name), 0o444)
  remember(dir, data)
  return { dir, files: data.size, digest }
}
/** Whether a folder is still there. */
export const copyThere = (dir) => Boolean(fs.lstatSync(path.resolve(String(dir)), { throwIfNoEntry: false })?.isDirectory())
/** Removes a copy that workCopy made beside the project, with its remembered start. Anything else is left alone. */
export function dropCopy(p, dir) {
  const at = path.resolve(String(dir))
  const base = at + '.fxtive-base.json'
  if (path.dirname(at) !== path.dirname(p.root) || at === p.root || !path.basename(at).startsWith(p.name + '-tyo-')) return false
  const s = fs.lstatSync(at, { throwIfNoEntry: false })
  if (!s?.isDirectory() || !fs.lstatSync(base, { throwIfNoEntry: false })?.isFile()) return false
  fs.rmSync(at, { recursive: true, force: true })
  fs.rmSync(base, { force: true })
  return true
}
// For trusted local work: a Git worktree on its own branch, with the same remembered start.
// The worker there can reach the repository's history and branches, unlike in a plain copy.
export function workTree(p, target, branch) {
  ensure(typeof branch === 'string' && /^[A-Za-z0-9][\w./-]{0,80}$/.test(branch), 'Tarkista haaran nimi.')
  const dir = place(p, target)
  const r = spawnSync('git', ['-C', p.root, 'worktree', 'add', '-q', '-b', branch, dir], {
    encoding: 'utf8',
    timeout: 30000,
  })
  ensure(r.status === 0, 'Git-työpuun luonti epäonnistui. Tarkista, että projekti on Git-repo ja haara on uusi.')
  const { data } = snapshot(project(dir))
  remember(dir, data)
  return { dir, files: data.size, branch }
}
// The starting point is kept beside the copy, not inside it, so a worker cannot rewrite it.
const baseFile = (dir) => dir + '.fxtive-base.json'
function remember(dir, data) {
  const files = Object.fromEntries([...data].map(([name, value]) => [name, hash(value)]))
  fs.writeFileSync(baseFile(dir), JSON.stringify({ schema: 1, files }), { flag: 'wx', mode: 0o600 })
}
export function baseOf(copy) {
  const file = baseFile(copy.root),
    s = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!s) return
  ensure(s.isFile() && s.nlink === 1 && s.size <= 4e6, 'Työkopion lähtötila ei kelpaa.')
  const base = JSON.parse(fs.readFileSync(file, 'utf8'))
  ensure(
    base?.schema === 1 &&
      base.files &&
      Object.values(base.files).every((d) => typeof d === 'string' && /^[0-9a-f]{64}$/.test(d)),
    'Työkopion lähtötila ei kelpaa.',
  )
  return new Map(Object.entries(base.files))
}
function run(dir, bin, args, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: dir,
      env: {
        PATH: path.dirname(process.execPath),
        TZ: 'UTC',
        LANG: 'C',
        NO_COLOR: '1',
        HOME: dir,
        TMPDIR: dir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      signal,
      timeout: 45000,
      killSignal: 'SIGKILL',
    })
    const out = [],
      err = []
    let length = 0
    for (const [pipe, chunks] of [
      [child.stdout, out],
      [child.stderr, err],
    ])
      pipe.on('data', (b) => {
        length += b.length
        if (length > 2e6) child.kill('SIGKILL')
        else chunks.push(b)
      })
    child.on('error', reject)
    child.on('close', (code, sig) => {
      if (sig || length > 2e6 || signal?.aborted)
        return reject(Error('Testi keskeytyi tai ylitti aika- tai tulostusrajan.'))
      resolve({ code, out: Buffer.concat(out).toString(), err: Buffer.concat(err).toString() })
    })
  })
}
function brief(raw, dir) {
  return raw
    .replaceAll(dir, '<projektikopio>')
    .replaceAll(/\x1b\[[0-9;]*m/g, '')
    .replace(/\b(?:[\w-]*(?:secret|token|key|password))\s*[:=]\s*\S+/gi, '[poistettu]')
    .replace(/\b(?:sk-|ghp_|github_pat_)[\w-]+/g, '[poistettu]')
    .slice(0, 2000)
}
// `only` names test files to run instead of the whole selection. The caller merges the results.
// `tolerate` names tests that are accepted as failing for now: a known shortfall of the trusted
// baseline. They may fail without failing the run. Any other failure, and any skipped test, still does.
export async function verify(p, batch, allowNode, signal, only, tolerate = [], allowPython = false) {
  const cfg = profile(p)
  ensure(
    !cfg.node.length || allowNode,
    'Projektin Node-testit tarvitsevat --node-tests-valinnan. Tarkista testit ensin.',
  )
  // A Python test runs as an ordinary process of this user. Unlike a Node test it is not confined to reading the copy.
  ensure(!cfg.python.length || allowPython, 'Projektin Python-testit tarvitsevat --python-tests-valinnan. Python-testin prosessia ei rajata.')
  if (!cfg.node.length && !cfg.python.length && cfg.audit === 'off' && !batch?.accept)
    return { ok: false, missing: true, stages: [], at: Date.now() }
  const { data, digest } = snapshot(p)
  const existing = new Set(data.keys())
  const ready = batch ? materialize(p, batch) : []
  for (const f of ready) {
    ensure(
      (batch.accept || !isLocked(f.name, cfg.locked)) && data.has(f.name) === !f.created,
      'Suojattu tai puuttuva kohde',
    )
    // An asset is not part of the test copy, before or after it is saved: no test result depends on one.
    if (f.asset) continue
    if (f.removed) data.delete(f.name)
    else data.set(f.name, Buffer.from(f.after))
  }
  const stages = []
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fx-verify-')))
  try {
    for (const [name, value] of data) {
      const dest = path.join(dir, name)
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.writeFileSync(dest, value, { flag: 'wx' })
    }
    // An acceptance change is judged against the profile it leaves behind. Nothing has run yet.
    const next = batch?.accept ? profile(project(dir)) : cfg
    ensure(!next.node.length || allowNode, 'Projektin Node-testit tarvitsevat --node-tests-valinnan.')
    const open = batch?.accept ? widened(cfg, next, batch.accept, existing) : []
    if (batch?.accept)
      ensure(
        ready.every((f) => f.name === configName || open.includes(f.name)),
        'Suojattu tai puuttuva kohde',
      )
    if (cfg.audit !== 'off') {
      const r = await run(dir, process.env.FX_BIN, ['audit', '--json', '--' + cfg.audit, dir], signal)
      const report = JSON.parse(r.out)
      const issues = report.findings.map((x) =>
        [x.rule, x.file, x.id, x.message].filter(Boolean).join(' · '),
      )
      stages.push({
        name: 'Fxtive ' + cfg.audit,
        ok: r.code === 0 && report.ok === true,
        count: report.summary?.inputs || 0,
        detail: brief(issues.join('\n'), dir),
        errors: issues.length,
      })
    }
    // No test can read the register: the result of a run cannot depend on what a requirement says.
    fs.rmSync(path.join(dir, registerName), { force: true })
    const hashes = Object.fromEntries([...data].map(([name, value]) => [name, hash(value)]))
    const sources = Object.fromEntries([...data].filter(([name, value]) => /\.(?:[cm]?jsx?|tsx?)$/.test(name) && value.length <= 128000).map(([name, value]) => [name, value.toString('utf8')]))
    // A changed acceptance test is evidence only if it fails on the code it is meant to change.
    // Each file runs alone, so every result belongs to a known file and test name.
    const results = [],
      tests = {}
    let valid = true
    const node = async (name, files, red, how = adapters.node) => {
      const n = { tests: 0, pass: 0, fail: 0, skipped: 0, todo: 0, cancelled: 0 },
        r = { code: 0, out: '', err: '' },
        failed = []
      for (const file of files) {
        // The adapter says how the file is started and how its output reads. Everything else is the same for all.
        const cmd = how.command(dir, file)
        const one = await run(dir, cmd.bin, cmd.args, signal),
          rows = how.results(one, file),
          sum = how.summary(one, rows)
        // A file without tests proves nothing and is not counted, whatever its exit code.
        if (!rows.length) valid = false
        failed.push(...rows.filter((x) => x.state === 'fail').map((x) => x.ref))
        if (!red) tests[file] = { valid: rows.length > 0, results: rows, exec: execOf(data), ...how.closure(file, sources, hashes) }
        for (const k of Object.keys(n)) n[k] += (rows.length || !['tests', 'pass'].includes(k) ? sum[k] : 0) || 0
        r.code ||= one.code
        r.out += one.out
        r.err += one.err
        if (!red) results.push(...rows)
      }
      const clean = n.skipped === 0 && n.todo === 0 && n.cancelled === 0
      // A new test may fail to load before its module exists. Not passing is the evidence.
      const excused = failed.length > 0 && failed.length === n.fail && failed.every((ref) => tolerate.includes(ref)) && n.pass + n.fail === n.tests
      const ok = red
        ? r.code !== 0
        : clean && n.tests >= (only || how !== adapters.node ? 1 : cfg.minTests) && (excused || (r.code === 0 && n.pass === n.tests && n.fail === 0))
      const details = r.out
        .split('\n')
        .filter((l) => /not ok|error:|expected:|actual:|location:|message:|failureType:/.test(l))
        .slice(0, 16)
        .join('\n')
      stages.push({
        name,
        ok,
        count: (red ? n.fail : n.pass) || 0,
        errors: ok ? 0 : Math.max(n.fail || 0, 1),
        ...(ok && excused ? { known: failed } : {}),
        detail:
          ok && excused
            ? 'Tunnettu puute, epäonnistuu hyväksytysti: ' + failed.join(', ')
            : ok || red
            ? ''
            : brief(
                details + '\n' + r.err + '\n' + JSON.stringify(n) + ' · vähintään ' + cfg.minTests,
                dir,
              ),
      })
    }
    if (batch?.accept) {
      const changed = next.node.filter((n) => open.includes(n)),
        rest = next.node.filter((n) => !open.includes(n))
      ensure(changed.length, 'Nimettyyn vaatimukseen ei ole linkitetty ajettavaa testiä.')
      if (rest.length) await node('Muut testit', rest, false)
      if (next.python.length) await node('Python', next.python, false, adapters.python)
      // Proof of behaviour that already works passes on the code as it is. Only the person can name a change set as such.
      await node(batch.proof ? 'Todistavat testit menevät läpi nykyisellä koodilla' : redStage, changed, !batch.proof)
    } else if (only) {
      ensure(only.length && only.every((n) => cfg.node.includes(n) || cfg.python.includes(n)), 'Valikoiva ajo koskee vain testivalinnan tiedostoja.')
      const js = only.filter((n) => cfg.node.includes(n)),
        py = only.filter((n) => cfg.python.includes(n))
      if (js.length) await node('Node, vain vanhentuneet', js, false)
      if (py.length) await node('Python, vain vanhentuneet', py, false, adapters.python)
    } else {
      if (cfg.node.length) await node('Node', cfg.node, false)
      if (cfg.python.length) await node('Python', cfg.python, false, adapters.python)
    }
    const missing = !stages.length
    const ok = !missing && stages.every((x) => x.ok)
    const failures = stages.filter((s) => !s.ok)
    ensure(snapshot(p).digest === digest, 'Projektin sisältö muuttui testien aikana.')
    return {
      ok,
      missing,
      digest,
      // What was actually checked: the project with the proposal applied.
      content: contentOf(data),
      exec: execOf(data),
      files: hashes,
      settings: settingsOf(next),
      platform: platformOf(),
      results,
      tests,
      selective: only ? true : undefined,
      valid: valid && results.length > 0,
      stages,
      version: checker,
      proposal: batch?.id,
      red: batch?.accept && !batch.proof ? true : undefined,
      open: batch?.accept ? [...open, configName] : undefined,
      signature: hash(JSON.stringify(failures)),
      errors: failures.reduce((n, x) => n + Math.max(1, x.errors), 0),
      at: Date.now(),
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
