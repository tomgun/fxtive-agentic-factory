import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
export const hash = (s) => createHash('sha256').update(s).digest('hex')
export function ensure(ok, msg = 'Virheellinen pyyntö') {
  if (!ok) throw new Error(msg)
}
const ignored =
  /^(?:\.|node_modules$|vendor$|target$|dist$|build$|coverage$|out$|cache$|venv$|Pods$|DerivedData$|__pycache__$)/i
const privateName =
  /(credential|secret|passwd|password|token|keychain|id_rsa|private[._-]?key|^auth\.|^config\.local|^package-lock|^pnpm-lock|^yarn\.lock|\.min\.)/i
const allowed =
  /\.(?:md|txt|css|scss|html|vue|svelte|jsx?|tsx?|mjs|cjs|json|go|rs|cpp|hpp|c|h|cs|py|rb|sh|swift|java|kt|sql|ya?ml|toml|xml|dart|php|lua|gd|glsl|wgsl|graphql|proto|mod)$/i
function control(dir) {
  return fs.existsSync(path.join(dir, 'control/guest.py')) && fs.existsSync(path.join(dir, 'vm.go'))
}
export function project(input) {
  const root = fs.realpathSync(input)
  ensure(
    fs.statSync(root).isDirectory() &&
      root !== homedir() &&
      root !== '/' &&
      !root.startsWith(homedir() + '/.fxtive'),
    'Valitse yksittäinen projektikansio',
  )
  for (let dir = root; dir !== '/'; dir = path.dirname(dir))
    ensure(!control(dir), 'Ohjainrepo on rajattu pois. Käytä erillistä tuotantoprojektia.')
  return { root, name: path.basename(root), id: hash(root).slice(0, 24) }
}
function safe(n) {
  return n && !ignored.test(n) && !privateName.test(n) && !/[\x00-\x1f\\]/.test(n)
}
export function list(p) {
  const files = []
  let visited = 0,
    other = 0
  function walk(dir, base, depth) {
    if (depth > 20 || visited >= 30000 || control(dir)) return
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const d of entries) {
      if (++visited > 30000) break
      if (!safe(d.name) || d.isSymbolicLink()) continue
      const k = base + d.name
      if (d.isDirectory()) walk(path.join(dir, d.name), k + '/', depth + 1)
      else if (d.isFile() && allowed.test(k)) files.push(k)
      else if (d.isFile()) other++
    }
  }
  walk(p.root, '', 0)
  // other: files in readable folders that Fxtive does not read, such as images.
  return { files: files.sort(), limited: visited >= 30000, other }
}
export function read(p, name) {
  ensure(
    typeof name === 'string' && allowed.test(name) && name.split('/').every(safe),
    'Tiedostoa ei voi lukea',
  )
  const file = path.join(p.root, name)
  ensure(fs.realpathSync(file) === file && file.startsWith(p.root + '/'), 'Linkkejä ei seurata')
  for (let dir = path.dirname(file); dir !== p.root; dir = path.dirname(dir)) ensure(!control(dir))
  const s = fs.lstatSync(file)
  ensure(
    s.isFile() && s.nlink === 1 && s.size <= 128000,
    'Tarvitaan tavallinen enintään 128 kt tekstitiedosto ilman linkkejä.',
  )
  const buf = fs.readFileSync(file)
  ensure(
    !buf.includes(0) && buf.length <= 128000 && buf.toString().length > 0,
    'Tyhjä tai binäärimuotoinen tiedosto',
  )
  const text = buf.toString('utf8')
  ensure(Buffer.from(text).equals(buf), 'Tarvitaan UTF-8-teksti')
  return { name, text, digest: hash(text), mode: s.mode & 0o777 }
}
// Path of a new project file. Nothing may exist there and no link may lead to it.
export function absent(p, name) {
  ensure(
    typeof name === 'string' && allowed.test(name) && name.split('/').every(safe),
    'Tiedostoa ei voi luoda',
  )
  const file = path.join(p.root, name)
  let dir = path.dirname(file)
  while (!fs.lstatSync(dir, { throwIfNoEntry: false })) dir = path.dirname(dir)
  ensure(
    (dir === p.root || dir.startsWith(p.root + '/')) &&
      fs.realpathSync(dir) === dir &&
      fs.lstatSync(dir).isDirectory(),
    'Linkkejä ei seurata',
  )
  for (let d = dir; d !== p.root; d = path.dirname(d)) ensure(!control(d))
  ensure(!fs.lstatSync(file, { throwIfNoEntry: false }), 'Tiedosto on jo olemassa: ' + name)
  return file
}
export function change(reply, files) {
  const parts = reply.split('~~~fxtive\n')
  if (parts.length !== 2) return
  try {
    const { file, before, after } = JSON.parse(parts[1].split('\n~~~')[0])
    const src = files.find((f) => f.name === file)
    if (
      !src ||
      typeof before !== 'string' ||
      typeof after !== 'string' ||
      !before.trim() ||
      after === before ||
      after.includes('\0')
    )
      return
    const i = src.text.indexOf(before)
    if (i < 0 || src.text.indexOf(before, i + 1) >= 0) return
    const next = src.text.slice(0, i) + after + src.text.slice(i + before.length)
    if (!next.trim() || Buffer.byteLength(next) > 128000) return
    return {
      name: file,
      before,
      after,
      original: src.digest,
      result: hash(next),
      line: src.text.slice(0, i).split('\n').length,
    }
  } catch {
    return
  }
}
export function apply(p, patch, undo = false) {
  // A created file is removed only while it still holds exactly what was written.
  if (patch.created || patch.removed) {
    if (Boolean(patch.created) === undo) {
      const src = read(p, patch.name)
      ensure(
        src.digest === (undo ? patch.result : patch.original),
        'Tiedosto on muuttunut. Tee uusi ehdotus.',
      )
      fs.rmSync(path.join(p.root, src.name))
      return src.text
    }
    const text = patch.created ? patch.after : patch.old
    ensure(hash(text) === (patch.created ? patch.result : patch.original), 'Sisältö ei täsmää')
    const file = absent(p, patch.name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text, { flag: 'wx', mode: 0o644 })
    fs.chmodSync(file, 0o644)
    return ''
  }
  const src = read(p, patch.name)
  ensure(
    src.digest === (undo ? patch.result : patch.original),
    'Tiedosto on muuttunut. Tee uusi ehdotus.',
  )
  const text = undo ? patch.old : src.text.replace(patch.before, () => patch.after)
  ensure(hash(text) === (undo ? patch.original : patch.result), 'Sisältö ei täsmää')
  const file = path.join(p.root, src.name),
    temp = path.join(path.dirname(file), '.fxtive-' + randomUUID())
  try {
    fs.writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
    fs.chmodSync(temp, src.mode)
    ensure(read(p, src.name).digest === src.digest, 'Tiedosto muuttui')
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
  return src.text
}
