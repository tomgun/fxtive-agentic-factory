// Structure of source files without running them: node:test cases and relative imports. Pure.
import { digest, cmp } from './trace-model.mjs'
// One pass over a source file: which positions are code and where each bracket closes. Strings,
// template literals, comments and regular expressions are skipped as written. Returns null when
// the structure cannot be followed with certainty.
function lex(src) {
  const code = new Uint8Array(src.length),
    pair = new Map(),
    stack = [],
    strings = new Map()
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
      strings.set(i, { end: j + 1, text: src.slice(i + 1, j) })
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
  return stack.length ? null : { code, pair, strings }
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
    // Both readers: the guessing one finds extensionless imports, the exact one finds forms the pattern misses.
    const exact = loads(sources[name]).specs.filter((x) => /^\.\.?\//.test(x)).flatMap((x) => imports(name, "from '" + x + "'"))
    const deps = [...new Set([...imports(name, sources[name]), ...exact].filter((n) => known.has(n) && n !== name))]
    if (deps.length) edges[name] = deps.sort(cmp)
  }
  return edges
}
// Modules whose use cannot make a test depend on anything outside its own imports.
const inert = new Set(['node:test', 'node:assert', 'node:assert/strict', 'node:util', 'node:path', 'node:url', 'node:events', 'node:buffer', 'node:timers', 'node:timers/promises'])
// From node:test only what defines and arranges tests. Its runner and its snapshots read other files.
const testNames = new Set(['test', 'it', 'describe', 'suite', 'before', 'after', 'beforeEach', 'afterEach', 'mock'])
// Words that give code a way to reach files, the process or other code without an import.
// They are looked for in the raw text, comments and strings included, so the answer does not
// depend on this reader having understood the file.
const reach = /\b(?:process|require|module|globalThis|eval|Function|fetch|WebAssembly|navigator|WebSocket|__dirname|__filename|snapshot|fileSnapshot|Deno|Bun)\b/
const count = (text, re) => (text.match(re) || []).length
// The modules one source file loads. The rule is positive: the set is known only when every
// occurrence of the words `import` and `from` in the raw text is explained as a static import or
// re-export of a plain string, and nothing in the text can reach further. Anything else, also a
// form this reader simply does not know, leaves the set open. An unknown dependency is never
// treated as no dependency.
export function loads(src) {
  const seen = lex(src)
  if (!seen) return { specs: [], open: 'rakennetta ei voi seurata' }
  const word = reach.exec(src)
  if (word) return { specs: [], open: 'voi käyttää ympäristöä tai ladata koodia (' + word[0] + ')' }
  // A method definition is the only accepted use of the word: any other reaches the Function constructor.
  if (count(src, /\bconstructor\b/g) !== count(src, /(?<![.\[\w$'"`])constructor\s*\(/g)) return { specs: [], open: 'voi ladata koodia (constructor)' }
  const tokens = []
  for (let i = 0; i < src.length; ) {
    const str = seen.strings.get(i)
    if (str) {
      tokens.push({ str: str.text })
      i = str.end
    } else if (!seen.code[i] || /\s/.test(src[i])) i++
    else if (/[\w$]/.test(src[i])) {
      let j = i
      while (j < src.length && seen.code[j] && /[\w$]/.test(src[j])) j++
      tokens.push({ id: src.slice(i, j) })
      i = j
    } else tokens.push({ p: src[i++] })
  }
  const specs = []
  let open = null,
    imports = 0,
    froms = 0
  const stop = (why) => (open ??= why)
  const plain = (t) => t && t.str !== undefined && !t.str.includes('\\')
  const take = (t) => (plain(t) ? specs.push(t.str) : stop('tuonnin kohde ei ole pelkkä merkkijono'))
  for (const [i, t] of tokens.entries()) {
    if (tokens[i - 1]?.p === '.') continue
    if (t.id === 'import') {
      imports++
      const next = tokens[i + 1]
      if (next?.p === '.') continue
      if (next?.p === '(') {
        if (plain(tokens[i + 2]) && [')', ','].includes(tokens[i + 3]?.p)) specs.push(tokens[i + 2].str)
        else stop('lataa koodia lasketulla nimellä')
      } else if (next?.str !== undefined) take(next)
      else {
        // import … from 'x'. What is imported matters for node:test only.
        let j = i + 1
        while (j < tokens.length && j < i + 400 && tokens[j].id !== 'from' && tokens[j].p !== ';' && !['import', 'export'].includes(tokens[j].id)) j++
        if (tokens[j]?.id !== 'from') stop('tuontia ei voi tulkita')
        else {
          froms++
          take(tokens[j + 1])
          const names = tokens.slice(i + 1, j)
          const braces = names.findIndex((x) => x.p === '{')
          const picked = braces < 0 ? [] : names.slice(braces + 1).filter((x, k, all) => x.id && (k === 0 || all[k - 1].p === ','))
          if (tokens[j + 1]?.str === 'node:test' && (names.some((x) => x.p === '*') || picked.some((x) => !testNames.has(x.id)))) stop('käyttää node:test-ajuria')
        }
      }
    } else if (t.id === 'export' && ['*', '{'].includes(tokens[i + 1]?.p)) {
      let j = i + 2
      if (tokens[i + 1].p === '{') while (j < tokens.length && tokens[j - 1].p !== '}') j++
      else if (tokens[j]?.id === 'as') j += 2
      if (tokens[j]?.id === 'from') {
        froms++
        take(tokens[j + 1])
      } else if (tokens[i + 1].p === '*') stop('vientiä ei voi tulkita')
    }
  }
  // The cross-check against the raw text: a keyword hidden from the tokens above, whatever the reason, opens the set.
  if (imports !== count(src, /\bimport\b/g)) stop('sana import on kohdassa, jota ei voi tulkita tuonniksi')
  if (froms !== count(src, /(?<![.\w$])from\b/g)) stop('sana from on kohdassa, jota ei voi tulkita tuonniksi')
  return { specs, open }
}
// Everything a file can be shown to depend on: itself and what it loads, transitively, each with
// its content hash, and the package files that decide how Node reads them. `open` names the first
// reason the set cannot be closed. An open set is never used to keep evidence: the caller then
// binds the result to the whole content. A relative specifier counts only when it names an existing
// file exactly. Resolution by guessed extension, by directory or by package settings is not modelled.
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
    // Data such as an imported JSON file has content but loads nothing.
    if (src === undefined) {
      if (/\.(?:[cm]?jsx?|tsx?)$/.test(name)) stop('tiedostoa ei voi lukea kokonaan: ' + name)
      else if (!name.endsWith('.json')) stop('tuntematon tiedostolaji: ' + name)
      continue
    }
    const found = loads(src)
    if (found.open) stop(found.open + ': ' + name)
    for (const spec of found.specs) {
      if (!/^\.\.?\//.test(spec)) {
        if (!inert.has(spec)) stop('tuo moduulin ' + spec + ': ' + name)
        continue
      }
      const parts = name.split('/').slice(0, -1)
      for (const part of spec.split('/')) {
        if (part === '..') parts.length ? parts.pop() : stop('tuonti osoittaa projektin ulkopuolelle: ' + spec + ' (' + name + ')')
        else if (part !== '.' && part !== '') parts.push(part)
      }
      const target = parts.join('/')
      if (files[target] && !/[?#]/.test(spec)) queue.push(target)
      else stop('tuontia ei löydy täsmälleen tällä nimellä: ' + spec + ' (' + name + ')')
    }
  }
  return { deps, open }
}
// Structural picture of a Python unittest file, in the same shape as `cases`: test methods of
// classes as Class.test_name, each compared exactly as written with its decorators. Everything
// outside the test methods is helper code of every test in the file. Indentation decides where a
// method ends. A file where that cannot be trusted (tabs in indentation, a test-looking line inside
// a multi-line string) is marked uncertain and is then guarded as a whole.
export function pyCases(source) {
  const lines = source.split('\n')
  const indent = (s) => s.match(/^ */)[0].length
  let uncertain = lines.some((l) => /^ *\t/.test(l)),
    quoted = false,
    cls = null
  const found = []
  for (const [i, line] of lines.entries()) {
    const marks = (line.match(/"""|'''/g) || []).length
    const m = /^( +)(?:async +)?def (test\w*)\(/.exec(line)
    if (quoted && m) uncertain = true
    if (marks % 2) quoted = !quoted
    if (quoted && !marks) continue
    const c = /^( *)class (\w+)\b/.exec(line)
    if (c) cls = { name: c[2], at: indent(line) }
    else if (cls && line.trim() && !line.trim().startsWith('#') && indent(line) <= cls.at && !/^ *@/.test(line)) cls = null
    if (m && cls && indent(line) > cls.at) {
      // Decorators directly above belong to the test: a skip mark is part of what is compared.
      let start = i
      while (start > 0 && /^ *@/.test(lines[start - 1]) && indent(lines[start - 1]) === indent(line)) start--
      let end = i + 1
      while (end < lines.length && (!lines[end].trim() || indent(lines[end]) > indent(line))) end++
      while (end > i + 1 && !lines[end - 1].trim()) end--
      found.push({ name: cls.name + '.' + m[2], start, end })
    }
  }
  if (quoted) uncertain = true
  const outside = []
  let at = 0
  const list = found.map((f) => {
    const body = lines.slice(f.start, f.end).join('\n')
    outside.push(lines.slice(at, f.start).join('\n'))
    at = f.end
    const asserts = {}
    for (const [, a] of body.matchAll(/\bself\.(assert\w+|fail)\s*\(/g)) asserts[a] = (asserts[a] || 0) + 1
    // unittest names its negative assertions differently. They count as such for the weakening rule.
    for (const [from, to] of [['assertRaises', 'throws'], ['assertRaisesRegex', 'throws'], ['assertNotEqual', 'notEqual']]) if (asserts[from]) asserts[to] = (asserts[to] || 0) + asserts[from]
    const id = uncertain ? null : digest(body)
    return { name: f.name, digest: id, asserts, skip: /@(?:unittest\.)?(?:skip\w*|expectedFailure)\b/.test(body) || /\bself\.skipTest\s*\(/.test(body) }
  })
  outside.push(lines.slice(at).join('\n'))
  return { uncertain, harness: uncertain ? null : digest(outside.filter((s) => s.trim())), cases: list }
}
// The structure of a test file by its kind.
export const casesFor = (name, source) => (name.endsWith('.py') ? pyCases(source) : cases(source))
