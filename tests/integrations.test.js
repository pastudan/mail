import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
const home = (process.env.MAIL_HOME = mkdtempSync(tmpdir() + '/mail-integration-'))
const email = (process.env.MAIL_ACCOUNT = 'me@example.org')
writeFileSync(
  home + '/token.json',
  JSON.stringify({
    email,
    expires: Date.now() + 3600000,
    access_token: 'dummy',
    scope: 'https://www.googleapis.com/auth/gmail.modify',
  }),
)
const original = globalThis.fetch
after(() => {
  globalThis.fetch = original
  rmSync(home, { recursive: true, force: true })
})
const { classify, parseCard, bodyText } = await import('../server/classify.js')
const { prefs, options, marketingRule, configure } = await import('../server/preferences.js')
const { consider } = await import('../server/ai.js')
const { lookup, track, decorate } = await import('../server/tracking.js')
const { storeFull, offlinePage, cachedPayload, attachmentInfo } = await import('../server/offline.js')
const { setMail } = await import('../server/sync.js')
const { act, plan, messageSource } = await import('../server/actions.js')
function msg(from = 'sales@promo.store.com', subject = 'RE: can we talk?', id = 'a') {
  return {
    id,
    internalDate: Date.now(),
    labelIds: ['INBOX'],
    payload: {
      headers: [
        { name: 'From', value: from },
        { name: 'Subject', value: subject },
      ],
    },
  }
}
test('marketing rule is local, reversible and leaves receipts alone', () => {
  const row = classify(msg())
  marketingRule(row, 'email', true)
  assert.equal(classify(msg()).kind, 'Marketing')
  assert.equal(classify(msg(undefined, 'Your receipt')).kind, 'Updates')
  marketingRule(row, 'email', false)
  assert.equal(classify(msg()).kind, 'Humans')
  assert.throws(() => marketingRule(classify(msg('name@gmail.com')), 'domain', true))
  assert.equal(classify(msg('sales@abc.com', 'RE: Spring product catalog')).kind, 'Marketing')
})
test('unusual notices avoid the marketing and human buckets', () => {
  for (const [from, subject] of [
    ['alerts@alpaca.markets', 'Your XYZ Order Has Been Executed'],
    ['notice@intuit.com', 'Your Schedule K-1 is available'],
    ['messages@linkedin.com', 'You have 3 new messages'],
  ]) {
    const m = msg(from, subject)
    m.payload.headers.push({ name: 'List-Unsubscribe', value: '<mailto:stop@example.org>' })
    assert.equal(classify(m).kind, 'Updates')
    assert.equal(classify(m).eligible, false)
  }
})
test('Bridge is off by default, handles uncertain new mail with redaction, never returns the key, enforces limits', async () => {
  let result,
    calls = 0
  globalThis.fetch = async (url, o) => {
    calls++
    assert.equal(url, 'https://router.bridgedesktop.com/v1/chat/completions')
    assert.doesNotMatch(o.body, /personal@|https:|343434|sales@/)
    return Response.json({ choices: [{ message: { content: 'Marketing' } }] })
  }
  const done = (r) => (result = r)
  await consider(msg(), done)
  assert.equal(calls, 0)
  configure({ service: 'Bridge', mode: 'unsure', limit: 1, key: 'very-secret', model: 'test' })
  assert.ok(!JSON.stringify(options()).includes('very-secret'))
  await consider({ ...msg(), internalDate: 1 }, done)
  await consider(msg('n@schwab.com'), done)
  await consider(msg(undefined, 'Security alert'), done)
  await consider(msg(undefined, 'Summer sale'), done)
  assert.equal(calls, 0)
  await consider({ ...msg(), snippet: 'personal@example.net https://example.org 343434' }, done)
  assert.equal(classify({ ...msg(), ...result }).kind, 'Marketing')
  await consider(msg(), done)
  assert.equal(calls, 1)
  configure({ service: 'Bridge', mode: 'all', limit: 4, model: 'test' })
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: 'SPAM' } }] })
  result = null
  await consider(msg(undefined, 'Summer sale'), done)
  assert.equal(result, null)
  assert.ok(prefs.ai.error)
})
test('domain trash filters require the exact reviewed host list and never set spam', async () => {
  setMail(msg())
  setMail(msg('other@store.com', 'Offer', 'b'))
  const [row] = plan('blockDomain', ['a'])
  assert.deepEqual(row.hosts, ['promo.store.com', 'store.com'])
  let request
  globalThis.fetch = async (url, o) => {
    request = JSON.parse(o.body)
    return Response.json({ id: 'f' })
  }
  assert.match((await act({ action: 'blockDomain', ids: ['a'] }))[0].error, /Review/)
  assert.ok(!request)
  await act({ action: 'blockDomain', ids: ['a'], reviewedHosts: row.hosts })
  assert.deepEqual(request, {
    criteria: { query: '{from:(@promo.store.com) from:(@store.com)}' },
    action: { addLabelIds: ['TRASH'] },
  })
})
test('offline cache round trips body, attachment data, and filename search', () => {
  const m = msg()
  const encode = (s) => Buffer.from(s).toString('base64url')
  m.payload.parts = [
    { mimeType: 'text/plain', body: { data: encode('purple dinosaur') } },
    { mimeType: 'application/pdf', filename: 'invoice.pdf', body: { size: 3, data: encode('pdf') } },
  ]
  storeFull(m)
  const p = cachedPayload(m.id)
  assert.equal(bodyText(p).text, 'purple dinosaur')
  assert.equal(p.parts[1].body.data, encode('pdf'))
  assert.ok(attachmentInfo(p)[0].available)
  assert.equal(offlinePage({ query: 'dino invoice' }).count, 1)
})
test('outgoing mail supports multiple recipients, cc, bcc and attachments', () => {
  const raw = Buffer.from(
    messageSource({
      to: 'a@example.org,b@example.org',
      cc: 'c@example.org',
      bcc: 'd@example.org',
      subject: 'Hello',
      body: 'Hi',
      attachments: [{ name: 'a b.pdf', data: 'cGRm' }],
    }),
    'base64url',
  ).toString()
  assert.match(raw, /Cc: c@example.org\r\nBcc: d@example.org/)
  assert.match(raw, /multipart\/mixed/)
  assert.match(raw, /a%20b.pdf/)
})
test('direct carriers and optional EasyPost map API data to status and ETA', async () => {
  for (const [carrier, ref] of [
    ['UPS', '1Z1234567890123456'],
    ['USPS', '9200000000000000000000'],
    ['FedEx', '123456789012'],
  ]) {
    const card = parseCard('Your shipment', carrier + ' tracking ' + ref, 'store.com')
    assert.equal(card.carrier, carrier)
    configure({ service: carrier, key: 'test', client: 'id' })
    const m = { ...msg('shop@store.com', 'Your shipment', carrier), card }
    setMail(m)
    globalThis.fetch = async (url, o) => {
      if (url.endsWith('/token')) return Response.json({ access_token: 'token' })
      assert.ok((url + (o.body || '')).includes(ref))
      assert.equal(o.headers.Authorization, 'Bearer token')
      if (carrier === 'UPS')
        return Response.json({
          trackResponse: {
            shipment: [
              {
                package: [
                  { currentStatus: { description: 'Delivered' }, deliveryDate: [{ date: '20261225' }] },
                ],
              },
            ],
          },
        })
      if (carrier === 'USPS')
        return Response.json([{ statusCategory: 'Delivered', expectedDeliveryDate: '2026-12-25' }])
      return Response.json({
        output: {
          completeTrackResults: [
            {
              trackResults: [
                {
                  latestStatusDetail: { statusByLocale: 'Delivered' },
                  dateAndTimes: [{ type: 'ESTIMATED_DELIVERY', dateTime: '2026-12-25' }],
                },
              ],
            },
          ],
        },
      })
    }
    const row = await track({ id: carrier, service: carrier, ref })
    assert.equal(row.card.status, 'Delivered')
    assert.equal(row.card.eta, '2026-12-25')
    assert.equal(decorate(classify(m)).card.tracked.active, false)
    globalThis.fetch = async () =>
      Response.json({ mode: 'production', id: 'trk_1', tracking_code: ref, status: 'in_transit' })
    assert.equal(
      (await lookup({ service: 'EasyPost', ref, carrier }, { key: 'test' })).status,
      'In transit',
    )
  }
})
test('return, delay, and order notices get distinct statuses without matching surveys or software', () => {
  for (const [subject, status] of [
    ['Your order #123 is confirmed', 'Ordered'],
    ['Return request confirmed for item', 'Return started'],
    ['Delivery update: headphones', 'Delivery update'],
    ['Your order has been refunded', 'Refunded'],
    ['Delay in shipping your order', 'Delayed'],
    ['Your order 345 has arrived', 'Delivered'],
  ]) {
    assert.equal(parseCard(subject, '', 'amazon.com')?.status, status)
  }
  assert.equal(parseCard('How did your order go?', '', 'store.com'), undefined)
  assert.equal(parseCard('[Action Advised] software package update', '', 'google.com'), undefined)
})
test('manual UPS observation has a timestamp, yields to newer mail and never polls', async () => {
  const { recordCheck } = await import('../server/tracking.js')
  const row = {
    time: 100,
    card: { carrier: 'UPS', ref: '1Z1234567890123457', status: 'Shipped', eta: 'tomorrow' },
  }
  recordCheck(row, 'Label created', 200)
  assert.equal(decorate(row).card.status, 'Label created')
  assert.equal(decorate(row).card.eta, undefined)
  assert.equal(decorate(row).card.tracked.active, false)
  assert.equal(decorate({ ...row, time: 300 }).card.status, 'Shipped')
})
test('saving and removing EasyPost credentials stays local and never echoes the key', () => {
  const previous = globalThis.fetch
  let requests = 0
  globalThis.fetch = () => {
    requests++
    throw Error('Unexpected network request')
  }
  try {
    const key = 'example-private-provider-key'
    const saved = configure({ service: 'EasyPost', key })
    assert.ok(saved.providers.includes('EasyPost'))
    assert.ok(!JSON.stringify(saved).includes(key))
    assert.ok(!JSON.stringify(options()).includes(key))
    const cleared = configure({ service: 'EasyPost', remove: true })
    assert.ok(!cleared.providers.includes('EasyPost'))
    assert.equal(requests, 0)
  } finally {
    globalThis.fetch = previous
  }
})

test('local thread history includes cached sent mail and online metadata adds missing replies', async (t) => {
  const { threadMessages, getMail } = await import('../server/sync.js')
  const threadId = 'aa11'
  const message = (id, n, labels) => ({
    ...msg('person@example.com', 'Re: Status', id),
    internalDate: Date.now() - n * 60000,
    threadId,
    labelIds: labels,
  })
  const sent = message('c1', 4, ['SENT'])
  const received = message('c3', 2, ['INBOX'])
  storeFull(sent)
  setMail(received)
  setMail(message('c2', 3, ['SPAM']))
  assert.deepEqual(
    (await threadMessages('c3', true)).map((m) => m.id),
    ['c1', 'c3'],
  )
  const fresh = message('c4', 1, ['SENT'])
  let url
  t.mock.method(globalThis, 'fetch', async (path) => {
    url = new URL(path)
    return Response.json({ messages: [fresh, received, sent] })
  })
  assert.deepEqual(
    (await threadMessages('c3')).map((m) => m.id),
    ['c1', 'c3', 'c4'],
  )
  assert.equal(url.pathname, '/gmail/v1/users/me/threads/aa11')
  assert.equal(url.searchParams.get('format'), 'metadata')
  assert.equal(getMail('c4').id, 'c4')
  assert.equal(plan('spam', ['c3'], true)[0].skip, 'Outside marketing')
})
