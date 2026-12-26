import { allMail, progress, getMail, setMail } from './sync.js'
import { connected, gmail, save, home } from './google.js'
import { bodyText, classify, parseCard } from './classify.js'
import { setTimeout as pause } from 'node:timers/promises'
if (!connected()) throw Error('Connect Gmail in Mail before running this review.')
const limit = Number(process.argv.find((s) => s.startsWith('--scan='))?.split('=')[1] || 0)
const byCarrier = process.argv.includes('--carriers')
const interval = Number(process.env.MAIL_SCAN_INTERVAL || 1000)
const inbound = (m) => !m.labelIds?.some((l) => ['TRASH', 'SENT', 'DRAFT', 'SPAM'].includes(l))
const messages = allMail().filter(inbound)
let scans = 0
const byDomain = new Map()
const stats = {
  messages: 0,
  eligible: 0,
  unsure: 0,
  protected: 0,
  protectedWithHeader: 0,
  headers: 0,
  post: 0,
  mail: 0,
  web: 0,
  unsupported: 0,
  exceptions: 0,
  scanned: 0,
  carriers: {},
  cards: 0,
  summaries: 0,
}
const statuses = {}
for (let m of messages) {
  let row = classify(m)
  if (
    scans < limit &&
    (!m.scanned || process.argv.includes('--repeat')) &&
    (!byCarrier ||
      (row.card &&
        ['ups.com', 'fedex.com', 'united.com', 'bambulab.com', 'dhl.com'].includes(row.domain))) &&
    (row.card ||
      (['ups.com', 'fedex.com', 'united.com', 'amazon.com'].includes(row.domain) &&
        row.kind === 'Updates') ||
      /tracking|shipped|shipment|package|on the way|flight itinerary|order.*delivered/i.test(
        row.subject,
      ))
  ) {
    const full = await gmail('messages/' + m.id + '?format=full&fields=payload')
    const { evidence } = bodyText(full.payload)
    const card = parseCard(row.subject, evidence, row.domain, row.time)
    m = { ...getMail(m.id), scanned: true, card: card || m.card }
    setMail(m)
    row = classify(m)
    scans++
    await pause(interval)
  }
  const { domain, kind, card, list, methods } = row
  if (!byDomain.has(domain))
    byDomain.set(domain, {
      domain,
      messages: 0,
      headers: 0,
      exceptions: 0,
      Humans: 0,
      Updates: 0,
      Marketing: 0,
      Terms: 0,
      cards: 0,
      summaries: 0,
      scanned: 0,
    })
  const d = byDomain.get(domain)
  d.messages++
  stats.messages++
  if (row.eligible) stats.eligible++
  if (row.uncertain) stats.unsure++
  if (row.protectedSender) {
    stats.protected++
    if (row.list) stats.protectedWithHeader++
  }
  d[kind]++
  if (m.scanned) {
    d.scanned++
    stats.scanned++
  }
  if (list) {
    d.headers++
    stats.headers++
    stats[['post', 'mail', 'web'].find((k) => methods.includes(k)) || 'unsupported']++
    if (kind !== 'Marketing') {
      d.exceptions++
      stats.exceptions++
    }
  }
  if (row.summary) {
    d.summaries++
    stats.summaries++
  }
  if (card) {
    d.cards++
    stats.cards++
    const carrier = card.carrier || card.title
    if (card.ref && ['UPS', 'FedEx', 'USPS'].includes(carrier))
      stats.carriers[carrier] = (stats.carriers[carrier] || 0) + 1
    const key = card.type + ' · ' + card.status
    statuses[key] = (statuses[key] || 0) + 1
  }
}
const domains = [...byDomain.values()].sort(
  (a, b) => b.exceptions - a.exceptions || b.messages - a.messages,
)
const report = {
  at: new Date(),
  complete: !!progress.complete,
  error: progress.error,
  stats,
  statuses,
  domains,
}
save('report', report)
console.log('12-month index:', progress.complete ? 'backfill complete' : 'partial', stats, statuses)
console.table(
  domains
    .filter((d) => d.exceptions || /^(schwab|fedex|ups|amazon|united)\.com$/.test(d.domain))
    .slice(0, 25),
)
console.log('All domains:', home + '/report.json')
