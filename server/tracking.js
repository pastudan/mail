import { randomUUID } from 'node:crypto'
import { account, connected, read, save } from './google.js'
import { prefs, persist, billingMonth } from './preferences.js'
import { getMail, allMail } from './sync.js'
import { classify, header } from './classify.js'

const file = 'tracking'
const saved = read(file)
const records = saved && saved.account === account ? saved.records : {}
export let trackingRevision = Date.now()
const providers = {
  UPS: [
    'https://onlinetools.ups.com/security/v1/oauth/token',
    'https://onlinetools.ups.com/api/track/v1/details/',
  ],
  FedEx: ['https://apis.fedex.com/oauth/token', 'https://apis.fedex.com/track/v1/trackingnumbers'],
  USPS: ['https://apis.usps.com/oauth2/v3/token', 'https://apis.usps.com/tracking/v3r2/tracking'],
}
const cache = new Map(),
  busy = new Map()
const basic = (s) => 'Basic ' + Buffer.from(s).toString('base64')
async function call(url, headers, body) {
  const resp = await fetch(url, {
    redirect: 'error',
    method: body ? 'POST' : 'GET',
    headers: { Accept: 'application/json', ...headers },
    body,
    signal: AbortSignal.timeout(15000),
  })
  if (!resp.ok)
    throw Error(
      'Tracking service returned HTTP ' + resp.status + '. Check credentials or use the carrier link.',
    )
  return resp.json()
}
async function token(name, { client, key }) {
  const prev = cache.get(name)
  if (prev?.expires > Date.now() && prev.key === key && prev.client === client) return prev.value
  const data = { grant_type: 'client_credentials' }
  const headers = {}
  if (name === 'UPS') headers.Authorization = basic(client + ':' + key)
  else Object.assign(data, { client_id: client, client_secret: key })
  if (name === 'USPS') headers['Content-Type'] = 'application/json'
  const r = await call(
    providers[name][0],
    headers,
    name === 'USPS' ? JSON.stringify(data) : new URLSearchParams(data),
  )
  if (!r.access_token) throw Error('Carrier authorization failed.')
  cache.set(name, {
    value: r.access_token,
    client,
    key,
    expires: Date.now() + (Number(r.expires_in || 300) - 60) * 1000,
  })
  return r.access_token
}
export async function lookup({ service, carrier, ref, tracker }, credentials) {
  let status, eta
  if (service === 'EasyPost') {
    const url = 'https://api.easypost.com/v2/trackers'
    const r = await call(
      tracker ? url + '/' + encodeURIComponent(tracker) : url,
      { Authorization: basic(credentials.key + ':'), 'Content-Type': 'application/json' },
      tracker ? null : JSON.stringify({ tracker: { tracking_code: ref, carrier } }),
    )
    if (r.mode === 'test' || !r.id || r.tracking_code !== ref)
      throw Error('A matching production tracker is required.')
    tracker = r.id
    status = r.status?.replaceAll('_', ' ')
    eta = r.est_delivery_date
  } else {
    const headers = {
      Authorization: 'Bearer ' + (await token(carrier, credentials)),
      'Content-Type': 'application/json',
    }
    const url = providers[carrier][1]
    if (carrier === 'UPS') {
      const r = await call(url + encodeURIComponent(ref), {
        ...headers,
        transId: randomUUID().replaceAll('-', ''),
        transactionSrc: 'Mail',
      })
      const pkg = r.trackResponse?.shipment?.[0]?.package?.[0]
      status = pkg?.currentStatus?.description || pkg?.activity?.[0]?.status?.description
      eta = pkg?.deliveryDate?.[0]?.date?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
    } else if (carrier === 'FedEx') {
      const r = await call(
        url,
        headers,
        JSON.stringify({
          trackingInfo: [{ trackingNumberInfo: { trackingNumber: ref } }],
          includeDetailedScans: false,
        }),
      )
      const pkg = r.output?.completeTrackResults?.[0]?.trackResults?.[0]
      status = pkg?.latestStatusDetail?.statusByLocale || pkg?.latestStatusDetail?.description
      eta = pkg?.dateAndTimes?.find((x) => x.type === 'ESTIMATED_DELIVERY')?.dateTime
    } else {
      const r = await call(url, headers, JSON.stringify([{ trackingNumber: ref }]))
      status = r[0]?.statusCategory || r[0]?.status
      eta = r[0]?.expectedDeliveryDate
    }
  }
  if (!status) throw Error('No carrier status yet. Check the carrier link.')
  return {
    status: status[0].toUpperCase() + status.slice(1, 65),
    eta: eta?.slice(0, 10),
    tracker,
    checked: Date.now(),
  }
}
function change(id, record) {
  if (record) records[id] = record
  else delete records[id]
  trackingRevision = Date.now()
  save(file, { account, records })
}
function shipment(row) {
  const { carrier, ref, title } = row.card || {}
  const name = carrier || title
  if (!Object.hasOwn(providers, name) || !/^(?:1Z[A-Z0-9]{16}|\d{12,22}|[A-Z]{2}\d{9}US)$/.test(ref))
    return
  return { carrier: name, ref, id: name + '-' + ref }
}
export function decorate(row) {
  const info = shipment(row)
  if (!info) return row
  const data = records[info.id]
  const card = { ...row.card, carrier: info.carrier }
  if (data && !data.stopped && Math.abs(row.time - data.time) < 60 * 864e5) {
    if (data.pending || data.failed) {
      card.autoNotice =
        data.pending && Date.now() - data.attempt < 60000
          ? 'Starting EasyPost tracking…'
          : 'Automatic tracking failed. You can retry manually.'
      return { ...row, card }
    }
    card.tracked = {
      automatic: data.automatic,
      checked: data.checked,
      service: data.service,
      error: data.error,
      active: data.active,
      snapshot: data.snapshot,
      emailStatus: card.status,
    }
    if (data.checked >= row.time && !['Unknown', 'Error'].includes(data.status)) {
      card.status = data.status
      card.eta = data.eta
      card.window = undefined
    }
  }
  return { ...row, card }
}
async function check(data) {
  const { id, service } = data
  if (busy.has(id)) return busy.get(id)
  const creds = prefs.providers[service]
  if (!creds) throw Error('Add tracking credentials in Settings.')
  const previous = records[id]
  const task = lookup(data, creds)
    .then((result) => {
      if (records[id] !== previous || creds !== prefs.providers[service]) return
      change(id, {
        ...data,
        ...result,
        pending: false,
        failed: false,
        error: '',
        attempt: Date.now(),
        active: !/^delivered\b|^return(?:ed)? to sender|^cancel[le]+d|^failure$|^error$/i.test(
          result.status,
        ),
      })
    })
    .catch((e) => {
      if (previous && records[id] === previous)
        change(id, {
          ...previous,
          pending: false,
          failed: !!previous.pending,
          error: 'Refresh failed',
          attempt: Date.now(),
        })
      throw e
    })
    .finally(() => busy.delete(id))
  busy.set(id, task)
  return task
}
// A manual observation never creates a subscription or schedules network requests.
export function recordCheck(row, status, checked, eta) {
  const info = shipment(row)
  if (
    !info ||
    !status ||
    checked < row.time ||
    !Number.isFinite(checked) ||
    records[info.id]?.active ||
    records[info.id]?.checked > checked
  )
    throw Error('Cannot replace active or newer tracking.')
  change(info.id, {
    ...info,
    service: info.carrier + ' website',
    time: row.time,
    status,
    checked,
    eta,
    active: false,
    snapshot: true,
  })
}
export async function track({ id, service, ref }) {
  const row = classify(getMail(id)),
    info = shipment(row)
  if (!info || info.ref !== ref) throw Error('Tracking details changed. Reload this message.')
  const existing = records[info.id]
  if (service === 'stop') {
    // Remember explicit stops so the next scan cannot recreate the subscription.
    change(info.id, { ...info, time: row.time, stopped: true })
  } else {
    if (service !== info.carrier && service !== 'EasyPost') throw Error('Invalid provider.')
    const reuse =
      existing?.service === service &&
      !existing.failed &&
      !existing.pending &&
      Math.abs(existing.time - row.time) < 60 * 864e5
    await check(reuse ? existing : { ...info, time: row.time, service })
  }
  return decorate(row)
}
const formats = {
  UPS: /^1Z[A-Z0-9]{16}$/,
  USPS: /^(?:9\d{19,21}|[A-Z]{2}\d{9}US)$/,
  FedEx: /^(?:\d{12}|\d{15}|\d{20}|\d{22})$/,
}
const activeStatus =
  /^(?:Label created|Preparing|Shipped|In transit|Out for delivery|Arriving|Delayed|Rescheduled|Exception|Delivery update)$/i
export function candidates(messages, since, now) {
  // Newest first, so a delivery or cancellation supersedes older shipment notices.
  const seen = new Set()
  const matches = []
  for (const m of messages) {
    const time = Number(m.internalDate)
    if (
      !(time >= since && time <= now) ||
      m.labelIds?.some((l) => ['SPAM', 'TRASH', 'SENT', 'DRAFT'].includes(l))
    )
      continue
    const auth = header(m, 'authentication-results').split(/,\s*mx\.google\.com/i)[0]
    if (!/^mx\.google\.com;/i.test(auth.trim()) || !/;\s*dmarc=pass\b/i.test(auth)) continue
    const row = classify(m)
    const card = row.card
    if (
      !card?.carrier ||
      !['package', 'amazon'].includes(card.type) ||
      !Object.hasOwn(formats, card.carrier) ||
      !formats[card.carrier].test(card.ref)
    )
      continue
    if (seen.has(card.ref)) continue
    seen.add(card.ref)
    if (
      !activeStatus.test(card.status) ||
      row.blocked ||
      row.blockedDomain ||
      row.protectedSender ||
      /^(?:re|fw|fwd):/i.test(row.subject) ||
      header(m, 'in-reply-to')
    )
      continue
    matches.push({ ...shipment(row), time })
  }
  return matches
}
let scanning = false
export async function autoTrack() {
  const auto = prefs.autoTracking
  const since = auto.enabledAt
  if (scanning || !since || !connected() || !prefs.providers.EasyPost?.key) return
  scanning = true
  try {
    const now = Date.now()
    const start = Math.max(since, now - 14 * 864e5)
    const known = new Set(
      Object.values(records)
        .filter((r) => r.time >= now - 90 * 864e5)
        .map((r) => r.ref),
    )
    for (const info of candidates(allMail(start), start, now)) {
      if (!connected() || auto.enabledAt !== since || !prefs.providers.EasyPost?.key) break
      if (known.has(info.ref) || busy.has(info.id) || records[info.id]?.time >= now - 90 * 864e5)
        continue
      const month = billingMonth()
      if (auto.month !== month) {
        auto.month = month
        auto.used = 0
      }
      if (auto.used >= auto.limit) break
      // Reserve before POST. A lost response or restart must never trigger a second paid attempt.
      auto.used++
      persist()
      const data = { ...info, service: 'EasyPost', automatic: true, attempt: Date.now() }
      change(info.id, { ...data, pending: true })
      try {
        await check(data)
      } catch {
        auto.error = 'A tracker could not be started. Check the shipment in Mail and retry manually.'
        persist()
      }
    }
  } finally {
    scanning = false
  }
}
export function startTracking() {
  const scan = () => autoTrack().catch(() => console.warn('Automatic package scan failed'))
  setInterval(scan, 60000).unref()
  scan()
  async function poll() {
    for (const row of Object.values(records)) {
      if (!connected()) return
      if (
        !row.active ||
        !prefs.providers[row.service] ||
        Date.now() - row.attempt < 3600000 ||
        Date.now() - row.time > 45 * 864e5
      )
        continue
      await check(row).catch(() => {})
    }
  }
  setInterval(poll, 300000).unref()
  poll()
}
