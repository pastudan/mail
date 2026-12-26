import test from 'node:test'
import assert from 'node:assert/strict'
import { formattedMail } from '../server/html.js'
import { actionIds, conversations, senderRows, recentCards } from '../src/organize.js'
import { api, accountLabels } from '../src/mailboxes.js'

test('the HTML allowlist keeps inline formatting and hides quoted history without passing through resources', () => {
  const result =
    formattedMail(`<html><head><base href="https://blocked.example"><style>p{background:url(blocked)}</style></head><body onload="blocked">
 <p style="color:#abc;background:url(blocked);position:fixed">Review &amp; comment</p>
 <table background="blocked"><tr><td colspan="2">Total</td></tr></table>
 <a href="https://good.example/info" ping="blocked">link</a>
 <a href="javascript:blocked">bad</a><a href="https://blocked:secret@good.example">bad</a>
 <script>blocked</script><svg><image href="blocked"/></svg><form>blocked</form>
 <iframe src="blocked"></iframe><img srcset="blocked" src="cid:blocked" alt="Description">
 <div class="gmail_quote">Old message</div></body></html>`)
  assert.equal(result.images, true)
  const data = JSON.stringify(result)
  assert.doesNotMatch(data, /blocked|javascript|onload|srcset|cid:|position|ping/)
  assert.match(data, /Review & comment/)
  assert.match(data, /Description/)
  assert.match(data, /"colspan":2/)
  assert.match(data, /"quote":true/)
  assert.match(data, /"color":"#abc"/)
  assert.deepEqual(data.match(/"href":"[^"]+"/g), ['"href":"https://good.example/info"'])
})
test('fallback handles empty, excessively large and deep mail', () => {
  for (const html of [
    '',
    '<img src="https://example.com/">',
    '<div>'.repeat(85) + 'deep',
    'a'.repeat(1500001),
  ])
    assert.equal(formattedMail(html), null)
  assert.ok(formattedMail('<table><tr><td>Not closed'))
})
test('conversation summaries and filters respect account boundaries and genuine Gmail thread IDs', () => {
  const row = {
    box: 'primary',
    email: 'a@domain.test',
    subject: 'Same',
    thread: 'abc',
    id: '2',
    labels: [],
    time: Date.now(),
    card: { ref: 'x', packageId: 'p' },
  }
  const rows = [
    row,
    { ...row, id: '1', labels: ['UNREAD'] },
    { ...row, id: '3', thread: 'def' },
    { ...row, id: 'work:2', box: 'work' },
  ]
  const heads = conversations(rows)
  assert.deepEqual(
    heads.map((x) => x.memberIds),
    [['2', '1'], ['3'], ['work:2']],
  )
  assert.ok(heads[0].threadUnread)
  assert.deepEqual(actionIds('read', heads), ['2', '1', '3', 'work:2'])
  assert.deepEqual(actionIds('archive', [heads[0]]), ['2', '1'])
  assert.deepEqual(actionIds('spam', [heads[0]]), ['2'])
  assert.equal(senderRows(rows).length, 2)
  assert.equal(recentCards(rows).length, 2)
})
test('mailbox routing isolates shared IDs, preserves bulk safeguards, and rejects a foreign reply', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, opts) => {
    const req = JSON.parse(opts.body)
    calls.push(req)
    return Response.json(
      req.ids ? [{ id: req.ids[0] }] : path === '/api/thread' ? [{ id: '1', thread: 'abc' }] : {},
    )
  })
  const thread = await api('thread', { id: 'work:1' })
  assert.equal(thread[0].thread, 'work:abc')
  assert.equal(calls[0].mailbox, 'work')
  assert.equal(calls[0].id, '1')
  const results = await api('action', {
    ids: ['1', 'work:1'],
    selected: { 1: 'skip', 'work:1': 'mail' },
  })
  assert.deepEqual(
    results.map((r) => r.id),
    ['1', 'work:1'],
  )
  assert.deepEqual(calls.slice(1), [
    { ids: ['1'], selected: { 1: 'skip' }, bulk: true, mailbox: 'primary' },
    { ids: ['1'], selected: { 1: 'mail' }, bulk: true, mailbox: 'work' },
  ])
  await assert.rejects(() => api('send', { reply: 'work:1' }, 'primary'), /different account/)
  assert.equal(calls.length, 3)
  await api('send', { reply: 'work:1' }, 'work')
  assert.equal(calls[3].reply, '1')
  assert.equal(calls[3].mailbox, 'work')
  const accounts = ['me@gmail.com', 'someone@local.org', 'me@local.org', 'you@corp.test'].map(
    (account, key) => ({ account, key, connected: true }),
  )
  assert.deepEqual(Object.values(accountLabels(accounts)), [
    'me',
    'someone@local.org',
    'me@local.org',
    'corp',
  ])
})

test('label names, nesting and unread counts stay scoped to their mailbox', async () => {
  const { labelRows } = await import('../src/labels.js')
  const accounts = ['primary', 'other'].map((key) => ({
    key,
    account: key + '@example.org',
    gmailLabels: [{ id: 'Label_1', name: 'Client/Notes', color: { backgroundColor: '#abcdef' } }],
  }))
  const rows = ['primary', 'primary', 'other'].map((box, id) => ({
    id: String(id),
    box,
    thread: 'thread',
    labels: ['UNREAD', 'Label_1'],
  }))
  const labels = labelRows(accounts, rows)
  assert.deepEqual(
    labels.map((l) => [l.key, l.unread, l.rows.length]),
    [
      ['label/primary/Label_1', 1, 2],
      ['label/other/Label_1', 1, 1],
    ],
  )
  assert.equal(labels[0].name, 'Client/Notes')
  assert.equal(labels[0].color.backgroundColor, '#abcdef')
  assert.equal(labelRows([accounts[1]], rows)[0].rows[0].id, '2')
})
test('a conversation displays each participant once, starting with the latest', () => {
  const items = ['Ada Reed', 'Kai Ray', 'Ada Reed'].map((name, id) => ({
    id: String(id),
    name,
    email: name.split(' ')[0] + '@example.org',
    labels: [],
    thread: 'shared',
  }))
  assert.equal(conversations(items)[0].participants, 'Ada, Kai')
})
