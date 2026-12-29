// Local Git history for what Fxtive saves. Fixed git commands on the developer's own machine:
// no network, no remote, no credentials. A folder without a repository is left exactly as it is,
// and a refused commit is told to the user instead of stopping the save that already happened.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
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
const own = (branch) => /^fxtive\/[\w.-]{1,80}$/.test(branch) && !branch.includes('..')
/**
 * Shows proposed file contents as one commit on a branch of Fxtive's own, built on the present HEAD.
 * Nothing is checked out: the folder, the index and the current branch stay exactly as they are,
 * and no hook runs, because nothing is saved yet. Shown again, the branch is built anew.
 * @param {{ name: string, text?: string | null, bytes?: Buffer }[]} files null removes the file, bytes is an asset written as it is
 * @returns {{ branch: string, id: string, onto: string, files: string[] } | { note: string } | undefined}
 */
export function review(root, branch, files, message, env = {}, later = message) {
  if (!inside(root, env)) return undefined
  if (!own(branch)) return { note: 'Fxtive kirjoittaa vain fxtive/-alkuisen haaran.' }
  const head = run(root, ['rev-parse', '--verify', '-q', 'HEAD^{commit}'], env)
  if (head.status !== 0) return { note: 'Repossa ei ole vielä yhtään committia.' }
  if (files.some((f) => typeof f.name !== 'string' || !f.name || path.isAbsolute(f.name) || f.name.split(/[\\/]/).some((x) => x === '..' || x === '.git' || !x))) return { note: 'Virheellinen tiedostonimi.' }
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'fxtive-index-'))
  // A private index: the person's own staged work is never read or changed.
  const own_ = { ...env, GIT_INDEX_FILE: path.join(scratch, 'index') }
  const git = (args, input) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 20000, input, env: { ...process.env, ...own_, GIT_TERMINAL_PROMPT: '0' } })
  try {
    let r = git(['read-tree', 'HEAD'])
    for (const f of files) {
      if (r.status !== 0) break
      if (f.text === null) r = git(['update-index', '--force-remove', '--', f.name])
      else {
        const blob = git(['hash-object', '-w', '--stdin'], f.bytes ?? f.text)
        const mode = /^(100755) /.exec(git(['ls-tree', 'HEAD', '--', f.name]).stdout)?.[1] || '100644'
        r = blob.status !== 0 ? blob : git(['update-index', '--add', '--cacheinfo', mode + ',' + blob.stdout.trim() + ',' + f.name])
      }
    }
    if (r.status !== 0) return { note: said(r) }
    const tree = git(['write-tree'])
    if (tree.status !== 0) return { note: said(tree) }
    const changed = git(['diff-tree', '-r', '--name-only', 'HEAD', tree.stdout.trim()]).stdout.split('\n').filter(Boolean).sort()
    if (!changed.length) return { note: 'Ehdotuksessa ei ole muutoksia nykyiseen tilaan.' }
    // A branch that is already there is only added to: a correction is one more commit on it, and a
    // main line that moved comes in as a merge. Squashing happens when the task is saved.
    const tip = run(root, ['rev-parse', '--verify', '-q', 'refs/heads/' + branch + '^{commit}'], env)
    const prev = tip.status === 0 ? tip.stdout.trim() : ''
    const onto = run(root, ['rev-parse', '--abbrev-ref', 'HEAD'], env).stdout.trim()
    let parents = [head.stdout.trim()]
    if (prev) {
      const has = run(root, ['merge-base', '--is-ancestor', parents[0], prev], env).status === 0
      if (has && git(['rev-parse', prev + '^{tree}']).stdout.trim() === tree.stdout.trim()) return { branch, id: prev.slice(0, 7), onto, files: changed, same: true }
      parents = has ? [prev] : [prev, parents[0]]
    }
    const made = git(['commit-tree', tree.stdout.trim(), ...parents.flatMap((x) => ['-p', x]), '-m', plain(prev ? later : message)])
    if (made.status !== 0) return { note: said(made) }
    const moved = run(root, ['branch', '-q', '-f', branch, made.stdout.trim()], env)
    if (moved.status !== 0) return { note: said(moved) }
    return { branch, id: made.stdout.trim().slice(0, 7), onto, files: changed, ...(prev ? { added: true } : {}) }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}
/** Removes a review branch of Fxtive's own. Any other branch is never touched. */
export function drop(root, branch, env = {}) {
  if (own(branch) && inside(root, env)) run(root, ['branch', '-q', '-D', branch], env)
}
