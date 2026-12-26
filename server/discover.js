// Optional targeted validation when a message snippet omits the tracking link.
import { cachedPayload } from './offline.js'
import { gmail, connected } from './google.js'
import { fetchMeta, getMail, setMail, cutoff } from './sync.js'
import { classify, bodyText, parseCard } from './classify.js'
import { setTimeout as pause } from 'node:timers/promises'
if (!connected()) throw Error('Connect Gmail first.')
const term = process.argv[2] || '"FedEx" -from:fedex.com'
const limit = Math.min(500, Number(process.argv[3]) || 30)
const params = new URLSearchParams({
  q: 'after:' + Math.floor(cutoff() / 1000) + ' -in:sent -in:drafts ' + term,
  fields: 'messages/id,nextPageToken',
  maxResults: limit,
})
const result = await gmail('messages?' + params)
let scanned = 0,
  matched = 0
for (const { id } of result.messages || []) {
  if (!getMail(id)) await fetchMeta(id)
  const m = getMail(id)
  if (!m) continue
  const row = classify(m)
  const payload =
    cachedPayload(id) || (await gmail('messages/' + id + '?format=full&fields=payload')).payload
  const { evidence } = bodyText(payload)
  const card = parseCard(row.subject, evidence, row.domain, row.time)
  setMail({ ...getMail(id), scanned: true, card: card || m.card })
  if (card?.ref) matched++
  scanned++
  console.log(row.domain, card?.title || '-', card?.type || '-', card?.status || '-', !!card?.ref)
  await pause(Number(process.env.MAIL_SCAN_INTERVAL || 1200))
}
console.log({ scanned, matched, more: !!result.nextPageToken })
