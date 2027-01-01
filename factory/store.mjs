import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { ensure } from './project.mjs'
export function store(file) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY,project TEXT NOT NULL,title TEXT NOT NULL,updated INTEGER NOT NULL,archived INTEGER DEFAULT 0,rev INTEGER DEFAULT 0,body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS recent ON chats(project, updated DESC);`)
  if (
    !db
      .prepare('PRAGMA table_info(chats)')
      .all()
      .some((col) => col.name === 'quota')
  ) {
    db.exec('ALTER TABLE chats ADD COLUMN quota INTEGER DEFAULT 4')
  }
  const get = (p, id) => {
    const row = db.prepare('SELECT * FROM chats WHERE project=? AND id=?').get(p.id, id)
    ensure(row, 'Keskustelu puuttuu')
    return { ...row, body: JSON.parse(row.body) }
  }
  const save = (c) => {
    const updated = Date.now()
    const result = db
      .prepare(
        'UPDATE chats SET title=?,updated=?,archived=?,quota=?,rev=rev+1,body=? WHERE id=? AND rev=?',
      )
      .run(c.title, updated, c.archived, c.quota, JSON.stringify(c.body), c.id, c.rev)
    ensure(result.changes === 1, 'Keskustelu muuttui toisessa ikkunassa. Päivitä näkymä.')
    c.updated = updated
    c.rev++
    return c
  }
  // Apply one change to the latest stored chat so a concurrent writer is kept.
  const amend = (p, id, change) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const c = get(p, id)
      change(c)
      save(c)
      db.exec('COMMIT')
      return c
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return {
    get,
    save,
    amend,
    close: () => db.close(),
    // One conversation, gone for good.
    remove: (p, id) => ensure(db.prepare('DELETE FROM chats WHERE project=? AND id=?').run(p.id, id).changes === 1, 'Keskustelua ei löydy.'),
    // Every conversation of one project, gone for good. Returns how many there were.
    drop: (p) => Number(db.prepare('DELETE FROM chats WHERE project=?').run(p.id).changes),
    list(p) {
      return db
        .prepare(
          "SELECT id,title,updated,archived,rev,CASE WHEN json_extract(body,'$[0].role')='user' THEN json_extract(body,'$[0].text') END AS first FROM chats WHERE project=? ORDER BY updated DESC,rowid DESC",
        )
        .all(p.id)
    },
    search(p, q) {
      return db
        .prepare('SELECT id,title,body FROM chats WHERE project=?')
        .all(p.id)
        .filter((r) =>
          [r.title, ...JSON.parse(r.body).map((m) => m.text)]
            .join('\n')
            .toLowerCase()
            .includes(q.toLowerCase()),
        )
        .map((r) => r.id)
    },
    create(p, title, body = []) {
      const id = randomUUID()
      db.prepare('INSERT INTO chats(id,project,title,updated,body) VALUES(?,?,?,?,?)').run(
        id,
        p.id,
        title,
        Date.now(),
        JSON.stringify(body),
      )
      return get(p, id)
    },
  }
}
