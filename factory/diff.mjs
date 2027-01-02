// How one text differs from another, line by line, for a person to read: the changed lines with a
// few unchanged ones around them, each with its line number. Pure: it reads and writes nothing.
const linesOf = (text) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))
export function lineDiff(before, after, context = 3) {
  const a = linesOf(before ?? ''),
    b = linesOf(after ?? '')
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const x = a.slice(head, a.length - tail),
    y = b.slice(head, b.length - tail)
  // The middle is matched line by line. A very large middle is shown as one block going and one coming.
  const ops = []
  if (x.length * y.length <= 4000000) {
    const w = y.length + 1,
      t = new Uint32Array((x.length + 1) * w)
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1])
    let i = 0,
      j = 0
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) ops.push(['same', x[(j++, i++)]])
      else if (i < x.length && (j === y.length || t[(i + 1) * w + j] >= t[i * w + j + 1])) ops.push(['minus', x[i++]])
      else ops.push(['plus', y[j++]])
    }
  } else ops.push(...x.map((l) => ['minus', l]), ...y.map((l) => ['plus', l]))
  const all = [...a.slice(0, head).map((l) => ['same', l]), ...ops, ...a.slice(a.length - tail).map((l) => ['same', l])]
  let old = 0,
    now = 0
  const marked = all.map(([kind, text]) => ({ kind, text, ...(kind !== 'plus' ? { old: ++old } : {}), ...(kind !== 'minus' ? { now: ++now } : {}) }))
  // Only the changed lines and what is right around them are kept, each run under a line that says where it is.
  const keep = new Set()
  marked.forEach((r, i) => {
    if (r.kind !== 'same') for (let k = Math.max(0, i - context); k <= Math.min(marked.length - 1, i + context); k++) keep.add(k)
  })
  const rows = []
  let last = -2
  for (const i of [...keep].sort((p, q) => p - q)) {
    if (i !== last + 1) {
      const first = marked[i]
      rows.push({ kind: 'hunk', text: '@@ rivi ' + (first.now ?? first.old) + ' @@' })
    }
    rows.push(marked[i])
    last = i
  }
  return { added: marked.filter((r) => r.kind === 'plus').length, removed: marked.filter((r) => r.kind === 'minus').length, rows }
}
