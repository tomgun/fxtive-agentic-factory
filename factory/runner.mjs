// Runs a project's own server for trying it out. The server is started inside a virtual machine
// from a throwaway copy of the files, and one of its ports is published on this machine's
// loopback. Nothing of the project is written, and the command is the person's own setting.
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { list, readAsset, textName, assetName, ensure } from './project.mjs'

/** Everything Fxtive reads or carries of a project or work copy, into a new folder. Returns the file count. */
export function copyFiles(source, dir) {
  const known = list(source)
  ensure(!known.limited, 'Rajaa projekti pienempään kansioon.')
  let total = 0
  for (const [names, kind] of [[known.files, textName], [known.assets, assetName]])
    for (const name of names) {
      const { bytes } = readAsset(source, name, kind)
      total += bytes.length
      ensure(total <= 1024 * 1024 * 1024, 'Projektin tiedostot ylittävät 1 Gt: palvelinta ei käynnistetä kopiosta.')
      const dest = path.join(dir, name)
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.writeFileSync(dest, bytes, { flag: 'wx' })
    }
  return known.files.length + known.assets.length
}
// Ports that browsers refuse to open whatever listens there. A server on one could not be tried.
const refused = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080])
const free = (port) =>
  new Promise((done) => {
    const probe = net.createServer()
    probe.once('error', () => done(false))
    probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)))
  })
// The published port accepts a connection before the server behind it is up. Ready means that a
// request gets bytes back, or that the server holds the connection open instead of dropping it.
const answers = (port) =>
  new Promise((done) => {
    const s = net.connect(port, '127.0.0.1')
    const end = (ok) => (s.destroy(), done(ok))
    const held = setTimeout(() => end(true), 1500)
    s.once('connect', () => s.write('GET / HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n'))
    s.once('data', () => (clearTimeout(held), end(true)))
    s.once('error', () => (clearTimeout(held), end(false)))
    s.once('close', () => (clearTimeout(held), done(false)))
  })
/**
 * @param {{ bin: string, ports: [number, number], minutes?: number, wait?: number, forward?: (port: number) => { remote?: string, notes: string[] } }} o
 */
export function createRunner({ bin, ports, minutes = 10080, wait = 60000, forward }) {
  const taken = new Set()
  return {
    async start({ source, command, guest }) {
      let port
      for (let n = ports[0]; n <= ports[1] && !port; n++) if (!taken.has(n) && !refused.has(n) && (await free(n))) port = n
      ensure(port, 'Vapaata porttia ei löytynyt väliltä ' + ports[0] + '–' + ports[1] + '. Pysäytä jokin käynnissä oleva palvelin.')
      taken.add(port)
      const dir = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), 'fx-run-'))
      let child,
        vm,
        out = '',
        over = false
      const clean = () => {
        taken.delete(port)
        fs.rmSync(dir, { recursive: true, force: true })
      }
      try {
        copyFiles(source, dir)
        child = spawn(bin, ['_factory-run', dir, String(port), String(guest), String(minutes)], { stdio: ['pipe', 'pipe', 'pipe'] })
      } catch (e) {
        clean()
        throw e
      }
      const exited = new Promise((done) => {
        child.once('error', () => ((over = true), done()))
        child.once('exit', () => ((over = true), done()))
      })
      for (const pipe of [child.stdout, child.stderr])
        pipe.on('data', (b) => {
          out = (out + b).slice(-4000)
          vm ||= /^fxtive-run (eng-[0-9a-f]{16})$/m.exec(out)?.[1]
        })
      child.stdin.end(command)
      const stop = async () => {
        // The machine is stopped by name, which also ends the command that runs in it.
        if (vm) await new Promise((done) => spawn(bin, ['_factory-stop', vm], { stdio: 'ignore' }).once('exit', done).once('error', done))
        if (!over) child.kill()
        await exited
      }
      exited.then(clean)
      const until = Date.now() + wait
      while (!over && Date.now() < until && !(vm && (await answers(port)))) await new Promise((r) => setTimeout(r, 250))
      if (over || !(await answers(port))) {
        const died = over
        await stop()
        const said = out.replace(/^fxtive-run .*$/m, '').trim().split('\n').slice(-8).join('\n')
        throw Error((died ? 'Palvelin sammui heti käynnistyksen jälkeen.' : 'Palvelin ei vastannut portissa ' + guest + ' ' + Math.round(wait / 1000) + ' sekunnissa.') + (said ? ' Tuloste: ' + said : ' Tarkista käynnistyskomento ja portti.'))
      }
      const told = forward ? forward(port) : { notes: [] }
      return { port, minutes, remote: told.remote, notes: told.notes, stop, exited, log: () => out.replace(/^fxtive-run .*$/m, '').trim() }
    },
  }
}
