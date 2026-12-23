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
import { project } from './project.mjs'
import { createEngine } from './commands.mjs'
const args = process.argv.slice(2)
try {
  const dirs = args.filter((x) => x !== '--node-tests')
  if (dirs.length !== 1) throw Error('fxtive verify [--node-tests] KANSIO')
  const p = project(dirs[0])
  const engine = createEngine({ projects: [p], allowNode: args.includes('--node-tests') })
  const report = await engine.execute({ op: 'verify', project: p.id })
  await engine.close()
  delete report.at
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = report.ok ? 0 : 1
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
