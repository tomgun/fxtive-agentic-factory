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
  'web/app.js': [],
  'context.mjs': [],
  'project.mjs': ['node:crypto', 'node:fs', 'node:path', 'node:os'],
  'batch.mjs': ['./project.mjs'],
  'chat.mjs': ['./project.mjs'],
  'verify.mjs': [
    'node:child_process',
    'node:fs',
    'node:path',
    'node:os',
    './project.mjs',
    './batch.mjs',
  ],
  'workflow.mjs': ['./batch.mjs', './chat.mjs', './context.mjs', './verify.mjs', './project.mjs'],
  'commands.mjs': ['./workflow.mjs', './verify.mjs', './batch.mjs', './project.mjs'],
  'store.mjs': ['./project.mjs', 'node:sqlite', 'node:crypto'],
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
  ],
  'terminal.mjs': [
    'node:fs',
    'node:path',
    'node:url',
    'node:os',
    'node:readline',
    './project.mjs',
    './commands.mjs',
    './store.mjs',
    './provider.mjs',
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
  ],
  'verify-cli.mjs': ['node:fs', 'node:path', 'node:url', './commands.mjs', './project.mjs'],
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
      ['commands.mjs', 'context.mjs', 'workflow.mjs', 'chat.mjs', 'batch.mjs', 'web/app.js'].includes(
        name,
      ) &&
      ['process', 'globalThis', 'fetch', 'window', 'document'].includes(n.text) &&
      name !== 'web/app.js'
    )
      throw Error('Host global: ' + name + ' ' + n.text)
    ts.forEachChild(n, visit)
  }
  visit(tree)
  return [...edges].sort()
}
export function graph() {
  const files = fs
    .readdirSync(root, { recursive: true })
    .filter((n) => !n.startsWith('tests/') && /\.[cm]?[jt]sx?$/.test(n))
    .sort()
  const result = {}
  for (const file of files)
    result[file] = checkModule(file, fs.readFileSync(path.join(root, file), 'utf8'))
  for (const name of Object.keys(allowed)) if (!result[name]) throw Error('Missing module: ' + name)
  for (const entry of ['server.mjs', 'stdio.mjs', 'verify-cli.mjs', 'terminal.mjs'])
    if (!result[entry].includes('./commands.mjs')) throw Error('Command engine bypass: ' + entry)
  return result
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(graph(), null, 2))
