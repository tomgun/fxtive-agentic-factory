// Opens the person's own map program (Software Atlas) on one project's exported view. The program
// is a tool the person installed and named in their settings, never a file of a project. It is
// started without a shell on this machine, reads only the view written here, and listens on
// loopback. Nothing of the project is given to it, and it makes no analysis: that is its own work.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { ensure } from './project.mjs'

/**
 * @param {{ program: string, dir: string, python?: string, wait?: number }} o
 */
export function createAtlas({ program, dir, python = 'python3', wait = 20000 }) {
  const open = new Map()
  const stop = async (key) => {
    const now = open.get(key)
    open.delete(key)
    await now?.end()
  }
  return {
    running: (key) => open.get(key)?.view ?? null,
    stop,
    close: () => Promise.allSettled([...open.keys()].map(stop)),
    async open({ key, text, focus }) {
      ensure(typeof key === 'string' && /^[\w-]{1,64}$/.test(key), 'Virheellinen projektin tunniste.')
      await stop(key)
      const home = path.join(dir, key),
        work = path.join(home, 'work'),
        file = path.join(home, 'trace.json')
      fs.mkdirSync(work, { recursive: true, mode: 0o700 })
      // Written beside and moved into place, so the program never reads half a view.
      const part = file + '.' + process.pid + '.part'
      fs.writeFileSync(part, text, { mode: 0o600 })
      fs.renameSync(part, file)
      const child = spawn(python, [program, 'open', '--workspace', work, '--trace', file, ...(focus ? ['--focus', focus] : []), '--no-browser'], { cwd: work, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = '',
        over = false
      const exited = new Promise((done) => {
        child.once('error', (e) => ((over = true), (out += e.message), done()))
        child.once('exit', () => ((over = true), done()))
      })
      for (const pipe of [child.stdout, child.stderr]) pipe.on('data', (b) => (out = (out + b).slice(-4000)))
      const end = async () => {
        if (!over) child.kill()
        await exited
      }
      // The address is the program's own first line. Only one on this machine is passed on.
      const told = () => /^Software Atlas: (http:\/\/127\.0\.0\.1:\d{1,5}\/[\w-]+\/)$/m.exec(out)?.[1]
      const until = Date.now() + wait
      while (!over && !told() && Date.now() < until) await new Promise((r) => setTimeout(r, 50))
      const url = told()
      if (over || !url) {
        const died = over
        await end()
        const said = out.trim().split('\n').slice(-6).join('\n')
        throw Error((died ? 'Atlas sammui heti käynnistyksen jälkeen.' : 'Atlas ei antanut osoitetta ' + Math.ceil(wait / 1000) + ' sekunnissa.') + (said ? ' Tuloste: ' + said : ' Tarkista asetusten atlas.path.'))
      }
      const entry = { view: { url, work, focus: focus || null }, end }
      open.set(key, entry)
      exited.then(() => open.get(key) === entry && open.delete(key))
      return entry.view
    },
  }
}
