// Parse with the same vendored TypeScript compiler as the Go checker.
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const compiler = fs.mkdtempSync(path.join(tmpdir(), 'fx-parser-'))
let ts
try {
  const file = path.join(compiler, 'compiler.cjs')
  fs.writeFileSync(
    file,
    gunzipSync(fs.readFileSync(new URL('../internal/audit/ts/typescript.js.gz', import.meta.url))),
  )
  ts = createRequire(import.meta.url)(file)
} finally {
  fs.rmSync(compiler, { recursive: true, force: true })
}
const root = fileURLToPath(new URL('../factory/', import.meta.url))
const allowed = {
  'web/app.js': ['/prose.mjs'],
  'web/prose.mjs': [],
  'context.mjs': ['./trace.mjs'],
  'project.mjs': ['node:crypto', 'node:fs', 'node:path', 'node:os'],
  'batch.mjs': ['./project.mjs'],
  'chat.mjs': ['./project.mjs'],
  'trace-model.mjs': ['node:crypto'],
  'trace-scan.mjs': ['./trace-model.mjs'],
  'trace-decide.mjs': ['./trace-model.mjs'],
  'trace-impact.mjs': ['./trace-model.mjs', './trace-decide.mjs'],
  'trace-view.mjs': ['./trace-model.mjs', './trace-decide.mjs'],
  'trace-propose.mjs': ['./trace-model.mjs'],
  'trace-trust.mjs': ['./trace-model.mjs'],
  'trace.mjs': ['./trace-model.mjs', './trace-scan.mjs', './trace-decide.mjs', './trace-impact.mjs', './trace-view.mjs', './trace-propose.mjs', './trace-trust.mjs'],
  'adapters.mjs': ['node:fs', 'node:path', './trace.mjs'],
  'ledger.mjs': ['node:fs', 'node:path', 'node:crypto', './project.mjs', './verify.mjs', './batch.mjs', './trace.mjs', './adapters.mjs'],
  'verify.mjs': [
    'node:child_process',
    'node:fs',
    'node:path',
    'node:os',
    './project.mjs',
    './batch.mjs',
    './trace.mjs',
    './adapters.mjs',
  ],
  'workflow.mjs': ['./batch.mjs', './chat.mjs', './context.mjs', './verify.mjs', './project.mjs'],
  'settings.mjs': [],
  'home.mjs': [],
  'diff.mjs': [],
  'flow.mjs': [],
  'mutants.mjs': [],
  'configure.mjs': ['node:fs', 'node:path', 'node:os', 'node:readline', './settings.mjs'],
  'scaffold.mjs': ['node:fs', 'node:path', 'node:url', './vcs.mjs'],
  'commands.mjs': ['./workflow.mjs', './verify.mjs', './batch.mjs', './project.mjs', './ledger.mjs', './trace.mjs', './settings.mjs', './home.mjs', './diff.mjs', './flow.mjs', './mutants.mjs', './plan.mjs'],
  'store.mjs': ['./project.mjs', 'node:sqlite', 'node:crypto'],
  'vcs.mjs': ['node:fs', 'node:path', 'node:os', 'node:child_process'],
  'provider.mjs': ['node:child_process', 'node:fs', 'node:path', 'node:os', './project.mjs'],
  'server.mjs': [
    'node:http',
    'node:fs',
    'node:crypto',
    'node:os',
    'node:path',
    'node:url',
    'node:child_process',
    './project.mjs',
    './commands.mjs',
    './store.mjs',
    './provider.mjs',
    './ledger.mjs',
    './settings.mjs',
    './vcs.mjs',
    './plan.mjs',
    './scaffold.mjs',
    './preview.mjs',
    './tailnet.mjs',
    './runner.mjs',
    './atlas.mjs',
  ],
  'tailnet.mjs': [],
  'atlas.mjs': ['node:fs', 'node:path', 'node:child_process', './project.mjs'],
  'runner.mjs': ['node:fs', 'node:path', 'node:net', 'node:os', 'node:child_process', './project.mjs'],
  'preview.mjs': ['node:fs', 'node:path', './project.mjs'],
  'plan.mjs': [],
  'tui.mjs': ['./web/prose.mjs'],
  'screen.mjs': ['./tui.mjs'],
  'terminal.mjs': [
    './screen.mjs',
    './tui.mjs',
    'node:fs',
    'node:path',
    'node:url',
    'node:os',
    'node:readline',
    './project.mjs',
    './commands.mjs',
    './store.mjs',
    './provider.mjs',
    './ledger.mjs',
    './trace.mjs',
    './settings.mjs',
    './vcs.mjs',
    './plan.mjs',
  ],
  'stdio.mjs': [
    'node:fs',
    'node:path',
    'node:url',
    'node:os',
    'node:events',
    './project.mjs',
    './commands.mjs',
    './store.mjs',
    './ledger.mjs',
  ],
  'verify-cli.mjs': ['node:fs', 'node:path', 'node:url', 'node:os', './commands.mjs', './project.mjs', './ledger.mjs', './trace.mjs'],
}
export function checkModule(name, source) {
  if (!Object.hasOwn(allowed, name)) throw Error('Unclassified module: ' + name)
  const tree = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  if (tree.parseDiagnostics.length) throw Error('Syntax: ' + name)
  const edges = new Set()
  function dependency(node) {
    if (!node || !ts.isStringLiteral(node) || !allowed[name].includes(node.text))
      throw Error('Forbidden dependency: ' + name + ' -> ' + (node?.getText() || '?'))
    edges.add(node.text)
  }
  function visit(n) {
    if (ts.isImportDeclaration(n) || (ts.isExportDeclaration(n) && n.moduleSpecifier))
      dependency(n.moduleSpecifier)
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword)
      dependency(n.arguments[0])
    if (
      ts.isIdentifier(n) &&
      ['require', 'createRequire', 'eval', 'getBuiltinModule', 'Function'].includes(n.text)
    )
      throw Error('Indirect loading: ' + name + ' ' + n.text)
    if (
      ts.isIdentifier(n) &&
      (['commands.mjs', 'context.mjs', 'workflow.mjs', 'chat.mjs', 'batch.mjs', 'web/app.js'].includes(name) ||
        name.startsWith('trace')) &&
      ['process', 'globalThis', 'fetch', 'window', 'document'].includes(n.text) &&
      name !== 'web/app.js'
    )
      throw Error('Host global: ' + name + ' ' + n.text)
    ts.forEachChild(n, visit)
  }
  visit(tree)
  return [...edges].sort()
}
function scan() {
  const files = fs
    .readdirSync(root, { recursive: true })
    .filter((n) => !n.startsWith('tests/') && /\.[cm]?[jt]sx?$/.test(n))
    .sort()
  const result = {}
  for (const file of files)
    result[file] = checkModule(file, fs.readFileSync(path.join(root, file), 'utf8'))
  return result
}
export function graph() {
  const result = scan()
  for (const name of Object.keys(allowed)) if (!result[name]) throw Error('Missing module: ' + name)
  for (const entry of ['server.mjs', 'stdio.mjs', 'verify-cli.mjs', 'terminal.mjs'])
    if (!result[entry].includes('./commands.mjs')) throw Error('Command engine bypass: ' + entry)
  return result
}
// Modules that import a changed module directly or transitively. Each appears once with a
// shortest path. Only relative specifiers are edges, so node: builtins never become files.
export function dependents(edges, changed) {
  const reverse = new Map()
  for (const file of Object.keys(edges))
    for (const spec of edges[file]) {
      if (!spec.startsWith('.')) continue
      const target = path.posix.join(path.posix.dirname(file), spec)
      if (!reverse.has(target)) reverse.set(target, [])
      reverse.get(target).push(file)
    }
  const paths = new Map([[changed, [changed]]])
  let level = [changed]
  while (level.length) {
    const next = []
    for (const name of level)
      for (const user of (reverse.get(name) || []).sort())
        if (!paths.has(user)) {
          paths.set(user, [...paths.get(name), user])
          next.push(user)
        }
    level = next.sort()
  }
  paths.delete(changed)
  return [...paths]
    .map(([module, route]) => ({ module, path: route }))
    .sort((a, b) => a.path.length - b.path.length || (a.module < b.module ? -1 : 1))
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [flag, ...names] = process.argv.slice(2)
  if (flag === '--impact') {
    // Read-only report for ./dev impact. A deleted or half-edited module must not hide the rest.
    const report = { error: null, impact: {} }
    const full = (name) => 'factory/' + name
    try {
      const edges = scan()
      for (const name of names)
        report.impact[name] = name.startsWith('factory/')
          ? dependents(edges, name.slice(8)).map((row) => ({
              module: full(row.module),
              path: row.path.map(full),
            }))
          : []
    } catch (e) {
      report.error = e.message
      report.impact = {}
    }
    console.log(JSON.stringify(report))
  } else console.log(JSON.stringify(graph(), null, 2))
}
