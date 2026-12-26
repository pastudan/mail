import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { statfsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { account, home, gmail, connected } from './google.js'
import { bodyText, header, classify, parseCard } from './classify.js'

const key = createHash('sha256')
  .update(account || 'unconfigured')
  .digest('hex')
  .slice(0, 20)
const db = new DatabaseSync(home + '/' + key + '-offline.sqlite')
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS messages(id TEXT UNIQUE, ts INTEGER, meta TEXT, payload BLOB, files INTEGER);
CREATE INDEX IF NOT EXISTS delivery ON messages(ts DESC);
CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(content,content='',contentless_delete=1);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, data TEXT);
CREATE TABLE IF NOT EXISTS queue(id TEXT PRIMARY KEY);`)
db.exec("CREATE INDEX IF NOT EXISTS by_thread ON messages(json_extract(meta,'$.threadId'))")
export const cachedThread = (id) =>
  db
    .prepare("SELECT meta FROM messages WHERE json_extract(meta,'$.threadId')=?")
    .all(id)
    .map((r) => JSON.parse(r.meta))
const config = JSON.parse(
  db.prepare("SELECT data FROM settings WHERE key='cache'").get()?.data || '{"mode":"off"}',
)
const exist = db.prepare('SELECT rowid,meta FROM messages WHERE id=?')
const metadata = db.prepare('UPDATE messages SET meta=? WHERE id=?')
const save = db.prepare('INSERT INTO messages VALUES(?,?,?,?,?)')
const index = db.prepare('INSERT INTO words(rowid,content) VALUES(?,?)')
const pending = db.prepare('INSERT OR IGNORE INTO queue VALUES(?)')
const finish = db.prepare('DELETE FROM queue WHERE id=?')
const persist = () =>
  db.prepare("INSERT OR REPLACE INTO settings VALUES('cache',?)").run(JSON.stringify(config))
export const cachedMeta = (id) => JSON.parse(exist.get(id)?.meta || 'null')
export function updateCached(m) {
  const old = cachedMeta(m.id)
  if (old) metadata.run(JSON.stringify({ ...old, ...m }), m.id)
}
export function enqueue(id) {
  if (config.mode !== 'off' && !exist.get(id)) {
    pending.run(id)
    if (config.mode === 'full' && config.complete) start()
  }
}
export function dropCached(id) {
  const row = exist.get(id)
  if (row) {
    db.prepare('DELETE FROM words WHERE rowid=?').run(row.rowid)
    db.prepare('DELETE FROM messages WHERE id=?').run(id)
  }
  finish.run(id)
}
let running = false,
  retry = null,
  lastError = ''
const room = () => {
  const s = statfsSync(home)
  return s.bavail * s.bsize
}
export function cacheStatus() {
  const { n } = db.prepare('SELECT count(*) AS n FROM messages').get()
  const bytes =
    db.prepare('PRAGMA page_count').get().page_count * db.prepare('PRAGMA page_size').get().page_size
  return {
    mode: config.mode,
    running,
    complete: !!config.complete && !db.prepare('SELECT 1 FROM queue LIMIT 1').get(),
    total: config.total,
    cached: n,
    bytes,
    free: room(),
    error: lastError,
  }
}
export function offlinePage({ query = '', page = 0 }) {
  const terms = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 20) || []
  const match = terms.length ? ' WHERE rowid IN (SELECT rowid FROM words WHERE words MATCH ?)' : ''
  const args = terms.length ? [terms.map((t) => '"' + t + '"*').join(' AND ')] : []
  const count = db.prepare('SELECT count(*) AS n FROM messages' + match).get(...args).n
  const rows = db
    .prepare('SELECT meta FROM messages' + match + ' ORDER BY ts DESC LIMIT 100 OFFSET ?')
    .all(...args, Math.max(0, Math.floor(page) * 100))
  return { count, rows: rows.map((r) => classify(JSON.parse(r.meta))) }
}
function parts(payload) {
  return [payload, ...(payload.parts || []).flatMap(parts)]
}
function files(payload) {
  return parts(payload)
    .filter((p) => p.filename || (!p.mimeType?.startsWith('text/') && p.body?.data))
    .map((p, i) => ({
      name: p.filename || 'attachment-' + (i + 1),
      size: p.body.size,
      available: typeof p.body.data === 'string',
      data: p.body.data,
    }))
}
export function cachedPayload(id) {
  const row = db.prepare('SELECT payload FROM messages WHERE id=?').get(id)
  return row ? JSON.parse(gunzipSync(row.payload)) : null
}
export function attachmentInfo(payload) {
  return files(payload).map(({ data, ...info }) => info)
}
export function saveAttachment(id, i) {
  const payload = cachedPayload(id)
  const f = payload && files(payload)[i]
  if (!f?.available) throw Error('Attachment unavailable offline.')
  const name =
    basename(f.name)
      .replace(/[^\p{L}\p{N}_. ()-]/gu, '_')
      .replace(/^\.+/, '')
      .slice(-150) || 'attachment'
  for (let n = 0; n < 100; n++) {
    const path = join(homedir(), 'Downloads', n ? n + '-' + name : name)
    try {
      writeFileSync(path, Buffer.from(f.data, 'base64url'), { flag: 'wx', mode: 0o600 })
      return { name: basename(path) }
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
  throw Error('Too many duplicate filenames')
}
export function storeFull(m) {
  const { payload, ...rest } = m
  const { text, evidence } = bodyText(payload)
  const meta = { ...cachedMeta(m.id), ...rest, payload: { headers: payload.headers }, scanned: true }
  const info = classify(meta)
  meta.card = parseCard(info.subject, evidence, info.domain, info.time) || info.card
  const list = files(payload)
  const zipped = gzipSync(JSON.stringify(payload), { level: 2 })
  db.exec('BEGIN IMMEDIATE')
  try {
    dropCached(m.id)
    const result = save.run(m.id, Number(m.internalDate), JSON.stringify(meta), zipped, list.length)
    index.run(
      result.lastInsertRowid,
      [info.email, info.name, info.subject, header(meta, 'to'), text, ...list.map((f) => f.name)].join(
        ' ',
      ),
    )
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
  return meta
}
const transfers = new Map()
export async function download(id) {
  if (transfers.has(id)) return transfers.get(id)
  const task = (async () => {
    if (room() < 10 * 1024 ** 3) throw Error('Offline downloads paused to leave 10 GB free.')
    const m = await gmail('messages/' + id + '?format=full')
    for (const part of parts(m.payload)) {
      if (!part.body?.attachmentId) continue
      const attachment = await gmail(
        'messages/' + id + '/attachments/' + encodeURIComponent(part.body.attachmentId),
      )
      if (typeof attachment.data !== 'string') throw Error('Incomplete Gmail attachment')
      part.body.data = attachment.data
    }
    if (!connected()) throw Error('Disconnected')
    const meta = storeFull(m)
    return { payload: m.payload, meta }
  })()
  transfers.set(id, task)
  try {
    return await task
  } finally {
    transfers.delete(id)
  }
}
let notify = () => {},
  indexing = () => false
export function initCache(onMail, busy) {
  notify = onMail
  indexing = busy
  start()
}
export function setCacheMode(mode) {
  if (!['full', 'paused'].includes(mode)) throw Error('Choose full or paused')
  config.mode = mode
  persist()
  if (mode === 'full') start()
  return cacheStatus()
}
async function fill() {
  config.total = (await gmail('profile')).messagesTotal
  persist()
  // Queue new arrivals between pages so they don't wait behind old mail.
  while (config.mode === 'full' && connected()) {
    const queued = db.prepare('SELECT id FROM queue LIMIT 50').all()
    let page
    if (!queued.length) {
      if (config.complete) break
      const q = new URLSearchParams({
        includeSpamTrash: true,
        maxResults: 100,
        fields: 'messages/id,nextPageToken',
      })
      if (config.next) q.set('pageToken', config.next)
      try {
        page = await gmail('messages?' + q)
      } catch (e) {
        if (e.status === 400) {
          config.next = null
          persist()
        }
        throw e
      }
    }
    for (const { id } of page?.messages || queued) {
      if (config.mode !== 'full' || !connected()) return
      if (exist.get(id)) {
        finish.run(id)
        continue
      }
      const before = Date.now()
      try {
        const { meta } = await download(id)
        notify(meta)
      } catch (e) {
        if (e.status !== 404) throw e
        finish.run(id)
      }
      // Leave quota for the foreground reader and the annual metadata scan.
      await delay(Math.max(0, (indexing() ? 5200 : 820) - (Date.now() - before)))
    }
    if (page) {
      config.next = page.nextPageToken
      config.complete = !config.next
      persist()
    }
  }
}
export function start() {
  if (running || config.mode !== 'full' || !connected()) return
  clearTimeout(retry)
  running = true
  lastError = ''
  fill()
    .catch((err) => {
      lastError = err.message
      if (room() < 10 * 1024 ** 3) {
        config.mode = 'paused'
        persist()
      }
    })
    .finally(() => {
      running = false
      if (config.mode === 'full' && connected())
        retry = setTimeout(start, lastError ? 60000 : 300000).unref()
    })
}
