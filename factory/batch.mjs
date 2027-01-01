import { read, readAsset, list, absent, assetName, assetLimits, hash, ensure, apply } from './project.mjs'
export function isLocked(name, tests = []) {
  return (
    tests.includes(name) ||
    /(^|\/)(?:fxtive\.tests\.json|fxtive\.requirements\.json|requirements\.json|package\.json|tests?|__tests__|native-tests\.mjs)(\/|$)|\.(spec|test)\.[^/]+$/i.test(
      name,
    )
  )
}
export function batch(reply, inputs, p, tests = []) {
  const blocks = reply.replaceAll('\r\n', '\n').split('~~~fxtive\n')
  ensure(blocks.length === 2 && blocks[1].includes('\n~~~'), 'Muutoslohko puuttuu tai niitä on useita.')
  const parsed = JSON.parse(blocks[1].split('\n~~~')[0])
  return build(Object.hasOwn(parsed, 'edits') ? parsed.edits : [parsed], inputs, p, tests)
}
// The smallest line-aligned replacement that is nonempty on both sides and unique in the source.
function hunk(from, to) {
  const a = from.split('\n'),
    b = to.split('\n')
  let head = 0,
    tail = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  while (tail < a.length - head && tail < b.length - head && a.at(-1 - tail) === b.at(-1 - tail)) tail++
  for (;;) {
    const before = a.slice(head, a.length - tail).join('\n'),
      after = b.slice(head, b.length - tail).join('\n')
    const whole = a.length - head - tail > 0 && b.length - head - tail > 0
    if (whole && before.trim() && from.indexOf(before) === from.lastIndexOf(before))
      return { before, after }
    if (!head && !tail) return { before: from, after: to }
    if (head) head--
    if (tail) tail--
  }
}
// A copy of the project, such as a worker's result, is untrusted input to the same rules.
// base: file digests when the copy was made. With it only the worker's own changes come back,
// and a file changed on both sides stops the import instead of reverting the user's edit.
// Where a worker leaves pictures of what it made.
export const shotFolder = 'fxtive-shots/'
// Where a worker says in its own words what requirement its change is for. Read as data, never a file of the project.
export const draftName = 'fxtive-draft.json'
export function fromCopy(p, copy, tests = [], open = [], base, limits = assetLimits) {
  const mb = (n) => Math.max(1, Math.ceil(n / 1048576))
  const mine = list(p),
    theirs = list(copy)
  ensure(!mine.limited && !theirs.limited, 'Rajaa projekti pienempään kansioon.')
  // A worker's screenshots are evidence shown beside the result, never a change to the project.
  const shots = theirs.assets.filter((n) => n.startsWith(shotFolder) && /\.(?:png|jpe?g|webp)$/i.test(n))
  for (const side of [mine, theirs]) for (const key of ['files', 'assets']) side[key] = side[key].filter((n) => !n.startsWith(shotFolder))
  for (const side of [mine, theirs]) side.files = side.files.filter((n) => n !== draftName)
  const known = new Set(mine.files),
    kept = new Set(theirs.files)
  const edits = [],
    inputs = [],
    clash = []
  for (const name of [...new Set([...mine.files, ...theirs.files])].sort()) {
    const src = known.has(name) ? read(p, name) : undefined,
      next = kept.has(name) ? read(copy, name) : undefined
    if (src?.digest === next?.digest) continue
    if (base) {
      const start = base.get(name)
      if (next?.digest === start) continue
      if (src?.digest !== start) {
        clash.push(name)
        continue
      }
    }
    if (!next) edits.push({ file: name, remove: true })
    else if (!src) edits.push({ file: name, create: next.text })
    else {
      inputs.push(src)
      edits.push({ file: name, ...hunk(src.text, next.text) })
    }
  }
  ensure(
    !clash.length,
    'Projekti on muuttunut työkopion teon jälkeen: ' + clash.slice(0, 5).join(', '),
  )
  // A new asset comes along by name and bytes. One that the project already has is never replaced
  // or removed here: undoing that would need a kept copy of the old bytes.
  const mineAssets = new Set(mine.assets)
  for (const name of theirs.assets) {
    const next = readAsset(copy, name)
    if (mineAssets.has(name)) {
      ensure(readAsset(p, name).digest === next.digest, 'Resurssin korvaamista ei vielä tueta: ' + name + '. Anna uudelle versiolle uusi nimi.')
      continue
    }
    // The limits are the person's own. The refusal says which setting to raise.
    ensure(next.size <= limits.file, 'Resurssi ' + name + ' on ' + mb(next.size) + ' Mt, raja on ' + mb(limits.file) + ' Mt. Nosta asetusta assets.fileMb, jos tiedosto kuuluu projektiin.')
    edits.push({ file: name, asset: { size: next.size, digest: next.digest, root: copy.root } })
  }
  const carried = edits.reduce((n, e) => n + (e.asset?.size || 0), 0)
  ensure(carried <= limits.total, 'Muutosjoukon resurssit ovat yhteensä ' + mb(carried) + ' Mt, raja on ' + mb(limits.total) + ' Mt. Nosta asetusta assets.totalMb tai tuo resurssit useammassa erässä.')
  ensure(edits.length, 'Työkopio ei sisällä muutoksia.')
  // Acceptance changes and implementation are separate change sets with separate approvals.
  const accepts = (e) => open.includes(e.file)
  const [first, second] = [edits.filter(accepts), edits.filter((e) => !accepts(e))]
  return {
    skipped: Math.max(0, theirs.other - mine.other),
    shots,
    acceptance: first.length ? build(first, inputs, p, tests, open, true) : undefined,
    work: second.length ? build(second, inputs, p, tests, [], true) : undefined,
  }
}
// wide: a work copy may bring more changes than a model reply and may remove files.
function build(edits, inputs, p, tests, open = [], wide = false) {
  ensure(
    Array.isArray(edits) && edits.length >= 1 && edits.length <= (wide ? 64 : 16),
    'Tarvitaan ' + (wide ? '1–64 muutosta.' : '1–16 korvausta.'),
  )
  const groups = new Map()
  for (const e of edits) {
    const { file, before, after } = e
    if (Object.hasOwn(e, 'remove')) {
      ensure(
        e.remove === true &&
          before === undefined &&
          after === undefined &&
          !groups.has(file) &&
          !isLocked(file, tests) &&
          wide,
        'Muutos ei kohdistu valittuun toteutustiedostoon.',
      )
      groups.set(file, { gone: read(p, file) })
      continue
    }
    if (Object.hasOwn(e, 'asset')) {
      const { size, digest, root } = e.asset
      ensure(
        wide && before === undefined && after === undefined && !groups.has(file) && !isLocked(file, tests) && Number.isSafeInteger(size) && size > 0 && typeof root === 'string' && /^[0-9a-f]{64}$/.test(digest),
        'Uusi resurssi ei kelpaa: ' + file,
      )
      absent(p, file, assetName)
      groups.set(file, { asset: { size, root }, digest })
      continue
    }
    if (Object.hasOwn(e, 'create')) {
      const text = e.create
      // The common refusal is said with its reason: a test or protected file nobody named a requirement for.
      ensure(!isLocked(file, tests) || open.includes(file), 'Uusi tiedosto ei kelpaa: ' + file + ' on testi tai suojattu tiedosto. Lisää uusi testitiedosto testiprofiilin fxtive.tests.json listaan node. Olemassa olevaa testiä saa muuttaa vain nimetylle vaatimukselle.')
      ensure(
        before === undefined &&
          after === undefined &&
          !groups.has(file) &&
          typeof text === 'string' &&
          text.trim() &&
          !text.includes('\0') &&
          text.isWellFormed() &&
          Buffer.byteLength(text) <= 128000,
        'Uusi tiedosto ei kelpaa: ' + file,
      )
      absent(p, file)
      groups.set(file, { text })
      continue
    }
    const input = inputs.find((f) => f.name === file)
    ensure(
      input && (!isLocked(file, tests) || open.includes(file)),
      'Muutos ei kohdistu valittuun toteutustiedostoon.',
    )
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
  for (const [name, { src, parts, text, gone, asset, digest }] of groups) {
    if (asset) {
      // No parts: the bytes stay in the work copy until approval and are named by their digest.
      changes.push({ name, created: true, asset, original: null, result: digest, parts: [] })
      continue
    }
    if (gone) {
      const part = { index: 0, before: gone.text, after: '', line: 1 }
      changes.push({ name, removed: true, original: gone.digest, result: null, parts: [part] })
      continue
    }
    if (!src) {
      const part = { index: 0, before: '', after: text, line: 1 }
      changes.push({ name, created: true, original: null, result: hash(text), parts: [part] })
      continue
    }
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
// The bytes behind an asset change, read again from the work copy and accepted only as approved.
export function assetBytes(f) {
  let now
  try {
    now = readAsset({ root: f.asset.root }, f.name)
  } catch {}
  ensure(now?.digest === f.result, 'Resurssi on muuttunut tai poistunut työkopiosta: ' + f.name + '. Tuo työkopio uudelleen.')
  return now.bytes
}
export function materialize(p, d, undo = false) {
  return d.changes.map((f) => {
    if (f.asset) {
      const base = { name: f.name, asset: true, before: '', after: '', old: '' }
      if (!undo) {
        absent(p, f.name, assetName)
        return { ...base, created: true, original: null, result: f.result, bytes: assetBytes(f) }
      }
      const now = readAsset(p, f.name)
      ensure(now.digest === f.result, 'Resurssi on muuttunut: ' + f.name)
      return { ...base, removed: true, original: now.digest, result: null, bytes: now.bytes }
    }
    if (f.removed) {
      if (undo) {
        absent(p, f.name)
        ensure(typeof f.old === 'string' && hash(f.old) === f.original, 'Sisältö ei täsmää')
        const back = { created: true, original: null, result: f.original }
        return { name: f.name, ...back, before: '', after: f.old, old: '' }
      }
      const now = read(p, f.name)
      ensure(now.digest === f.original, 'Tiedosto on muuttunut: ' + f.name)
      const gone = { removed: true, original: now.digest, result: null, after: '' }
      return { name: f.name, ...gone, before: now.text, old: now.text }
    }
    if (f.created) {
      const base = { name: f.name, before: '', old: '' }
      if (!undo) {
        absent(p, f.name)
        const after = f.parts[0].after
        ensure(hash(after) === f.result, 'Sisältö ei täsmää')
        return { ...base, created: true, original: null, result: f.result, after }
      }
      const now = read(p, f.name)
      ensure(now.digest === f.result, 'Tiedosto on muuttunut: ' + f.name)
      const gone = { removed: true, original: now.digest, result: null, after: '' }
      return { ...base, ...gone, before: now.text, old: now.text }
    }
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
