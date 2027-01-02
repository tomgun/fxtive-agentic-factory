// Local Git history for what Fxtive saves. Fixed git commands on the developer's own machine.
// Only push() at the end touches the network, and only when the person confirms what leaves. A folder without a repository is left exactly as it is,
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
    // A correction is one more commit on the branch. When the main line has moved, the branch is
    // rebuilt on top of it (a rebase): each round is made again as a commit of its own, and no
    // merge commit appears. A round that no longer fits the main line as it was made cannot be
    // made again, so the proposal then becomes one commit. Squashing happens when the task is saved.
    const tip = run(root, ['rev-parse', '--verify', '-q', 'refs/heads/' + branch + '^{commit}'], env)
    const prev = tip.status === 0 ? tip.stdout.trim() : ''
    const onto = run(root, ['rev-parse', '--abbrev-ref', 'HEAD'], env).stdout.trim()
    const want = tree.stdout.trim()
    const treeOf = (x) => git(['rev-parse', x + '^{tree}']).stdout.trim()
    let parent = head.stdout.trim(),
      rebased = false,
      squashed = false
    if (prev) {
      const has = run(root, ['merge-base', '--is-ancestor', parent, prev], env).status === 0
      if (has && treeOf(prev) === want) return { branch, id: prev.slice(0, 7), onto, files: changed, same: true }
      if (has) parent = prev
      else {
        rebased = true
        const fork = run(root, ['merge-base', parent, prev], env).stdout.trim()
        const rounds = fork ? run(root, ['rev-list', '--reverse', '--first-parent', fork + '..' + prev], env).stdout.split('\n').filter(Boolean) : []
        let at = parent
        for (const c of rounds) {
          // The change of one round, made on the new main line without a checkout. No round is a merge after this.
          const step = git(['merge-tree', '--write-tree', '--merge-base=' + c + '^', at, c])
          const into = step.status === 0 ? step.stdout.trim().split('\n')[0] : ''
          if (!/^[0-9a-f]{40,64}$/.test(into)) {
            squashed = true
            break
          }
          // A round whose change the main line already has adds nothing.
          if (into === treeOf(at)) continue
          const again = git(['commit-tree', into, '-p', at, '-m', plain(run(root, ['log', '-1', '--format=%B', c], env).stdout.trim() || later)])
          if (again.status !== 0) return { note: said(again) }
          at = again.stdout.trim()
        }
        if (!rounds.length) squashed = true
        if (!squashed) {
          parent = at
          if (treeOf(at) === want) {
            const put = run(root, ['branch', '-q', '-f', branch, at], env)
            if (put.status !== 0) return { note: said(put) }
            return { branch, id: at.slice(0, 7), onto, files: changed, rebased: true }
          }
        }
      }
    }
    const made = git(['commit-tree', want, '-p', parent, '-m', plain(prev && !squashed ? later : message)])
    if (made.status !== 0) return { note: said(made) }
    const moved = run(root, ['branch', '-q', '-f', branch, made.stdout.trim()], env)
    if (moved.status !== 0) return { note: said(moved) }
    return { branch, id: made.stdout.trim().slice(0, 7), onto, files: changed, ...(prev && !rebased ? { added: true } : {}), ...(rebased ? { rebased: true } : {}), ...(squashed ? { squashed: true } : {}) }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}
/** Whether a branch of Fxtive's own is there. */
export const has = (root, branch, env = {}) => own(branch) && inside(root, env) && run(root, ['rev-parse', '--verify', '-q', 'refs/heads/' + branch + '^{commit}'], env).status === 0
/** Removes a review branch of Fxtive's own. Any other branch is never touched. */
export function drop(root, branch, env = {}) {
  if (own(branch) && inside(root, env)) run(root, ['branch', '-q', '-D', branch], env)
}
const safe = (name) => typeof name === 'string' && /^[\w][\w./-]{0,120}$/.test(name) && !name.includes('..')
/**
 * How the pull request of one branch stands at GitHub, asked of the person's own tool. Reads only.
 * @returns {{ state: 'OPEN' | 'MERGED' | 'CLOSED', url: string } | undefined}
 */
export function pullRequest(root, branch, env = {}) {
  if (!inside(root, env) || !own(branch)) return undefined
  const r = spawnSync('gh', ['pr', 'view', branch, '--json', 'state,url', '--jq', '.state + " " + .url'], { cwd: root, encoding: 'utf8', timeout: 60000, env: { ...process.env, ...env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' } })
  const m = /^(OPEN|MERGED|CLOSED) (https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+)$/m.exec(r.stdout || '')
  return r.status === 0 && m ? { state: m[1], url: m[2] } : undefined
}
/**
 * Brings the checked-out branch up to its remote, and only forward: a branch that has gone its own
 * way, or a folder whose edits are in the way, is left exactly as it is and the refusal is told.
 * @returns {{ ok: true, lines: string[] } | { note: string } | undefined}
 */
export function pull(root, env = {}) {
  if (!inside(root, env)) return undefined
  const r = spawnSync('git', ['-C', root, 'pull', '--ff-only', '--no-rebase'], { encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' } })
  if (r.status !== 0) return { note: said(r) }
  return { ok: true, lines: plain(r.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 12).map((l) => l.slice(0, 300)) }
}
/**
 * Takes back a review branch of Fxtive's own from the remote: its open pull request is closed and the
 * branch is removed there. Only a branch Fxtive made, and only on the person's confirmed request.
 * @returns {{ closed: boolean, removed: boolean, note?: string } | undefined}
 */
export function retract(root, remote, branch, env = {}, comment = '') {
  if (!inside(root, env)) return undefined
  if (!own(branch) || !safe(remote)) return { closed: false, removed: false, note: 'Fxtive poistaa etärepossa vain oman fxtive/-alkuisen haaransa.' }
  const at = { cwd: root, encoding: 'utf8', timeout: 60000, env: { ...process.env, ...env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' } }
  const hub = /^(https:\/\/([^/@]*@)?|git@|ssh:\/\/git@)github\.com[:/]/.test(run(root, ['remote', 'get-url', '--push', remote], env).stdout.trim())
  const shut = hub ? spawnSync('gh', ['pr', 'close', branch, ...(comment ? ['--comment', plain(comment).slice(0, 2000)] : [])], at) : undefined
  const gone = spawnSync('git', ['-C', root, 'push', remote, '--delete', 'refs/heads/' + branch], at)
  return { closed: shut?.status === 0, removed: gone.status === 0, ...(gone.status === 0 ? {} : { note: said(gone) }) }
}
/**
 * What a push of one branch would send, read from the repository alone: nothing is fetched or sent.
 * Without a branch it is the checked-out one. The remote is the person's own: origin, or the only one.
 * @returns {{ remote: string, url: string, branch: string, tip: string, fresh: boolean, commits: { id: string, subject: string }[], more: boolean } | { note: string } | undefined}
 */
export function outgoing(root, branch, env = {}) {
  if (!inside(root, env)) return undefined
  const name = branch || run(root, ['symbolic-ref', '-q', '--short', 'HEAD'], env).stdout.trim()
  if (!safe(name)) return { note: branch ? 'Haaraa ei ole: ' + plain(String(branch)).slice(0, 80) : 'Repo ei ole millään haaralla.' }
  const tip = run(root, ['rev-parse', '--verify', '-q', 'refs/heads/' + name + '^{commit}'], env)
  if (tip.status !== 0) return { note: 'Haaraa ei ole: ' + name }
  const remotes = run(root, ['remote'], env).stdout.split('\n').filter(safe)
  const remote = remotes.includes('origin') ? 'origin' : remotes.length === 1 ? remotes[0] : ''
  if (!remote) return { note: remotes.length ? 'Etärepoja on useita eikä yksikään ole origin.' : 'Projektille ei ole määritetty etärepoa. Lisää se itse: git remote add origin OSOITE' }
  // A password written into the address stays out of what is shown.
  const url = plain(run(root, ['remote', 'get-url', '--push', remote], env).stdout.trim()).replace(/\/\/[^/@]*@/, '//')
  const known = run(root, ['rev-parse', '--verify', '-q', 'refs/remotes/' + remote + '/' + name + '^{commit}'], env)
  const fresh = known.status !== 0
  const log = run(root, ['log', '--format=%h%x09%s', '-n', '51', tip.stdout.trim(), '--not', ...(fresh ? ['--remotes=' + remote] : [known.stdout.trim()])], env)
  if (log.status !== 0) return { note: said(log) }
  const rows = log.stdout.split('\n').filter(Boolean).map((l) => ({ id: l.split('\t')[0], subject: plain(l.slice(l.indexOf('\t') + 1)).slice(0, 120) }))
  // Whether the push would replace commits the remote has: only a rebuilt review branch of Fxtive's own ever does.
  const rewrite = !fresh && own(name) && run(root, ['merge-base', '--is-ancestor', known.stdout.trim(), tip.stdout.trim()], env).status !== 0
  return { remote, url, branch: name, tip: tip.stdout.trim(), fresh, commits: rows.slice(0, 50), more: rows.length > 50, ...(rewrite ? { rewrite: true } : {}) }
}
/**
 * Sends one named commit as the tip of one branch. Never forced, so history at the remote is not
 * overwritten, and nothing is ever deleted there. The only command here that uses the network and
 * the person's own Git credentials; a question for a password fails instead of waiting.
 * @returns {{ ok: true, lines: string[] } | { note: string }}
 */
export function push(root, remote, branch, tip, env = {}) {
  if (!inside(root, env)) return { note: 'Projekti ei ole Git-repo.' }
  if (!safe(remote) || !safe(branch) || !/^[0-9a-f]{40}$/.test(String(tip))) return { note: 'Virheellinen push-kohde.' }
  // A review branch of Fxtive's own that was rebuilt replaces what the remote has, and only if the
  // remote still has what was last seen here. Any other branch is only ever added to.
  const known = run(root, ['rev-parse', '--verify', '-q', 'refs/remotes/' + remote + '/' + branch + '^{commit}'], env)
  const rewrite = own(branch) && known.status === 0 && run(root, ['merge-base', '--is-ancestor', known.stdout.trim(), tip], env).status !== 0
  const lease = rewrite ? ['--force-with-lease=refs/heads/' + branch + ':' + known.stdout.trim()] : []
  const r = spawnSync('git', ['-C', root, 'push', ...lease, remote, tip + ':refs/heads/' + branch], { encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' } })
  if (r.status !== 0) return { note: said(r) }
  return { ok: true, lines: plain(r.stderr || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 12).map((l) => l.slice(0, 300)) }
}
/**
 * How the project differs from a branch or commit, by reading Git alone: nothing is checked out,
 * fetched or written, and no diff program named in the repository's settings is run. Without a
 * target the folder as it is now is compared, so unsaved edits of tracked files count and new
 * untracked files do not. Only files Fxtive would read are named.
 * @param {(name: string) => boolean} readable
 * @returns {{ base: string, target: string | null, branches: string[], files: { name: string, added: number, removed: number }[], lines?: { kind: string, text: string }[], more?: boolean } | { note: string } | undefined}
 */
export function compare(root, { base, target, file, readable = () => true } = {}, env = {}) {
  if (!inside(root, env)) return undefined
  const branches = run(root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads'], env).stdout.split('\n').filter(safe)
  // The branch the repository started on, when the person named none.
  const first = base ?? (branches.includes('main') ? 'main' : branches.includes('master') ? 'master' : branches[0])
  const ref = (x) => safe(x) && run(root, ['rev-parse', '--verify', '-q', x + '^{commit}'], env).status === 0
  if (!first || !ref(first)) return { note: 'Vertailukohtaa ei ole: ' + plain(String(first ?? '')).slice(0, 80) }
  if (target !== undefined && !ref(target)) return { note: 'Vertailukohtaa ei ole: ' + plain(String(target)).slice(0, 80) }
  if (file !== undefined && !(typeof file === 'string' && readable(file) && !file.startsWith('-') && !file.split('/').includes('..'))) return { note: 'Tiedostoa ei voi verrata.' }
  const ends = [first, ...(target === undefined ? [] : [target])]
  const fixed = ['-c', 'core.quotepath=off', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames']
  const counted = run(root, [...fixed, '--numstat', ...ends, '--'], env)
  if (counted.status !== 0) return { note: said(counted) }
  const files = counted.stdout.split('\n').filter(Boolean).map((l) => l.split('\t')).map(([a, r, name]) => ({ name, added: Number(a) || 0, removed: Number(r) || 0 })).filter((f) => readable(f.name)).sort((x, y) => (x.name < y.name ? -1 : 1))
  const out = { base: first, target: target ?? null, branches, files }
  if (file === undefined) return out
  const shown = run(root, [...fixed, '--unified=3', ...ends, '--', file], env)
  if (shown.status !== 0) return { note: said(shown) }
  const rows = shown.stdout.split('\n').filter((l, i) => i > 3 || !/^(diff --git|index |--- |\+\+\+ |new file|deleted file)/.test(l)).filter((l) => !/^(diff --git|index |--- |\+\+\+ |new file mode|deleted file mode)/.test(l))
  if (rows.at(-1) === '') rows.pop()
  return { ...out, file, lines: rows.slice(0, 2000).map((l) => ({ kind: l.startsWith('+') ? 'plus' : l.startsWith('-') ? 'minus' : l.startsWith('@@') ? 'hunk' : 'same', text: plain(l).slice(0, 400) })), ...(rows.length > 2000 ? { more: true } : {}) }
}
/**
 * Opens a pull request for a review branch that is already at GitHub, with the person's own GitHub
 * tool and login: one fixed command, and one that is open already is only pointed to. Elsewhere
 * than GitHub nothing is done. The base is the checked-out branch.
 * @param {{ branch: string, title: string, body: string }} ask
 * @returns {{ url: string, existing?: true } | { note: string } | undefined}
 */
export function request(root, ask, env = {}) {
  if (!inside(root, env)) return undefined
  const remotes = run(root, ['remote'], env).stdout.split('\n').filter(safe)
  const remote = remotes.includes('origin') ? 'origin' : remotes.length === 1 ? remotes[0] : ''
  if (!remote || !/^(https:\/\/([^/@]*@)?|git@|ssh:\/\/git@)github\.com[:/]/.test(run(root, ['remote', 'get-url', '--push', remote], env).stdout.trim())) return undefined
  const base = run(root, ['symbolic-ref', '-q', '--short', 'HEAD'], env).stdout.trim()
  const title = plain(String(ask.title ?? '')).split('\n')[0].trim().slice(0, 120)
  if (!own(ask.branch) || !safe(base) || !title) return { note: 'Virheellinen PR-pyyntö.' }
  const gh = (args) => spawnSync('gh', args, { cwd: root, encoding: 'utf8', timeout: 60000, env: { ...process.env, ...env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' } })
  const link = (r) => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/m.exec(r.stdout || '')?.[0]
  const seen = gh(['pr', 'view', ask.branch, '--json', 'url', '--jq', '.url'])
  if (seen.error) return { note: 'GitHubin gh-komentoa ei löytynyt tai se ei käynnistynyt. PR:n voi avata itse GitHubissa.' }
  const body = plain(String(ask.body ?? '')).slice(0, 12000)
  // One that is open already gets the present name and description, so it says what the branch now holds.
  if (seen.status === 0 && link(seen)) {
    gh(['pr', 'edit', ask.branch, '--title', title, '--body', body])
    return { url: link(seen), existing: true }
  }
  const made = gh(['pr', 'create', '--head', ask.branch, '--base', base, '--title', title, '--body', body])
  if (made.status !== 0 || !link(made)) return { note: said(made) }
  return { url: link(made) }
}
