// Local Git history for what Fxtive saves. Fixed git commands on the developer's own machine:
// no network, no remote, no credentials. A folder without a repository is left exactly as it is,
// and a refused commit is told to the user instead of stopping the save that already happened.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const run = (root, args, env = {}) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 20000, env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' } })
const said = (r) => (r.error ? 'git ei käynnistynyt: ' + r.error.message : (r.stderr || r.stdout || 'git epäonnistui').trim().split('\n').slice(0, 3).join(' · ').slice(0, 300))
const plain = (s) => String(s).replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '')
const inside = (root, env) => {
  const r = run(root, ['rev-parse', '--is-inside-work-tree'], env)
  return r.status === 0 && r.stdout.trim() === 'true'
}
/**
 * Commits exactly the named files as they are now. Other staged or unstaged work stays where it was.
 * @returns {{ id: string, files: string[] } | { note: string } | undefined} undefined: no repository or nothing changed
 */
export function commit(root, names, message, env = {}) {
  if (!inside(root, env)) return undefined
  const known = names.filter((n) => fs.existsSync(path.join(root, n)) || run(root, ['ls-files', '--error-unmatch', '--', n], env).status === 0)
  if (!known.length) return undefined
  const added = run(root, ['add', '-A', '--', ...known], env)
  if (added.status !== 0) return { note: said(added) }
  const files = run(root, ['diff', '--cached', '--name-only', '--', ...known], env).stdout.split('\n').filter(Boolean).sort()
  if (!files.length) return undefined
  const made = run(root, ['commit', '-q', '-m', plain(message), '--', ...files], env)
  if (made.status !== 0) return { note: said(made) }
  return { id: run(root, ['rev-parse', '--short', 'HEAD'], env).stdout.trim(), files }
}
/** A repository for a new project and its first commit. A folder already inside a repository is left alone. */
export function start(root, names, message, env = {}) {
  if (inside(root, env)) return undefined
  const made = run(root, ['init', '-q'], env)
  if (made.status !== 0) return { note: said(made) }
  return commit(root, names, message, env) || { note: 'Ensimmäistä committia ei syntynyt.' }
}
