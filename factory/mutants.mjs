// Small deliberate breaks of one source file, made without a parser and without a model. Each is
// one changed operator, boundary or constant on one line. A test selection that notices none of
// them proves little about that line. Pure: text in, the same list out every time.
const rules = [
  ['===', '!=='],
  ['!==', '==='],
  ['<=', '<'],
  ['>=', '>'],
  [' < ', ' <= '],
  [' > ', ' >= '],
  ['&&', '||'],
  ['||', '&&'],
  [' + ', ' - '],
  [' - ', ' + '],
]
const words = [
  [/\btrue\b/, 'false'],
  [/\bfalse\b/, 'true'],
]
// Code only: a break inside a comment, an import or a text shown to a person says nothing about the tests.
const code = (line) => {
  const s = line.trim()
  return s.length > 0 && !/^(?:\/\/|\/\*|\*|import\b|export\s+\*|export\s*\{)/.test(s)
}
const outside = (line, at) => {
  // Not inside a string or after a line comment, by counting quotes before the place.
  const head = line.slice(0, at)
  if (/(^|[^:])\/\//.test(head)) return false
  return ["'", '"', '`'].every((q) => (head.split(q).length - 1) % 2 === 0)
}
export function mutants(text, max = 12) {
  const lines = String(text).split('\n')
  const seen = new Map()
  for (const l of lines) seen.set(l, (seen.get(l) || 0) + 1)
  const all = []
  lines.forEach((line, i) => {
    // The whole line names the place, so it must occur once in the file.
    if (!code(line) || seen.get(line) !== 1 || line.length > 400) return
    const add = (at, len, to, kind) => outside(line, at) && all.push({ line: i + 1, before: line, after: line.slice(0, at) + to + line.slice(at + len), kind })
    for (const [from, to] of rules) {
      const at = line.indexOf(from)
      // An arrow is not a comparison, and a longer operator is not its own prefix.
      if (at < 0 || (from === '>=' && line[at - 1] === '=') || (from.trim() === '>' && line[at] === ' ' && line[at - 1] === '=')) continue
      if ((from === '<=' || from === '>=') && line[at + 2] === '=') continue
      add(at, from.length, to, from.trim() + ' → ' + to.trim())
    }
    for (const [re, to] of words) {
      const m = re.exec(line)
      if (m) add(m.index, m[0].length, to, m[0] + ' → ' + to)
    }
    // A whole number that stands alone: a limit, a size or a score.
    const n = /(?<![\w.$])\d{1,6}(?![\w.])/.exec(line)
    if (n) add(n.index, n[0].length, String(Number(n[0]) + 1), n[0] + ' → ' + (Number(n[0]) + 1))
  })
  if (all.length <= max) return all
  // Spread over the file, the same ones every time.
  return Array.from({ length: max }, (_, k) => all[Math.floor((k * all.length) / max)])
}
