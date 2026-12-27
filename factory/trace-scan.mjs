// Structure of source files without running them: node:test cases and relative imports. Pure.
import { digest, cmp } from './trace-model.mjs'
// One pass over a source file: which positions are code and where each bracket closes. Strings,
// template literals, comments and regular expressions are skipped as written. Returns null when
// the structure cannot be followed with certainty.
function lex(src) {
  const code = new Uint8Array(src.length),
    pair = new Map(),
    stack = []
  let prev = ''
  const template = (i) => {
    for (; i < src.length; i++) {
      if (src[i] === '\\') i++
      else if (src[i] === '`') return i + 1
      else if (src[i] === '$' && src[i + 1] === '{') {
        stack.push({ want: 'T' })
        return i + 2
      }
    }
    return -1
  }
  for (let i = 0; i < src.length; ) {
    const ch = src[i],
      two = src.slice(i, i + 2)
    if (two === '//') {
      const end = src.indexOf('\n', i)
      i = end < 0 ? src.length : end + 1
      continue
    }
    if (two === '/*') {
      const end = src.indexOf('*/', i + 2)
      if (end < 0) return null
      i = end + 2
      continue
    }
    if (ch === "'" || ch === '"') {
      let j = i + 1
      for (; j < src.length && src[j] !== ch; j++) {
        if (src[j] === '\n') return null
        if (src[j] === '\\') j++
      }
      if (j >= src.length) return null
      i = j + 1
      prev = ch
      continue
    }
    if (ch === '`') {
      i = template(i + 1)
      if (i < 0) return null
      prev = src[i - 1]
      continue
    }
    if (ch === '/') {
      // After a value a slash divides. Elsewhere it opens a regular expression, which ends on its own line.
      const word = /(?:^|[^\w$.])(?:return|typeof|case|of|in|void|delete|throw|yield|await|else|do)\s*$/.test(src.slice(Math.max(0, i - 16), i))
      if (/[\w$)\]}'"`]/.test(prev) && !word) {
        i++
        prev = '='
        continue
      }
      let j = i + 1,
        set = false
      for (; j < src.length && (set || src[j] !== '/'); j++) {
        if (src[j] === '\n') return null
        if (src[j] === '\\') j++
        else if (src[j] === '[') set = true
        else if (src[j] === ']') set = false
      }
      if (j >= src.length) return null
      i = j + 1
      while (/[a-z]/.test(src[i] || '')) i++
      prev = ')'
      continue
    }
    if ('([{'.includes(ch)) stack.push({ want: { '(': ')', '[': ']', '{': '}' }[ch], at: i })
    else if (')]}'.includes(ch)) {
      const top = stack.pop()
      if (ch === '}' && top?.want === 'T') {
        i = template(i + 1)
        if (i < 0) return null
        prev = src[i - 1]
        continue
      }
      if (top?.want !== ch) return null
      pair.set(top.at, i)
    }
    code[i] = 1
    if (!/\s/.test(ch)) prev = ch
    i++
  }
  return stack.length ? null : { code, pair }
}
// Structural picture of a node:test file: literal test names, what each test asserts and whether it
// is skipped. Content is compared exactly as written, so a reformatted test counts as changed.
// Everything outside the tests is helper code of every test in the file. When the structure of the
// file cannot be followed, `uncertain` is set and the caller guards the whole file. Meaning is never judged.
export function cases(source) {
  const re = /\b(?:test|it)(\.skip|\.todo)?\s*\(\s*(['"`])((?:\\.|(?!\2)[^\\\n])*)\2/g
  const all = [...source.matchAll(re)].filter((m) => !m[3].includes('${'))
  const seen = lex(source)
  const uncertain = !seen
  // Text that looks like a test inside a string or a comment is not one. A match inside an
  // earlier test is a subtest and belongs to that test.
  const found = [],
    ends = []
  for (const m of all) {
    if (uncertain || !seen.code[m.index] || m.index < (ends.at(-1) ?? 0)) continue
    found.push(m)
    ends.push(seen.pair.get(source.indexOf('(', m.index)) + 1)
  }
  // Without a known structure nothing is left out: every name that looks like a test is listed.
  if (uncertain) found.push(...all)
  const outside = [source.slice(0, found[0]?.index ?? source.length)]
  const list = found.map((m, i) => {
    const next = found[i + 1]?.index ?? source.length
    const body = source.slice(m.index, uncertain ? next : ends[i])
    // Blank space between two statements is the only text left out of the helper code.
    if (!uncertain && !/^[\s;]*$/.test(source.slice(ends[i], next))) outside.push(source.slice(ends[i], next))
    const asserts = {}
    for (const [, a, b] of body.matchAll(/\b(?:assert|expect)(?:\.(\w+))?(?:\.(\w+))?\s*\(/g)) {
      const kind = b || a || 'ok'
      asserts[kind] = (asserts[kind] || 0) + 1
    }
    return {
      name: m[3],
      digest: uncertain ? null : digest(body),
      asserts,
      skip: Boolean(m[1]) || /\b(?:skip|todo)\s*:\s*(?!false)/.test(body.slice(0, 300)) || /\.\s*skip\s*\(/.test(body),
    }
  })
  return { uncertain, harness: uncertain ? null : digest(outside), cases: list }
}
// Relative imports of a file as candidate project paths.
export function imports(name, text) {
  const found = []
  for (const match of text.matchAll(/(?:from\s+|import\s*\(?|require\s*\()\s*['"](\.[^'"]+)['"]/g)) {
    const stack = name.split('/').slice(0, -1)
    for (const part of match[1].split('/')) {
      if (part === '..') stack.pop()
      else if (part !== '.') stack.push(part)
    }
    for (const ext of ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.js'])
      found.push(stack.join('/') + ext)
  }
  return found
}
// Relative imports between known project files. Unresolved specifiers are dropped.
export function edgesOf(sources) {
  const known = new Set(Object.keys(sources)),
    edges = {}
  for (const name of [...known].sort(cmp)) {
    const deps = [...new Set(imports(name, sources[name]).filter((n) => known.has(n) && n !== name))]
    if (deps.length) edges[name] = deps.sort(cmp)
  }
  return edges
}
// Modules whose use cannot make a test depend on anything outside its own imports.
const inert = new Set(['node:test', 'node:assert', 'node:assert/strict', 'node:util', 'node:path', 'node:url', 'node:events', 'node:buffer', 'node:crypto', 'node:timers', 'node:timers/promises'])
// Everything a file can be shown to depend on: itself and its static relative imports, transitively,
// each with its content hash. `open` names the first reason the set cannot be closed: a file that
// may read other files, load code by a computed name or reach the process. An open set is never
// used to keep evidence: the caller then binds the result to the whole content.
export function closure(file, sources, files) {
  const deps = {},
    queue = [file]
  let open = null
  const stop = (why) => (open ??= why)
  while (queue.length) {
    const name = queue.shift()
    if (Object.hasOwn(deps, name)) continue
    if (!files[name]) {
      stop('tiedosto puuttuu: ' + name)
      continue
    }
    deps[name] = files[name]
    // How Node reads a file can depend on the package files above it.
    for (let dir = name; dir.includes('/'); ) {
      dir = dir.slice(0, dir.lastIndexOf('/'))
      if (files[dir + '/package.json']) deps[dir + '/package.json'] = files[dir + '/package.json']
    }
    if (files['package.json']) deps['package.json'] = files['package.json']
    const src = sources[name]
    // Data such as an imported JSON file has content but no imports of its own.
    if (src === undefined) {
      if (/\.(?:[cm]?jsx?|tsx?)$/.test(name)) stop('tiedostoa ei voi lukea kokonaan: ' + name)
      continue
    }
    const seen = lex(src)
    if (!seen) {
      stop('rakennetta ei voi seurata: ' + name)
      continue
    }
    const code = (m) => seen.code[m.index]
    for (const m of src.matchAll(/\b(?:process|globalThis|eval|require|Function|fetch|WebAssembly)\b/g))
      if (code(m) && src[m.index - 1] !== '.') stop('käyttää ympäristöä (' + m[0] + '): ' + name)
    for (const m of src.matchAll(/\bimport\s*\(\s*(?!['"])/g)) if (code(m)) stop('lataa koodia lasketulla nimellä: ' + name)
    for (const m of src.matchAll(/\b(?:from|import)\s*\(?\s*(['"])([^'"\n]+)\1/g)) {
      if (!code(m) || src[m.index - 1] === '.') continue
      const spec = m[2]
      if (!spec.startsWith('.')) {
        if (!inert.has(spec)) stop('tuo moduulin ' + spec + ': ' + name)
        continue
      }
      const hits = [...new Set(imports(name, "from '" + spec + "'"))].filter((n) => files[n])
      if (!hits.length) stop('tuontia ei löydy: ' + spec + ' (' + name + ')')
      queue.push(...hits.sort(cmp))
    }
  }
  return { deps, open }
}
