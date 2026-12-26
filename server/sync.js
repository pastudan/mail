import { consider } from './ai.js'
import { cachedThread, cachedMeta, updateCached, enqueue, dropCached } from './offline.js'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { gmail, home, account, connected } from './google.js'

const key = createHash('sha256')
  .update(account || 'unconfigured')
  .digest('hex')
  .slice(0, 20)
const db = new DatabaseSync(home + '/' + key + '.sqlite')
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS mail(id TEXT PRIMARY KEY, ts INTEGER, data TEXT);
 CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);
 CREATE INDEX IF NOT EXISTS mail_thread ON mail(json_extract(data,'$.threadId'))`)
const put = db.prepare('INSERT OR REPLACE INTO mail VALUES(?,?,?)')
const get = db.prepare('SELECT data FROM mail WHERE id=?')
const remove = db.prepare('DELETE FROM mail WHERE id=?')
const threadExtras = new Map()
export const getMail = (id) =>
  JSON.parse(get.get(id)?.data || 'null') || cachedMeta(id) || threadExtras.get(id)
export function received(m) {
  const merged = { ...getMail(m.id), ...m }
  setMail(merged)
  consider(merged, (result) => {
    const current = getMail(m.id)
    if (current) setMail({ ...current, ...result })
  })
}
export function setMail(m) {
  updateCached(m)
  if (
    m.labelIds?.some((l) => ['SENT', 'DRAFT', 'TRASH'].includes(l)) ||
    Number(m.internalDate) < cutoff()
  )
    remove.run(m.id)
  else put.run(m.id, Number(m.internalDate), JSON.stringify(m))
}
export function cutoff() {
  const d = new Date()
  d.setFullYear(d.getFullYear() - 1)
  return d.getTime()
}
export function allMail(since = cutoff()) {
  return db
    .prepare('SELECT data FROM mail WHERE ts>=? ORDER BY ts DESC')
    .all(since)
    .map((r) => JSON.parse(r.data))
}
const saved = () => JSON.parse(db.prepare("SELECT v FROM meta WHERE k='sync'").get()?.v || '{}')
export const progress = { ...saved(), running: false }
function checkpoint() {
  db.prepare("INSERT OR REPLACE INTO meta VALUES('sync',?)").run(JSON.stringify(progress))
}
const query = new URLSearchParams({
  format: 'metadata',
  fields: 'id,threadId,internalDate,labelIds,snippet,payload/headers',
})
for (const h of [
  'From',
  'To',
  'Subject',
  'List-Id',
  'List-Unsubscribe',
  'List-Unsubscribe-Post',
  'Message-ID',
  'Reply-To',
  'In-Reply-To',
  'Content-Type',
  'Authentication-Results',
  'DKIM-Signature',
])
  query.append('metadataHeaders', h)
export async function fetchMeta(id) {
  try {
    const m = await gmail('messages/' + id + '?' + query)
    received(m)
  } catch (e) {
    if (e.status !== 404) throw e
    remove.run(id)
    dropCached(id)
  }
}
async function load(ids) {
  for (let i = 0; i < ids.length; i += 4) {
    if (!connected()) throw Error('Disconnected')
    const batch = ids.slice(i, i + 4)
    const results = await Promise.allSettled([wait(950), ...batch.map(fetchMeta)])
    const failed = results.find((r) => r.status === 'rejected')
    if (failed) throw failed.reason
    progress.fetched += batch.length
  }
}
async function changes(historyId) {
  let pageToken = ''
  do {
    const params = new URLSearchParams({
      startHistoryId: historyId,
      fields: 'history/messages/id,nextPageToken,historyId',
    })
    if (pageToken) params.set('pageToken', pageToken)
    const result = await gmail('history?' + params)
    const ids = [
      ...new Set((result.history || []).flatMap((row) => row.messages?.map((m) => m.id) || [])),
    ]
    ids.forEach(enqueue)
    await load(ids)
    pageToken = result.nextPageToken
    if (!pageToken) progress.history = result.historyId
  } while (pageToken)
}
// Surface current inbox mail and time-sensitive sources before the long backfill.
async function priority() {
  for (const term of ['in:inbox', '{from:ups.com from:fedex.com from:united.com}', 'from:schwab.com']) {
    let pageToken
    do {
      const params = new URLSearchParams({
        q: 'after:' + progress.start + ' -in:sent -in:drafts ' + term,
        maxResults: 500,
        fields: 'messages/id,nextPageToken',
      })
      if (pageToken) params.set('pageToken', pageToken)
      const page = await gmail('messages?' + params)
      await load((page.messages || []).map((m) => m.id).filter((id) => !get.get(id)))
      pageToken = page.nextPageToken
    } while (pageToken)
  }
  progress.priority = true
  checkpoint()
}
async function scan() {
  if (progress.history) {
    try {
      await changes(progress.history)
    } catch (err) {
      if (err.status !== 404) throw err
      progress.history = null
      progress.complete = false
      progress.rebuild = true
      progress.next = null
      progress.start = null
    }
  }
  if (!progress.history) progress.history = (await gmail('profile')).historyId
  if (!progress.complete) {
    progress.start ||= Math.floor(cutoff() / 1000)
    if (!progress.priority) await priority()
    let pageToken = progress.next
    do {
      const params = new URLSearchParams({
        q: 'after:' + progress.start + ' -in:sent -in:drafts',
        maxResults: 500,
        fields: 'messages/id,nextPageToken',
      })
      if (pageToken) params.set('pageToken', pageToken)
      let result
      try {
        result = await gmail('messages?' + params)
      } catch (e) {
        if (pageToken && e.status === 400) {
          progress.next = null
          checkpoint()
        }
        throw e
      }
      await load(
        (result.messages || []).map((m) => m.id).filter((id) => progress.rebuild || !get.get(id)),
      )
      pageToken = progress.next = result.nextPageToken
      progress.complete = !pageToken
      if (!pageToken) progress.rebuild = false
      await changes(progress.history)
      checkpoint()
    } while (pageToken)
  }
  db.prepare('DELETE FROM mail WHERE ts<?').run(cutoff())
  progress.last = Date.now()
}
export function sync() {
  if (progress.running || !connected()) return
  Object.assign(progress, { running: true, error: null, fetched: 0 })
  scan()
    .catch((e) => {
      progress.error = e.message
      if (connected() && e.status !== 401) setTimeout(sync, 60000).unref()
    })
    .finally(() => {
      progress.running = false
      checkpoint()
    })
}

// Include archived messages and sent replies, even if they fall outside the inbox index.
export async function threadMessages(id, localOnly = false) {
  const message = getMail(id)
  if (!message) throw Error('Message unavailable')
  const thread = message.threadId
  if (!thread || !/^\w+$/.test(thread)) return [message]
  const parts = new Map(cachedThread(thread).map((m) => [m.id, m]))
  for (const r of db
    .prepare("SELECT data FROM mail WHERE json_extract(data,'$.threadId')=?")
    .all(thread)) {
    const m = JSON.parse(r.data)
    parts.set(m.id, m)
  }
  parts.set(message.id, message)
  if (!localOnly && connected()) {
    const params = new URLSearchParams(query)
    params.set('fields', 'messages(id,threadId,internalDate,labelIds,snippet,payload/headers)')
    try {
      const fresh = await gmail('threads/' + thread + '?' + params)
      if (fresh.messages?.length) {
        const ids = new Set(fresh.messages.map((m) => m.id))
        for (const key of parts.keys()) if (!ids.has(key)) parts.delete(key)
        for (const meta of fresh.messages) {
          const m = { ...parts.get(meta.id), ...meta }
          parts.set(meta.id, m)
          if (!get.get(meta.id)) threadExtras.set(meta.id, m)
        }
        while (threadExtras.size > 1000) threadExtras.delete(threadExtras.keys().next().value)
      }
    } catch {
      /* The local conversation is still readable offline. */
    }
  }
  return [...parts.values()]
    .filter((m) => m.id === id || !m.labelIds?.some((x) => ['SPAM', 'TRASH', 'DRAFT'].includes(x)))
    .sort((a, b) => a.internalDate - b.internalDate)
}
