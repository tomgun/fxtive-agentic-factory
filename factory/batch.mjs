import { read, hash, ensure, apply } from './project.mjs'
export function isLocked(name, tests = []) {
  return (
    tests.includes(name) ||
    /(^|\/)(?:fxtive\.tests\.json|requirements\.json|package\.json|tests?|__tests__|native-tests\.mjs)(\/|$)|\.(spec|test)\.[^/]+$/i.test(
      name,
    )
  )
}
export function batch(reply, inputs, p, tests = []) {
  const blocks = reply.replaceAll('\r\n', '\n').split('~~~fxtive\n')
  ensure(blocks.length === 2 && blocks[1].includes('\n~~~'), 'Muutoslohko puuttuu tai niitä on useita.')
  const parsed = JSON.parse(blocks[1].split('\n~~~')[0])
  const edits = Object.hasOwn(parsed, 'edits') ? parsed.edits : [parsed]
  ensure(Array.isArray(edits) && edits.length >= 1 && edits.length <= 16, 'Tarvitaan 1–16 korvausta.')
  const groups = new Map()
  for (const e of edits) {
    const { file, before, after } = e
    const input = inputs.find((f) => f.name === file)
    ensure(input && !isLocked(file, tests), 'Muutos ei kohdistu valittuun toteutustiedostoon.')
    ensure(
      typeof before === 'string' &&
        typeof after === 'string' &&
        before.trim() &&
        before !== after &&
        !after.includes('\0') &&
        after.isWellFormed() &&
        input.text.includes(before),
      'Korvaus ei vastaa valittua lähdettä.',
    )
    if (!groups.has(file)) {
      const src = read(p, file)
      ensure(src.digest === input.digest, 'Tiedosto on muuttunut.')
      groups.set(file, { src, parts: [] })
    }
    const { src, parts } = groups.get(file)
    const index = src.text.indexOf(before)
    ensure(
      index >= 0 && src.text.indexOf(before, index + 1) < 0,
      'Korvattava kohta ei ole yksikäsitteinen.',
    )
    parts.push({ index, before, after, line: src.text.slice(0, index).split('\n').length })
  }
  const changes = []
  for (const [name, { src, parts }] of groups) {
    let next = src.text,
      limit = next.length
    parts.sort((a, b) => b.index - a.index)
    for (const { index, before, after } of parts) {
      ensure(index + before.length <= limit, 'Päällekkäiset muutokset.')
      next = next.slice(0, index) + after + next.slice(index + before.length)
      limit = index
    }
    ensure(
      next.trim() && next !== src.text && Buffer.byteLength(next) <= 128000,
      'Virheellinen lopputulos.',
    )
    changes.push({ name, original: src.digest, result: hash(next), parts: parts.reverse() })
  }
  changes.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return { changes, id: hash(JSON.stringify(changes.map((f) => [f.name, f.original, f.result]))) }
}
export function materialize(p, d, undo = false) {
  return d.changes.map((f) => {
    const src = read(p, f.name)
    ensure(src.digest === (undo ? f.result : f.original), 'Tiedosto on muuttunut: ' + f.name)
    let after = src.text
    if (undo) after = f.old
    else
      for (const e of [...f.parts].reverse())
        after = after.slice(0, e.index) + e.after + after.slice(e.index + e.before.length)
    ensure(
      typeof after === 'string' && hash(after) === (undo ? f.original : f.result),
      'Sisältö ei täsmää',
    )
    return {
      name: f.name,
      original: src.digest,
      result: hash(after),
      before: src.text,
      after,
      old: src.text,
    }
  })
}
// Preflight the complete set. Never overwrite a simultaneous third-party edit on rollback.
export function commitBatch(p, d, undo = false, write = apply) {
  const ready = materialize(p, d, undo),
    done = []
  try {
    for (const f of ready) {
      write(p, f)
      done.push(f)
    }
  } catch (e) {
    const conflicts = []
    for (const f of done.reverse())
      try {
        apply(p, f, true)
      } catch {
        conflicts.push(f.name)
      }
    if (conflicts.length) throw Error('Palautus vaatii käsintarkistuksen: ' + conflicts.join(', '))
    throw e
  }
}
export function visible(d) {
  return d && { ...d, changes: d.changes.map(({ old, ...f }) => f) }
}
