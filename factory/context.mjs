// Pure ranking over a bounded snapshot. Ties are settled by code-unit order.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const words = (s) =>
  new Set(
    s
      .toLowerCase()
      .match(/[\p{L}\p{N}_-]{3,}/gu)
      ?.slice(0, 100) || [],
  )
const common = new Set(
  'the this and for with from tässä että lisää myös tämä miten mitä muuta korjaa tee test testit testi testaa tutki tiedosto file function export return const src tests json mjs cjs jsx tsx css html yaml yml toml'.split(
    ' ',
  ),
)
export function rankContext(paths, load, query, manual, budget, byteCount) {
  paths = [...paths].sort(cmp)
  const q = query.toLowerCase()
  const terms = [...words(query)].filter((w) => !common.has(w)).slice(0, 24)
  const known = new Set(paths),
    chosen = new Set(manual)
  const ranks = new Map(),
    cache = new Map()
  let scanned = 0,
    total = 0
  function source(name) {
    if (!cache.has(name)) {
      if (scanned >= 400 || total > 4e6) return ''
      scanned++
      let s = ''
      try {
        s = load(name)
      } catch {}
      total += byteCount(s)
      cache.set(name, s)
    }
    return cache.get(name)
  }
  function add(name, score, reason, anchor = '') {
    if (!known.has(name)) return
    const old = ranks.get(name)
    if (!old || old.score < score) ranks.set(name, { name, score, reason, anchor })
  }
  for (const name of paths) {
    const base = name.split('/').pop().toLowerCase(),
      stem = base.split('.')[0]
    if (chosen.has(name)) add(name, 150, 'Oma valinta')
    else if (q.includes(name.toLowerCase()) || q.includes(base)) add(name, 130, 'Tehtävässä nimetty')
    else if (stem.length >= 3 && terms.includes(stem)) add(name, 95, 'Tiedoston nimi', stem)
    else if (terms.some((t) => base.includes(t))) add(name, 65, 'Nimiosuma')
  }
  let requirements = []
  if (known.has('requirements.json')) {
    try {
      const doc = JSON.parse(source('requirements.json'))
      if (Array.isArray(doc.requirements)) requirements = doc.requirements.slice(0, 128)
    } catch {}
  }
  for (const r of requirements) {
    if (typeof r?.id !== 'string' || !Array.isArray(r.code)) continue
    const id = r.id.toLowerCase(),
      tokens = words(String(r.must) + ' ' + String(r.fn))
    const hits = terms.filter((t) => tokens.has(t)).length
    const named = words(q).has(id),
      linked = r.code.some((n) => chosen.has(n) || ranks.has(n))
    if (!named && !hits && !linked) continue
    const score = named ? 120 : linked ? 100 : 75 + Math.min(10, hits)
    add('requirements.json', score, 'Vaatimus ' + r.id, id)
    for (const name of r.code)
      add(name, score + 1, 'Toteutus · ' + r.id, String(r.fn || '').toLowerCase())
    add(r.test, score - 2, 'Testit · ' + r.id)
    if (Array.isArray(r.docs)) for (const name of r.docs) add(name, score - 3, 'Ohje · ' + r.id, id)
  }
  const order = () => [...ranks.values()].sort((a, b) => b.score - a.score || cmp(a.name, b.name))
  const targets = order()
    .slice(0, 16)
    .map((r) => r.name)
  // Relative imports of a file as candidate project paths.
  function imports(name, text) {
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
  for (const name of targets)
    for (const dep of imports(name, source(name))) add(dep, 62, 'Tuonti · ' + name)
  for (const x of order().slice(0, 24)) source(x.name)
  for (const name of paths) {
    if (scanned >= 400 || total > 4e6) break
    const text = source(name).toLowerCase()
    if (!text) continue
    const hits = terms.filter((t) => text.includes(t))
    if (hits.length) add(name, 25 + hits.length, 'Tekstiosuma · ' + hits[0], hits[0])
    // A direct importer may break when the target changes. A test that only mentions
    // a target by name is a weaker link than one that imports it.
    const isTest = name !== 'fxtive.tests.json' && /(?:test|spec)/i.test(name)
    const used = targets.includes(name)
      ? undefined
      : imports(name, source(name)).find((n) => targets.includes(n))
    const stem = (n) => n.split('/').pop().split('.')[0].toLowerCase()
    const mention = isTest && !used && targets.find((n) => text.includes(stem(n)))
    if (used) add(name, isTest ? 69 : 58, isTest ? 'Liittyvä testi' : 'Käyttää · ' + used)
    else if (mention) add(name, 56, 'Testi mainitsee · ' + stem(mention))
  }
  if (!ranks.size)
    for (const n of ['README.md', 'requirements.json', 'package.json']) add(n, 10, 'Projektin yleiskuva')
  const picks = []
  for (const item of order()) {
    if (chosen.has(item.name) || picks.length >= Math.min(6, 12 - chosen.size)) continue
    const text = source(item.name)
    if (!text) continue
    const rows = text.split('\n'),
      anchor = Math.max(
        0,
        rows.findIndex((s) => item.anchor && s.toLowerCase().includes(item.anchor)),
      )
    let start = 0,
      end = rows.length
    const room = Math.min(3800, budget - 160)
    const cost = () => byteCount(JSON.stringify(rows.slice(start, end).join('\n')))
    if (cost() > room) {
      start = Math.max(0, anchor - 6)
      end = Math.min(rows.length, anchor + 20)
      while (start < end && cost() > room) {
        if (end - anchor > anchor - start + 1) end--
        else start++
      }
    }
    if (start >= end || start > anchor) continue
    const bytes = cost() + 160
    budget -= bytes
    const pick = { name: item.name, reason: item.reason, bytes }
    if (start || end < rows.length) {
      pick.start = start + 1
      pick.end = end
    }
    picks.push(pick)
  }
  return { picks, scanned }
}
