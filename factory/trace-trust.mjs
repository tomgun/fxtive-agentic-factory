// Moving accepted state between machines without a server (fxtive-trust 1). Pure.
// A bundle is a copy of what one machine holds as accepted. It carries a seal against accidental
// damage, not a signature: whoever can write the file can write the seal. Its authority on another
// machine comes only from the person who looks at what it would add and confirms that.
import { cmp, digest } from './trace-model.mjs'
export const trustFormat = { name: 'fxtive-trust', version: 1 }
const body = (b) => ({ format: b.format, version: b.version, project: b.project, baseline: b.baseline, manual: b.manual, covers: b.covers, probes: b.probes })
// What is worth moving: the accepted baseline with its history, and statements a person made for
// a named content. A test run is left out: it is evidence of one machine and is cheap to repeat.
export function sealBundle(t, project) {
  if (!t.baseline) throw Error('Lähtötasoa ei ole vahvistettu, joten siirrettävää ei ole.')
  const b = body({ format: trustFormat.name, version: trustFormat.version, project, baseline: t.baseline, manual: t.manual || [], covers: t.covers || [], probes: t.probes || [] })
  return { ...b, seal: digest(b) }
}
export function readBundle(raw) {
  if (!raw || raw.format !== trustFormat.name || raw.version !== trustFormat.version) throw Error('Tuntematon siirtopaketti. Tuettu muoto on ' + trustFormat.name + ' ' + trustFormat.version + '.')
  const b = raw.baseline
  if (typeof raw.project !== 'string' || !raw.project || !b || typeof b.items !== 'object' || !Array.isArray(b.log) || !Array.isArray(b.tombstones) || ![raw.manual, raw.covers, raw.probes].every(Array.isArray))
    throw Error('Siirtopaketin pakollinen kenttä puuttuu.')
  if (raw.seal !== digest(body(raw))) throw Error('Siirtopaketti on vioittunut tai sitä on muokattu: tarkistussumma ei täsmää.')
  return raw
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// How the accepted state of another machine relates to this one. Both histories start from the
// same confirmed baseline when one continues the other. Decisions made on both sides since then
// are joined when they concern different things. Two decisions about the same thing are a conflict
// that only a person can settle, and nothing is taken in.
export function mergeTrust(local, bundle) {
  const theirs = bundle.baseline
  if (!local.baseline) return { state: 'new', incoming: theirs.log, conflicts: [], baseline: theirs }
  const mine = local.baseline
  let k = 0
  while (k < mine.log.length && k < theirs.log.length && same(mine.log[k], theirs.log[k])) k++
  // After the shared start the two histories are compared as sets: a decision both machines already
  // hold is the same decision wherever it stands in either history.
  const text = (rows) => new Set(rows.map((x) => JSON.stringify(x)))
  const ahead = theirs.log.slice(k).filter((x) => !text(mine.log.slice(k)).has(JSON.stringify(x))),
    own = mine.log.slice(k).filter((x) => !text(theirs.log.slice(k)).has(JSON.stringify(x)))
  if (!ahead.length) return { state: own.length ? 'behind' : 'same', incoming: [], conflicts: [], baseline: mine }
  // Histories that share nothing belong to two separately confirmed baselines.
  if (!k) return { state: 'unrelated', incoming: ahead, conflicts: ['*'], baseline: mine }
  const keys = (rows) => new Set(rows.map((x) => x.key))
  const conflicts = [...keys(ahead)].filter((key) => keys(own).has(key)).sort(cmp)
  if (conflicts.length) return { state: 'conflict', incoming: ahead, conflicts, baseline: mine }
  const items = { ...mine.items }
  for (const key of keys(ahead)) {
    if (Object.hasOwn(theirs.items, key)) items[key] = theirs.items[key]
    else delete items[key]
    // An accepted criterion brings its requirement along, as it does when it is accepted here.
    const req = 'requirement:' + key.slice(key.indexOf(':') + 1).split('/')[0]
    if (key.startsWith('criterion:') && !Object.hasOwn(items, req) && Object.hasOwn(theirs.items, req)) items[req] = theirs.items[req]
  }
  // Guards and settings follow the side that moved them. Where only the other side has an entry, it is taken.
  for (const [key, v] of Object.entries(theirs.items)) if (!Object.hasOwn(items, key) && !keys(own).has(key) && !/^(?:criterion|requirement):/.test(key)) items[key] = v
  return {
    state: own.length ? 'merged' : 'ahead',
    incoming: ahead,
    conflicts: [],
    baseline: { ...mine, items, tombstones: [...new Set([...mine.tombstones, ...theirs.tombstones])].sort(cmp), log: [...mine.log, ...ahead], files: own.length ? mine.files : theirs.files, edges: own.length ? mine.edges : theirs.edges },
  }
}
// Statements by a person, joined without duplicates. They are bound to a content and a version, so
// one that does not fit this machine's files simply never counts.
export const mergeRows = (mine = [], theirs = []) => {
  const seen = new Set(mine.map((x) => JSON.stringify(x)))
  return [...mine, ...theirs.filter((x) => !seen.has(JSON.stringify(x)))].slice(-500)
}
