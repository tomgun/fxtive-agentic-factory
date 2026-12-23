import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { list, read, hash, ensure } from './project.mjs'
import { materialize, isLocked } from './batch.mjs'
const configName = 'fxtive.tests.json'
export function profile(p) {
  let conf = {},
    linked = []
  if (fs.existsSync(path.join(p.root, configName))) {
    conf = JSON.parse(read(p, configName).text)
    ensure(
      conf.schema === 1 &&
        Object.keys(conf).every((k) => ['schema', 'audit', 'node', 'minTests'].includes(k)),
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
  const { audit = 'off', node = [], minTests = 1 } = conf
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
    read(p, name)
  }
  return { node, audit, minTests, locked: [...node, ...linked] }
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
export function testSummary(result) {
  const nums = {}
  for (const [, key, n] of result.out.matchAll(
    /^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$/gm,
  ))
    nums[key] = Number(n)
  return nums
}
export async function verify(p, batch, allowNode, signal) {
  const cfg = profile(p)
  ensure(
    !cfg.node.length || allowNode,
    'Projektin Node-testit tarvitsevat --node-tests-valinnan. Tarkista testit ensin.',
  )
  if (!cfg.node.length && cfg.audit === 'off')
    return { ok: false, missing: true, stages: [], at: Date.now() }
  const { data, digest } = snapshot(p)
  const ready = batch ? materialize(p, batch) : []
  for (const f of ready) {
    ensure(
      !isLocked(f.name, cfg.locked) && data.has(f.name) === !f.created,
      'Suojattu tai puuttuva kohde',
    )
    data.set(f.name, Buffer.from(f.after))
  }
  const stages = []
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'fx-verify-')))
  try {
    for (const [name, value] of data) {
      const dest = path.join(dir, name)
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.writeFileSync(dest, value, { flag: 'wx' })
    }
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
    if (cfg.node.length) {
      const args = [
        '--permission',
        '--allow-fs-read=' + dir,
        '--test',
        '--test-isolation=none',
        '--test-reporter=tap',
        ...cfg.node,
      ]
      const r = await run(dir, process.execPath, args, signal),
        n = testSummary(r)
      const ok =
        r.code === 0 &&
        n.tests >= cfg.minTests &&
        n.pass === n.tests &&
        n.fail === 0 &&
        n.skipped === 0 &&
        n.todo === 0 &&
        n.cancelled === 0
      const details = r.out
        .split('\n')
        .filter((l) => /not ok|error:|expected:|actual:|location:|message:|failureType:/.test(l))
        .slice(0, 16)
        .join('\n')
      stages.push({
        name: 'Node',
        ok,
        count: n.pass || 0,
        errors: ok ? 0 : Math.max(n.fail || 0, 1),
        detail: ok
          ? ''
          : brief(
              details + '\n' + r.err + '\n' + JSON.stringify(n) + ' · vähintään ' + cfg.minTests,
              dir,
            ),
      })
    }
    const missing = !stages.length
    const ok = !missing && stages.every((x) => x.ok)
    const failures = stages.filter((s) => !s.ok)
    ensure(snapshot(p).digest === digest, 'Projektin sisältö muuttui testien aikana.')
    return {
      ok,
      missing,
      digest,
      stages,
      version: '0.12.0',
      proposal: batch?.id,
      signature: hash(JSON.stringify(failures)),
      errors: failures.reduce((n, x) => n + Math.max(1, x.errors), 0),
      at: Date.now(),
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
