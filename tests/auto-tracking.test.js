import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const home = (process.env.MAIL_HOME = mkdtempSync(tmpdir() + '/mail-auto-'))
const email = (process.env.MAIL_ACCOUNT = 'test@example.org')
writeFileSync(
  home + '/token.json',
  JSON.stringify({ email, access_token: 'test', expires: Date.now() + 60000 }),
)
const original = globalThis.fetch
after(() => {
  globalThis.fetch = original
  rmSync(home, { recursive: true, force: true })
})
const { autoTrack, candidates, decorate, track } = await import('../server/tracking.js')
const { setMail } = await import('../server/sync.js')
const { classify } = await import('../server/classify.js')
const { options, configure, prefs } = await import('../server/preferences.js')
const ref = '1Z1234567890123456'
function shipment(id, code = ref, carrier = 'UPS', status = 'Shipped') {
  return {
    id,
    internalDate: Date.now(),
    labelIds: ['INBOX'],
    payload: {
      headers: [
        {
          name: 'Authentication-Results',
          value: 'mx.google.com; dkim=pass; dmarc=pass header.from=store.com',
        },
        { name: 'From', value: 'store@store.com' },
        { name: 'Subject', value: 'Your shipment' },
      ],
    },
    card: { type: 'package', carrier, ref: code, status },
  }
}
test('only authenticated, active shipments with carrier-specific codes qualify', () => {
  const good = shipment('a')
  const unverified = shipment('b')
  unverified.payload.headers.shift()
  const eligible = (...rows) => candidates(rows, 1, Date.now()).map((r) => r.ref)
  assert.deepEqual(eligible(good, shipment('dup')), [ref])
  assert.deepEqual(eligible(shipment('done', ref, 'UPS', 'Delivered'), good), [])
  assert.deepEqual(eligible(unverified), [])
  assert.deepEqual(eligible({ ...good, blocked: true }), [])
  for (const label of ['SPAM', 'SENT', 'TRASH', 'DRAFT'])
    assert.deepEqual(eligible({ ...good, labelIds: [label] }), [])
  for (const status of ['Canceled', 'Returned', 'Refunded', 'Update'])
    assert.deepEqual(eligible(shipment('other', ref, 'UPS', status)), [])
  assert.deepEqual(eligible(shipment('notUPS', '123456789012')), [])
  assert.deepEqual(eligible(shipment('order', '123-1111111-1234567', 'FedEx')), [])
  assert.deepEqual(eligible(shipment('usps', '9200000000000000000000', 'USPS')), [
    '9200000000000000000000',
  ])
  assert.deepEqual(eligible(shipment('fedex', '123456789012', 'FedEx')), ['123456789012'])
})
test('automatic tracking respects opt-in, duplicate mail, stops, hourly refresh IDs and monthly limits', async () => {
  const enable = (limit = 1, mode = 'on') => configure({ service: 'autoTracking', mode, limit })
  assert.throws(() => enable(), /EasyPost key/)
  configure({ service: 'EasyPost', key: 'test' })
  assert.throws(() => enable(0), /monthly limit/)
  const requests = []
  globalThis.fetch = async (url, o) => {
    requests.push([url, o.method])
    const code = o.body ? JSON.parse(o.body).tracker.tracking_code : ref
    return Response.json({
      id: 'trk_test',
      tracking_code: code,
      mode: 'production',
      status: 'in_transit',
      est_delivery_date: '2027-01-08',
    })
  }
  setMail({ ...shipment('old', '1Z1234567890123400'), internalDate: Date.now() - 10000 })
  await autoTrack()
  assert.equal(requests.length, 0)
  enable()
  await autoTrack()
  assert.equal(requests.length, 0)
  const m = shipment('a')
  setMail(m)
  setMail(shipment('dup'))
  await Promise.all([autoTrack(), autoTrack()])
  assert.equal(requests.length, 1)
  assert.equal(requests[0][1], 'POST')
  const card = decorate(classify(m)).card
  assert.equal(card.tracked.automatic, true)
  assert.equal(card.eta, '2027-01-08')
  assert.equal(options().autoTracking.used, 1)
  await track({ id: 'a', service: 'EasyPost', ref })
  assert.deepEqual(requests[1], ['https://api.easypost.com/v2/trackers/trk_test', 'GET'])
  await track({ id: 'a', service: 'stop', ref })
  assert.equal(decorate(classify(m)).card.tracked, undefined)
  setMail(shipment('follow-up'))
  setMail(shipment('second', '123456789012', 'FedEx'))
  await autoTrack()
  assert.equal(requests.length, 2)
  enable(2)
  await autoTrack()
  assert.equal(requests.length, 3)
  assert.equal(options().autoTracking.used, 2)
  assert.equal(decorate(classify(m)).card.tracked, undefined)
  enable(5, 'off')
  setMail(shipment('disabled', '1Z1234567890123499'))
  await autoTrack()
  assert.equal(requests.length, 3)
  configure({ service: 'EasyPost', remove: true })
  assert.equal(prefs.autoTracking.enabledAt, 0)
})
test('a lost response never automatically retries a potentially billed request', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    throw Error('offline')
  }
  configure({ service: 'EasyPost', key: 'test' })
  configure({ service: 'autoTracking', mode: 'on', limit: 50 })
  const failed = shipment('failed', '1Z1234567890123421')
  setMail(failed)
  await autoTrack()
  const before = calls
  await autoTrack()
  assert.ok(before >= 1)
  assert.equal(calls, before)
  assert.match(decorate(classify(failed)).card.autoNotice, /retry manually/)
  configure({ service: 'EasyPost', remove: true })
  assert.equal(options().autoTracking.enabledAt, 0)
})
