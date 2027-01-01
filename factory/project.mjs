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
export const textName =
  /\.(?:md|txt|css|scss|html|vue|svelte|jsx?|tsx?|mjs|cjs|json|go|rs|cpp|hpp|c|h|cs|py|rb|sh|swift|java|kt|sql|ya?ml|toml|xml|dart|php|lua|gd|glsl|wgsl|graphql|proto|mod)$/i
// Files a project carries that Fxtive never reads as text: pictures, models, sound, fonts, video.
export const assetName = /\.(?:png|jpe?g|webp|gif|avif|ico|svg|glb|ogg|mp3|wav|m4a|flac|woff2?|ttf|otf|mp4|webm)$/i
// Roomy defaults for what one import may carry. The settings can change them (assets.fileMb, assets.totalMb).
export const assetLimits = { file: 100 * 1024 * 1024, total: 512 * 1024 * 1024 }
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
// What a project leaves out of Git it leaves out of here too: a local file with an ordinary name
// (a key file, a database dump) must not reach a model or a worker because its name looked harmless.
// The rules of one .gitignore, for paths below the folder it lies in. Read as Git reads them:
// a later rule wins, ! takes back, a trailing / means a folder, and a rule with a / inside is
// tied to its own folder. A rule file that is a link, or over 64 kB, gives no rules.
function rulesOf(dir, base) {
  const file = path.join(dir, '.gitignore')
  const s = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!s?.isFile() || s.size > 65536) return []
  const out = []
  for (let line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue
    // Spaces at the end count only when escaped.
    line = line.replace(/(?<!\\)\s+$/, '')
    const neg = line.startsWith('!')
    if (neg) line = line.slice(1)
    const folder = line.endsWith('/')
    if (folder) line = line.slice(0, -1)
    if (!line) continue
    const tied = line.includes('/')
    if (line.startsWith('/')) line = line.slice(1)
    let re = ''
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '\\' && i + 1 < line.length) re += line[++i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
      else if (ch === '*' && line[i + 1] === '*') {
        const whole = (i === 0 || line[i - 1] === '/') && (i + 2 === line.length || line[i + 2] === '/')
        if (whole && line[i + 2] === '/') ((re += '(?:.*/)?'), (i += 2))
        else ((re += '.*'), (i += 1))
      } else if (ch === '*') re += '[^/]*'
      else if (ch === '?') re += '[^/]'
      else if (ch === '[') {
        const end = line.indexOf(']', i + 2)
        if (end < 0) re += '\\['
        else {
          const body = line.slice(i + 1, end)
          re += '[' + (body[0] === '!' ? '^' + body.slice(1) : body).replace(/\\/g, '\\\\') + ']'
          i = end
        }
      } else re += ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    }
    try {
      out.push({ base, neg, folder, re: new RegExp('^' + (tied ? '' : '(?:.*/)?') + re + '$') })
    } catch {
      // A rule that cannot be read leaves nothing out.
    }
  }
  return out
}
const leftOut = (rules, name, isDir) => {
  let out = false
  for (const r of rules) if (name.startsWith(r.base) && (isDir || !r.folder) && r.re.test(name.slice(r.base.length))) out = !r.neg
  return out
}
/** Whether a path of the project is left out by the .gitignore files on its way, itself or through a folder above it. */
export function ignoredPath(p, name) {
  const parts = name.split('/')
  let rules = [],
    dir = p.root,
    base = ''
  for (let i = 0; i < parts.length; i++) {
    rules = [...rules, ...rulesOf(dir, base)]
    base += parts[i]
    if (leftOut(rules, base, i < parts.length - 1)) return true
    dir = path.join(dir, parts[i])
    base += '/'
  }
  return false
}
/** Whether a path is one Fxtive would read or carry at all, by its name alone. */
export const readable = (name) => typeof name === 'string' && (textName.test(name) || assetName.test(name)) && name.split('/').every(safe)
export function list(p) {
  const files = [],
    assets = []
  let visited = 0,
    other = 0
  function walk(dir, base, depth, above = []) {
    if (depth > 20 || visited >= 30000 || control(dir)) return
    const rules = [...above, ...rulesOf(dir, base)]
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
      if (rules.length && leftOut(rules, k, d.isDirectory())) continue
      if (d.isDirectory()) walk(path.join(dir, d.name), k + '/', depth + 1, rules)
      else if (d.isFile() && textName.test(k)) files.push(k)
      else if (d.isFile() && assetName.test(k)) assets.push(k)
      else if (d.isFile()) other++
    }
  }
  walk(p.root, '', 0)
  // assets: carried by name and bytes, never read as text. other: files Fxtive does not handle at all.
  return { files: files.sort(), limited: visited >= 30000, other, assets: assets.sort() }
}
export function read(p, name) {
  ensure(
    typeof name === 'string' && textName.test(name) && name.split('/').every(safe),
    'Tiedostoa ei voi lukea',
  )
  ensure(!ignoredPath(p, name), 'Tiedostoa ei voi lukea')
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
// The bytes of an asset file, from the project or from a work copy. Never a link, never empty.
// kind: which names are taken. The preview reads a text file this way too, whatever its size.
export function readAsset(p, name, kind = assetName) {
  ensure(typeof name === 'string' && kind.test(name) && name.split('/').every(safe) && !ignoredPath(p, name), 'Resurssi ei kelpaa: ' + name)
  const file = path.join(p.root, name)
  const s = fs.lstatSync(file, { throwIfNoEntry: false })
  ensure(
    s?.isFile() && s.nlink === 1 && s.size > 0 && fs.realpathSync(file) === file && file.startsWith(p.root + '/'),
    'Resurssi ei kelpaa: ' + name + '. Tarvitaan tavallinen tiedosto, joka ei ole tyhjä eikä linkki.',
  )
  for (let dir = path.dirname(file); dir !== p.root; dir = path.dirname(dir)) ensure(!control(dir))
  const bytes = fs.readFileSync(file)
  ensure(bytes.length === s.size, 'Resurssi muuttui luettaessa: ' + name)
  return { name, bytes, digest: hash(bytes), size: bytes.length }
}
// Path of a new project file. Nothing may exist there and no link may lead to it.
export function absent(p, name, kind = textName) {
  ensure(
    typeof name === 'string' && kind.test(name) && name.split('/').every(safe),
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
  // An asset is written whole from the bytes that were approved, and removed only while it still holds them.
  if (patch.asset) {
    if (Boolean(patch.created) === undo) {
      const src = readAsset(p, patch.name)
      ensure(src.digest === (undo ? patch.result : patch.original), 'Tiedosto on muuttunut. Tee uusi ehdotus.')
      fs.rmSync(path.join(p.root, src.name))
      return ''
    }
    ensure(Buffer.isBuffer(patch.bytes) && hash(patch.bytes) === (patch.created ? patch.result : patch.original), 'Sisältö ei täsmää')
    const file = absent(p, patch.name, assetName)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, patch.bytes, { flag: 'wx', mode: 0o644 })
    fs.chmodSync(file, 0o644)
    return ''
  }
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
