import { formattedMail } from './html.js'
import { decorate, track, trackingRevision, startTracking } from './tracking.js'
import { configure, options, marketingRule } from './preferences.js'
import {
  cachedPayload,
  cacheStatus,
  setCacheMode,
  download,
  attachmentInfo,
  saveAttachment,
  offlinePage,
  initCache,
  start,
} from './offline.js'
import {
  gmail,
  read,
  save,
  account,
  configured,
  connected,
  writable,
  login,
  callback,
  disconnect,
} from './google.js'
import { threadMessages, received, progress, sync, allMail, getMail, setMail } from './sync.js'
import { classify, bodyText, parseCard, header } from './classify.js'
import { act, plan, send } from './actions.js'

const savedLabels = read('labels')
let gmailLabels = savedLabels && savedLabels.account === account ? savedLabels.labels : []
let loadingLabels = false
async function refreshLabels() {
  if (!connected() || loadingLabels) return
  loadingLabels = true
  try {
    const { labels } = await gmail('labels')
    if (!connected()) return
    gmailLabels = labels.filter((l) => l.type === 'user').sort((a, b) => a.name.localeCompare(b.name))
    save('labels', { account, labels: gmailLabels })
  } catch {
    // Keep the last synced label names available when offline.
  } finally {
    loadingLabels = false
  }
}
let cardRevision = 0
export async function handle(path, input) {
  if (path === 'callback') {
    await callback(new URLSearchParams(input))
    start()
    refreshLabels()
    sync()
    return true
  }
  if (path === '/api/status') {
    const { running, fetched, complete, last, error } = progress
    return {
      gmailLabels: connected() ? gmailLabels : [],
      trackingRevision,
      cardRevision,
      options: connected() ? options() : null,
      offline: connected() ? cacheStatus() : null,
      account,
      configured: configured(),
      connected: connected(),
      writable: writable(),
      progress: { running, fetched, complete, last, error },
    }
  }
  if (path === '/api/connect') return { url: login(!!input.write) }
  if (!connected()) throw Error('Connect Gmail first.')
  if (path === '/api/configure') return configure(input)
  if (path === '/api/marketing') {
    const m = getMail(input.id)
    marketingRule(classify(m), input.scope, input.enabled)
    return decorate(classify(m))
  }
  if (path === '/api/cache') return setCacheMode(input.mode)
  if (path === '/api/offline') return offlinePage(input)
  if (path === '/api/attachment') return saveAttachment(input.id, input.index)
  if (path === '/api/metadata') {
    const m = getMail(input.id)
    if (!m) throw Error('Message unavailable')
    return decorate(classify(m))
  }
  if (path === '/api/thread')
    return (await threadMessages(input.id, input.localOnly)).map((m) => ({
      ...decorate(classify(m)),
      to: header(m, 'to'),
    }))
  if (path === '/api/track') return track(input)
  if (path === '/api/disconnect') {
    disconnect()
    return {}
  }
  if (path === '/api/sync') {
    refreshLabels()
    sync()
    return { running: progress.running }
  }
  if (path === '/api/messages')
    return allMail()
      .filter((m) => !m.labelIds?.some((l) => ['SENT', 'DRAFT', 'TRASH'].includes(l)))
      .map((m) => decorate(classify(m)))
  if (path === '/api/plan') return plan(input.action, input.ids, input.bulk)
  if (path === '/api/action') return act(input)
  if (path === '/api/send') {
    await send(input)
    return {}
  }
  if (path === '/api/body') {
    const m = getMail(input.id)
    if (!m) throw Error('Message unavailable')
    const cached = cachedPayload(m.id)
    const payload = cached || (await download(m.id)).payload
    const { text, evidence, html } = bodyText(payload)
    const info = classify(m)
    const card = parseCard(info.subject, evidence, info.domain, info.time)
    const updated = { ...getMail(m.id), card: card || m.card, scanned: true }
    setMail(updated)
    return {
      cached: true,
      attachments: attachmentInfo(payload),
      text: text || info.snippet,
      formatted: formattedMail(html),
      to: header(m, 'to'),
      reply: header(m, 'reply-to'),
      message: decorate(classify(updated)),
    }
  }
  throw Error('Unknown operation')
}
export function boot() {
  refreshLabels()
  startTracking()
  initCache(
    (m) => {
      received(m)
      if (m.card && Date.now() - Number(m.internalDate) < 14 * 864e5) cardRevision = Date.now()
    },
    () => progress.running && !progress.complete,
  )
  sync()
  setInterval(() => {
    refreshLabels()
    if (progress.complete && !progress.error) sync()
  }, 300000).unref()
}
