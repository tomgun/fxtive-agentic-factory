// Application commands. No HTTP, SQLite, provider or process-launch imports.
import { project, list, read, ensure, hash } from './project.mjs'
import { suggest, workFor, canWrite, stopReason, overview } from './workflow.mjs'
import {
  verify,
  profile,
  snapshot,
  widened,
  configName,
  workCopy,
  workTree,
  baseOf,
} from './verify.mjs'
import { batch, fromCopy, visible, commitBatch, materialize } from './batch.mjs'

export const protocol = 1
const base = ['init', 'list', 'read', 'profile', 'context', 'verify', 'status']
const history = [
  'get',
  'new',
  'import',
  'find',
  'quota',
  'pin',
  'rename',
  'archive',
  'fork',
  'stop',
  'preview',
  'send',
]
// Upgrade single-file proposals in memory, retaining the old undo snapshot.
function upgrade(p, c) {
  for (const m of c.body)
    if (m.patch && !m.batch) {
      const { name, original, result, old, before, after, line, applied } = m.patch
      let src = old || ''
      if (!old)
        try {
          const current = read(p, name)
          if (current.digest === original) src = current.text
        } catch {}
      m.batch = {
        id: hash(JSON.stringify([name, original, result])),
        applied,
        changes: [
          {
            name,
            original,
            result,
            old,
            parts: [{ before, after, line, index: src.indexOf(before) }],
          },
        ],
      }
      delete m.patch
    }
  return c
}
export function createEngine({
  projects,
  db,
  models = ['manual'],
  edit = false,
  allowNode = false,
  invoke,
  authenticate,
  waitForReply = false,
  audit,
}) {
  const operations = [
    ...base,
    ...(audit ? ['audit'] : []),
    ...(db ? history : []),
    ...(db && edit ? ['apply', 'undo', 'candidate', 'workcopy', 'worktree'] : []),
    ...(authenticate && models.includes('fable') ? ['auth'] : []),
  ]
  const running = new Map(),
    pending = new Map(),
    lastRun = new Map()
  let closed = false
  async function close() {
    closed = true
    for (const c of running.values()) c.abort()
    await Promise.allSettled([...pending.values()])
  }
  const used = (c) => c.body.filter((m) => m.charged).length
  const publicChat = (c) => ({
    ...c,
    used: used(c),
    body: c.body.map(({ patch, batch, ...m }) => ({
      ...m,
      batch: visible(batch),
      stop: batch && stopReason(m.report, m.trail),
      patch: patch && { ...patch, old: undefined },
    })),
    busy: running.has(c.id),
  })
  async function action(a) {
    ensure(!closed, 'Moottori on suljettu.')
    ensure(a && (a.v === undefined || a.v === protocol), 'Tuntematon protokollaversio.')
    ensure(operations.includes(a.op), 'Tuntematon tai estetty komento.')
    if (a.op === 'init')
      return { protocol, operations, projects, models, edit: !!db && edit, allowNode, history: !!db }
    ensure(db || !a.id, 'Historia ei ole käytössä.')
    const p = projects.find((x) => x.id === a.project)
    ensure(p)
    if (a.op === 'profile') return profile(p)
    if (a.op === 'context')
      return suggest(p, a.id ? db.get(p, a.id) : { id: '', body: [], rev: 0 }, {
        model: 'manual',
        files: [],
        ...a,
      })
    if (a.op === 'verify' && !a.id) {
      const report = await verify(p, null, allowNode)
      if (!report.missing) lastRun.set(p.id, report)
      return report
    }
    if (a.op === 'status') {
      const last = lastRun.get(p.id)
      return {
        ...overview(p),
        last: last && { ok: last.ok, at: last.at, current: last.digest === snapshot(p).digest },
      }
    }
    if (a.op === 'list') return { chats: db ? db.list(p) : [], ...list(p) }
    if (a.op === 'find') return db.search(p, a.query)
    if (a.op === 'read') return read(p, a.name)
    if (a.op === 'import') {
      const data = a.data
      ensure(
        data?.format === 'fxtive-chat-v1' &&
          typeof data.title === 'string' &&
          data.title.length <= 100 &&
          Array.isArray(data.messages) &&
          data.messages.length <= 1000,
        'Tuntematon keskustelu',
      )
      const body = data.messages.map((m) => {
        ensure(
          ['assistant', 'user', 'note'].includes(m.role) &&
            typeof m.text === 'string' &&
            m.text.length <= 100000 &&
            Number.isSafeInteger(m.at),
          'Virheellinen viesti',
        )
        return { role: m.role, text: m.text, at: m.at, model: 'manual' }
      })
      return publicChat(db.create(p, data.title, body))
    }
    if (a.op === 'new') return publicChat(db.create(p, 'Uusi keskustelu'))
    if (a.op === 'workcopy') return workCopy(p, a.dir)
    if (a.op === 'worktree') return workTree(p, a.dir, a.branch)
    if (a.op === 'auth') {
      ensure(models.includes('fable'))
      return authenticate()
    }
    if (a.op === 'audit') {
      ensure(['plan', 'strict', 'sources'].includes(a.level))
      return audit(p, a.level)
    }
    const c = upgrade(p, db.get(p, a.id))
    if (a.op === 'get') return publicChat(c)
    if (a.op === 'stop') {
      running.get(c.id)?.abort()
      return { ok: true }
    }
    ensure(!running.has(c.id), 'Vastaus on kesken')
    ensure(c.rev === a.rev, 'Keskustelu muuttui. Lataa se uudelleen.')
    if (a.op === 'quota') {
      ensure(Number.isInteger(a.amount) && a.amount >= 0 && a.amount <= 12)
      c.quota = used(c) + a.amount
    } else if (a.op === 'pin') {
      const m = c.body[a.index]
      ensure(m && ['assistant', 'note', 'user'].includes(m.role))
      m.pinned = !m.pinned
    } else if (a.op === 'rename') {
      ensure(typeof a.title === 'string' && a.title.trim() && a.title.length <= 100)
      c.title = a.title.trim()
    } else if (a.op === 'archive') c.archived = 1 - c.archived
    else if (a.op === 'fork') {
      ensure(Number.isInteger(a.index) && c.body[a.index])
      return publicChat(
        db.create(
          p,
          ('Haara · ' + c.title).slice(0, 100),
          c.body
            .slice(0, a.index + 1)
            .map(({ patch, batch, report, trail, ...m }) => ({ ...m, charged: false })),
        ),
      )
    } else if (a.op === 'verify') {
      const m = c.body[a.index]
      ensure(m?.batch && !m.batch.applied && !m.superseded, 'Ehdotus ei ole aktiivinen.')
      const controller = new AbortController()
      running.set(c.id, controller)
      try {
        m.report = await verify(p, m.batch, allowNode, controller.signal)
        m.report.stop = stopReason(m.report, m.trail)
        return publicChat(db.save(c))
      } finally {
        running.delete(c.id)
      }
    } else if (a.op === 'candidate') {
      // Nothing is written here. The change set waits for verify and apply like any proposal.
      ensure(!c.archived && typeof a.dir === 'string' && a.dir.length <= 4000)
      const copy = project(a.dir)
      ensure(copy.root !== p.root, 'Valitse eri kansio kuin projekti.')
      const cfg = profile(p),
        ids = a.changes || []
      const open = widened(cfg, profile(copy), ids, new Set(list(p).files))
      const base = baseOf(copy)
      const { acceptance, work, skipped } = fromCopy(
        p,
        copy,
        cfg.locked,
        ids.length ? [...open, configName] : [],
        base,
      )
      const add = (proposal, label) =>
        proposal &&
        c.body.push({
          role: 'assistant',
          model: 'työkopio',
          text:
            label +
            ' työkopiosta ' +
            copy.name +
            ' · ' +
            proposal.changes.length +
            ' tiedostoa' +
            (base ? ', verrattu työkopion lähtötilaan' : '') +
            (skipped
              ? '. Työkopiossa on ' +
                skipped +
                ' uutta tiedostoa, joita Fxtive ei lue (esimerkiksi kuvat). Ne eivät tule mukaan.'
              : ''),
          at: Date.now(),
          batch: proposal,
          trail: [],
        })
      // The operator named these requirements before the work. Only their tests may change.
      if (acceptance) acceptance.accept = ids
      add(acceptance, 'Hyväksymisehdon muutos (' + ids.join(', ') + ')')
      add(work, 'Muutosjoukko')
    } else if (a.op === 'apply' || a.op === 'undo') {
      const m = c.body[a.index],
        d = m?.batch,
        undo = a.op === 'undo'
      ensure(
        edit && d && !m.superseded && Boolean(d.applied) === undo && a.digest === d.id,
        'Väärä ehdotus tai kirjoitusoikeus puuttuu.',
      )
      if (!undo) canWrite(p, d, m.report, a.untested, allowNode)
      const ready = materialize(p, d, undo)
      if (!undo) ready.forEach((f, i) => (d.changes[i].old = f.old))
      db.save(c)
      commitBatch(p, d, undo)
      d.applied = !undo
    } else if (a.op === 'preview' || a.op === 'send') {
      ensure(models.includes(a.model) && !c.archived)
      const work = workFor(p, c, a)
      if (a.op === 'preview')
        return {
          ...work,
          files: undefined,
          selected: work.files.map(({ name, start, end }) => ({ name, start, end })),
        }
      if (work.mode !== 'note')
        ensure(a.digest === work.digest, 'Lähde tai keskustelu muuttui. Esikatsele uudelleen.')
      const manual = work.model === 'manual'
      if (!manual && work.mode !== 'note')
        ensure(used(c) < c.quota, 'Kutsuraja täynnä. Avaa Rajat ja päätä jatkosta.')
      if (manual && work.mode !== 'note')
        ensure(
          typeof a.answer === 'string' && a.answer.trim() && a.answer.length <= 100000,
          'Liitä vastaus.',
        )
      // Another process may be waiting for a reply here. A lost call stops blocking after 15 minutes.
      const open = c.body.findLast((m) => m.role === 'pending')
      if (!manual && work.mode !== 'note')
        ensure(
          !open || Date.now() - open.at > 15 * 60000,
          'Tässä keskustelussa on mallikutsu kesken toisessa ikkunassa. Odota vastausta tai yritä uudelleen, kun aloituksesta on 15 minuuttia.',
        )
      if (!c.body.length && c.title === 'Uusi keskustelu')
        c.title = work.text.trim().split('\n')[0].slice(0, 60)
      c.body.push({
        role: work.mode === 'note' ? 'note' : 'user',
        text: work.text,
        task: work.task,
        model: work.model,
        at: Date.now(),
        files: work.files.map((f) => (f.start ? f.name + ' L' + f.start + '–' + f.end : f.name)),
        sent: work.sent,
        bytes: work.bytes,
        pins: work.pins,
        charged: !manual && work.mode !== 'note',
      })
      if (work.mode !== 'note') {
        if (a.repair != null) c.body[a.repair].superseded = true
        const controller = new AbortController()
        // Only one writer can save from this revision, so it identifies the call in this chat.
        const call = c.rev
        c.body.push({
          role: 'pending',
          text: 'Vastaus jäi kesken. Lähetystä ei uusita automaattisesti.',
          at: Date.now(),
          model: work.model,
          call,
        })
        db.save(c)
        running.set(c.id, controller)
        const finish = async () => {
          let message
          try {
            const { text, actual, usage } = manual
              ? { text: a.answer }
              : await invoke(work.model, work.prompt, controller.signal)
            ensure(!controller.signal.aborted && text.trim(), 'Vastaus keskeytettiin tai jäi tyhjäksi.')
            let proposal, problem
            if (work.mode === 'edit') {
              try {
                proposal = batch(text, work.files, p, profile(p).locked)
                if (a.repair != null) {
                  const prior = c.body[a.repair]
                  if (proposal.id === prior.batch.id) {
                    problem = 'Sama ehdotus toistui. Korjaus pysäytettiin.'
                    proposal = undefined
                  }
                }
              } catch (e) {
                problem = e instanceof SyntaxError ? 'Muutoksen JSON ei kelpaa.' : e.message
              }
            }
            message = {
              role: 'assistant',
              text,
              at: Date.now(),
              model: work.model,
              actual,
              usage,
              batch: proposal,
              trail: work.trail || [],
              rejected: problem,
            }
          } catch (e) {
            message = {
              role: 'error',
              model: work.model,
              text: controller.signal.aborted
                ? 'Keskeytetty. Palvelu on voinut käsitellä pyynnön.'
                : e.message,
              at: Date.now(),
            }
          } finally {
            running.delete(c.id)
            pending.delete(c.id)
          }
          // Another process may have written meanwhile. Store the reply in the latest chat.
          const latest = db.amend(p, c.id, (now) => {
            const slot = now.body.findLastIndex((m) => m.role === 'pending' && m.call === call)
            if (slot < 0) now.body.push(message)
            else now.body[slot] = message
          })
          Object.assign(c, upgrade(p, latest))
        }
        if (manual || waitForReply) await finish()
        else
          pending.set(
            c.id,
            finish().catch(() => console.error('Vastauksen tallennus epäonnistui.')),
          )
        return publicChat(c)
      }
    } else throw Error('Tuntematon toiminto')
    return publicChat(db.save(c))
  }

  return { execute: action, close }
}
