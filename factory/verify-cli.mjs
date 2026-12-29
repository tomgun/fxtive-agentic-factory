import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
process.on('exit', () => {
  const d = process.env.FX_RUNTIME
  if (
    d &&
    path.join(d, 'factory', 'verify-cli.mjs') === fileURLToPath(import.meta.url) &&
    path.basename(d).startsWith('fxtive-')
  )
    fs.rmSync(d, { recursive: true, force: true })
})
import { homedir } from 'node:os'
import { project } from './project.mjs'
import { createEngine } from './commands.mjs'
import { trustStore } from './ledger.mjs'
import { render } from './trace.mjs'
const args = process.argv.slice(2)
const usage = `fxtive verify [--node-tests] [--python-tests] KANSIO
fxtive sweep --node-tests [--python-tests] [--files=1–10] [--max=1–30] [--json] KANSIO   rikkomiskoe tiedostoille, joilta se puuttuu tai on vanhentunut
fxtive req [status | why VIITE | impact | brief VIITE… | export | propose TIEDOSTO] [--json] KANSIO
Paluukoodit: 0 kunnossa tai vain varoituksia · 1 käyttövirhe tai epäonnistunut testiajo · 2 estävä poikkeama · 3 tarvitaan ihmisen tarkastus (sweep: rikkomus jäi huomaamatta tai tiedostoja odottaa)`
try {
  const trust = trustStore(path.join(homedir(), '.fxtive', 'trust'))
  if (args[0] === 'req') {
    // Read-only. The same decision as in the terminal and the browser, with stable JSON and exit codes.
    const words = args.slice(1).filter((x) => x !== '--json'),
      json = args.includes('--json')
    if (!words.length) throw Error(usage)
    const p = project(words.pop())
    const [sub = 'status', ...rest] = words
    const engine = createEngine({ projects: [p], trust })
    const run = (op, extra) => engine.execute({ op, project: p.id, ...extra })
    if (sub === 'status' || sub === 'why') {
      if (sub === 'why' && !rest[0]) throw Error(usage)
      const d = await run('req')
      console.log(json ? JSON.stringify(d, null, 2) : render(d, rest[0]).join('\n'))
      process.exitCode = d.exit
    } else if (sub === 'impact') {
      const x = await run('impact')
      if (json) console.log(JSON.stringify(x, null, 2))
      else {
        for (const h of x.hits) console.log(h.file + ' → ' + (h.path.slice(1).join(' → ') || 'suoraan') + ' → ' + h.criterion + ' · ' + h.via)
        console.log((x.widen ? 'Aja kaikki testit. ' : x.tests.length ? 'Testit: ' + x.tests.join(', ') + '. ' : '') + x.note)
      }
    } else if (sub === 'brief' && rest.length) {
      const x = await run('brief', { refs: rest })
      console.log(json ? JSON.stringify(x, null, 2) : x.text)
    } else if (sub === 'export') console.log(JSON.stringify(await run('export'), null, 2))
    else if (sub === 'propose' && rest.length === 1) {
      // Checks a proposal file against the project without accepting anything.
      const x = await run('propose', { proposal: JSON.parse(fs.readFileSync(rest[0], 'utf8')) })
      console.log(json ? JSON.stringify(x, null, 2) : x.lines.join('\n'))
      process.exitCode = x.items.some((i) => i.problems.length) || x.problems.length ? 2 : x.conflicts.length || x.questions.length ? 3 : 0
    }
    else throw Error(usage)
    await engine.close()
  } else if (args[0] === 'sweep') {
    // For a scheduled job on the developer's own machine. No model takes part and the project is not changed.
    const num = (name, fallback) => Number(args.find((x) => x.startsWith('--' + name + '='))?.split('=')[1] ?? fallback)
    const dirs = args.slice(1).filter((x) => !x.startsWith('--'))
    if (dirs.length !== 1 || !args.includes('--node-tests')) throw Error(usage)
    const p = project(dirs[0])
    const engine = createEngine({ projects: [p], edit: true, allowNode: true, allowPython: args.includes('--python-tests'), trust })
    const x = await engine.execute({ op: 'probe', project: p.id, auto: true, next: num('files', 3), max: num('max', 12) })
    await engine.close()
    const one = (n, a, b) => n + ' ' + (n === 1 ? a : b)
    if (args.includes('--json')) console.log(JSON.stringify({ sweeps: x.sweeps, pending: x.pending, unnoticed: x.unnoticed }, null, 2))
    else console.log([...x.lines, 'Yhteensä ' + one(x.unnoticed, 'rikkomus', 'rikkomusta') + ' jäi huomaamatta, ' + one(x.pending, 'tiedosto', 'tiedostoa') + ' odottaa.'].join('\n'))
    process.exitCode = x.unnoticed || x.pending ? 3 : 0
  } else {
    const dirs = args.filter((x) => !['--node-tests', '--python-tests'].includes(x))
    if (dirs.length !== 1) throw Error(usage)
    const p = project(dirs[0])
    const engine = createEngine({ projects: [p], allowNode: args.includes('--node-tests'), allowPython: args.includes('--python-tests'), trust })
    const report = await engine.execute({ op: 'verify', project: p.id })
    await engine.close()
    delete report.at
    console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.ok ? 0 : 1
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
