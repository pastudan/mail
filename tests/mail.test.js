import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { after } from 'node:test'
process.env.MAIL_HOME = mkdtempSync(tmpdir() + '/mail-tests-')
process.env.MAIL_ACCOUNT = 'me@example.org'
const { classify, parseCard, methods, bodyText, sender } = await import('../server/classify.js')
const { setMail } = await import('../server/sync.js')
const { publicIPv4, plan, messageSource } = await import('../server/actions.js')
after(() => rmSync(process.env.MAIL_HOME, { recursive: true, force: true }))
const list =
  '<https://news.example.org/u>,\r\n <mailto:leave@example.org?subject=stop%20now&body=unsubscribe>'
const msg = (subject, from = 'Team <team@news.example.org>', extra = {}) => ({
  id: '1',
  internalDate: Date.now(),
  payload: {
    headers: Object.entries({ From: from, Subject: subject, 'List-Unsubscribe': list, ...extra }).map(
      ([name, value]) => ({ name, value }),
    ),
  },
})
test('sender grouping handles suffixes, private domains and display names', () => {
  assert.equal(sender('"Store, Inc" <classes@news.juniper.example.org>').domain, 'example.org')
  assert.equal(sender('foo@a.company.co.uk').domain, 'company.co.uk')
  assert.equal(sender('foo@demo.github.io').domain, 'demo.github.io')
})
test('header presence and classification are independent', () => {
  for (const sub of [
    'Your payment confirmation',
    'Your workshop booking is confirmed',
    'Your receipt',
    'Security alert',
    'Notice of data breach',
    'Account verification code',
  ]) {
    const m = classify(msg(sub))
    assert.equal(m.kind, 'Updates', sub)
    assert.ok(m.list)
  }
  assert.equal(classify(msg('Sale on Friday')).kind, 'Marketing')
  assert.equal(classify(msg('Updates to our Terms of Service')).kind, 'Terms')
  assert.equal(classify(msg('Weekly summary', 'news@e.schwab.com')).protectedSender, true)
  assert.equal(classify(msg('Weekly summary', 'Schwab <news@not-schwab.com>')).protectedSender, false)
})
test('RFC 2369 header parsing filters unsafe options', () => {
  assert.deepEqual(methods(msg('test')), {
    web: 'https://news.example.org/u',
    mail: { to: 'leave@example.org', subject: 'stop now', body: 'unsubscribe' },
  })
  for (const input of [
    '<javascript:alert(0)>',
    '<http://test.org>',
    '<mailto:test@example.org?subject=foo%0ABcc%3Ax>',
    '<mailto:bad@example.org,more@example.org>',
    '<https://admin@localhost/>',
  ]) {
    assert.deepEqual(methods(msg('test', undefined, { 'List-Unsubscribe': input })), {})
  }
  assert.throws(() => messageSource({ to: 'test@example.org', subject: 'Header\nBcc: bad', body: 'hi' }))
})
test('one-click requires evidence of signed headers and aligned sender', () => {
  const extra = {
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    'Authentication-Results': 'mx.google.com; dkim=pass header.b=abcdefgh',
    'DKIM-Signature':
      'v=1; d=example.org; h=From:List-Unsubscribe:List-Unsubscribe-Post; b=abcdefghijkl',
  }
  assert.equal(methods(msg('Weekly', undefined, extra)).post, true)
  assert.equal(methods(msg('Weekly', 'foo@different.org', extra)).post, undefined)
  assert.equal(
    methods(
      msg('Weekly', undefined, { ...extra, 'DKIM-Signature': 'd=example.org; h=from; b=abcdefgh' }),
    ).post,
    undefined,
  )
})
test('blocks loopback and private networks for one-click', () => {
  for (const ip of [
    '::1',
    '0.0.0.0',
    '127.0.0.1',
    '169.254.169.254',
    '10.0.0.1',
    '192.168.0.2',
    '172.16.3.1',
    '100.64.0.1',
  ])
    assert.ok(!publicIPv4(ip))
  assert.ok(publicIPv4('8.8.8.8'))
})
test('bulk actions deduplicate and protect financial notices', () => {
  for (const [i, m] of [
    msg('Weekly'),
    msg('Monthly'),
    msg('Account', 'alerts@schwab.com'),
    msg('Your order confirmation', 'order@shop.example.com'),
  ].entries())
    setMail({ ...m, id: String(i) })
  const p = plan('unsubscribe', ['0', '1', '2', '3'])
  assert.equal(p.length, 3)
  assert.equal(p.filter((row) => !row.skip).length, 1)
  assert.equal(plan('block', ['2'])[0].skip, 'Protected sender')
})
test('merchant link tracking codes survive plain-text conversion', () => {
  const html =
    '<script>bad</script><a href="https://merchant.example/redirect?tracking=1Z999AA10123456784">Track order</a>'
  const b = bodyText({ mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } })
  assert.equal(b.text, 'Track order')
  const card = parseCard('Your order has shipped', b.evidence, 'merchant.com')
  assert.equal(card.title, 'UPS')
  assert.equal(card.status, 'Shipped')
  assert.equal(new URL(card.url).hostname, 'www.ups.com')
})
test('carrier, Amazon and United examples', () => {
  assert.equal(
    parseCard('Delivered', 'FedEx tracking number: 123456789012', 'shop.com').status,
    'Delivered',
  )
  assert.equal(parseCard('Your order', 'Invoice #123456789012', 'shop.com').title, null)
  assert.equal(
    parseCard('Out for delivery', '112-1234567-1234567', 'amazon.com').status,
    'Out for delivery',
  )
  assert.equal(
    parseCard(
      'Thanks for your purchase with United',
      'Flight 1 of 1 UA432 Fri, May 8, 2026',
      'united.com',
    ).detail,
    'UA432 · May 8, 2026',
  )
})
test('header exceptions seen during inbox review', () => {
  for (const [from, subject] of [
    ['notifications@github.com', 'Re: [team/project] Discussion'],
    ['alerts@example.org', 'Upcoming Changes to your Crypto Account'],
    ['notice@example.org', 'Property Taxes Due by December 1'],
    ['orders@example.org', 'Your workshop booking is confirmed'],
    ['info@example.org', 'Your balance for October'],
    ['mail@store.org', 'Your subscription is changing'],
  ])
    assert.equal(classify(msg(subject, from)).kind, 'Updates', subject)
  assert.equal(classify(msg('20% off your favorite cookware', 'news@store.org')).kind, 'Marketing')
})
test('carrier status comes from the subject before older body copy', () => {
  assert.equal(parseCard('Package delivered', 'Shipped on Monday', 'ups.com').status, 'Delivered')
  assert.equal(parseCard('Your Package is Coming Today', '', 'ups.com').status, 'Arriving')
  assert.equal(
    parseCard('DHL On Demand Delivery', 'Your Shipment Is On Its Way', 'dhl.com').status,
    'In transit',
  )
  assert.equal(parseCard('Your United purchase is being refunded', 'UA123', 'united.com'), undefined)
  assert.equal(parseCard('FedEx My Profile: Your profile has been updated', '', 'fedex.com'), undefined)
  assert.equal(parseCard('Rescheduled delivery', '', 'ups.com').status, 'Rescheduled')
})
test('recent cards group by tracking number and senders group by exact address', async () => {
  const { recentCards, senderRows } = await import('../src/organize.js')
  const a = {
    email: 'updates@shop.com',
    time: Date.now(),
    card: { ref: '1Z999AA10123456784', status: 'Delivered' },
  }
  const b = { ...a, time: a.time - 100000, card: { ...a.card, status: 'In transit' } }
  const c = { email: 'orders@shop.com', time: 0, card: { ref: 'older' } }
  assert.deepEqual(recentCards([a, b, c]), [a])
  assert.deepEqual(
    senderRows([a, b, c]).map((r) => r.total),
    [2, 1],
  )
})
test('Amazon email tracks a specific package and reads dates beyond the preview', async () => {
  const { deliveryLabel } = await import('../src/organize.js')
  const order = '111-1234567-1234567'
  const url =
    'https://www.amazon.com/progress-tracker/package?orderId=' +
    order +
    '&packageIndex=0&shipmentId=abc123&ref_=tracking'
  const text =
    'irrelevant '.repeat(100) +
    ' Arriving January 8 ' +
    order +
    ' https://www.amazon.com/gp/r.html?U=' +
    encodeURIComponent(url)
  const c = parseCard('Shipped: Book', text, 'amazon.com', new Date(2026, 11, 25).getTime())
  assert.equal(c.eta, '2027-01-08')
  assert.equal(deliveryLabel(c), 'Est. delivery Jan 8')
  assert.equal(c.packageId, order + '/abc123/0')
  assert.equal(c.url, url.split('&ref_')[0])
  for (const hostile of [
    url.replace('amazon.com', 'amazon.com.example.org'),
    url.replace(order, '111-9999999-9999999'),
  ]) {
    assert.ok(!parseCard('Shipped: Book', order + ' ' + hostile, 'amazon.com').packageId)
  }
})
test('delivery windows use the email date and missing estimates stay explicit', async () => {
  const { deliveryEstimate } = await import('../server/orders.js')
  const { deliveryLabel } = await import('../src/organize.js')
  const result = deliveryEstimate('Arriving tomorrow 1 PM – 3 PM', new Date(2026, 11, 31).getTime())
  assert.equal(result.eta, '2027-01-01')
  assert.equal(result.window, '1 PM – 3 PM')
  assert.equal(deliveryLabel({ carrier: 'UPS', status: 'Label created' }), 'Delivery date TBD')
  assert.equal(deliveryLabel({ status: 'Delivered', eta: '2026-12-25' }), '')
})
