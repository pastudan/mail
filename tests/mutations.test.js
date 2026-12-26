import test from 'node:test'
import assert from 'node:assert/strict'
import { changeMessage, project, reconcile, writeQueue } from '../src/mutations.js'
import { api } from '../src/mailboxes.js'
import { actionIds, conversations } from '../src/organize.js'

const row = {
  id: 'a',
  box: 'primary',
  thread: 't',
  labels: ['INBOX', 'UNREAD'],
  email: 'abc@example.test',
  domain: 'example.test',
  name: 'A',
  kind: 'Humans',
}
const op = (action, ...ids) => ({ action, ids: new Set(ids) })

test('an archive removes the whole conversation immediately, and rolls back only unconfirmed members', () => {
  const rows = [row, { ...row, id: 'b' }]
  const ids = actionIds('archive', conversations(rows))
  const pending = [op('archive', ...ids)]
  assert.ok(rows.every((r) => !project(r, pending).labels.includes('INBOX')))
  const { success, failed } = reconcile(ids, [
    { id: 'a', ok: true, labels: ['UNREAD', 'IMPORTANT'] },
    { id: 'b', error: 'denied' },
  ])
  const result = rows.map((r) =>
    success.has(r.id) ? changeMessage(r, 'archive', success.get(r.id)) : r,
  )
  assert.deepEqual(result[0].labels, ['UNREAD', 'IMPORTANT'])
  assert.deepEqual(result[1].labels, ['INBOX', 'UNREAD'])
  assert.equal(failed[0].error, 'denied')
  assert.deepEqual(row.labels, ['INBOX', 'UNREAD'])
})
test('fresh mail can merge under pending actions without erasing a later click', () => {
  const actions = [op('star', 'a'), op('read', 'a'), op('unstar', 'a')]
  assert.deepEqual(project(row, actions.slice(0, 1)).labels, ['INBOX', 'UNREAD', 'STARRED'])
  const fresh = { ...row, labels: [...row.labels, 'Label_5'] }
  assert.deepEqual(project(fresh, actions).labels, ['INBOX', 'Label_5'])
  assert.deepEqual(project(fresh, actions.slice(1)).labels, ['INBOX', 'Label_5'])
  assert.equal(project(row, [op('unsubscribe', 'a')]).requested, undefined)
  assert.equal(project(row, [op('spam', 'a')]).labels.includes('INBOX'), false)
  assert.deepEqual(changeMessage({ ...row, labels: ['TRASH', 'SPAM'] }, 'inbox').labels, ['INBOX'])
})
test('the write queue orders overlapping changes while unrelated ones proceed even after rejection', async () => {
  const enqueue = writeQueue()
  const gate = Promise.withResolvers()
  const order = []
  const first = enqueue(['a', 'b'], async () => {
    order.push('archive')
    await gate.promise
    throw Error('offline')
  })
  const second = enqueue(['b'], () => order.push('star'))
  const third = enqueue(['a', 'b'], () => order.push('unstar'))
  await enqueue(['work:a'], () => order.push('work'))
  assert.deepEqual(order, ['archive', 'work'])
  gate.resolve()
  await assert.rejects(first, /offline/)
  await Promise.all([second, third])
  assert.deepEqual(order, ['archive', 'work', 'star', 'unstar'])
})
test('a failed account does not undo successful writes in a second account', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (JSON.parse(options.body).mailbox === 'primary') throw Error('offline')
    return Response.json([{ id: 'a', ok: true }])
  })
  const ids = ['a', 'work:a']
  const { success, failed } = reconcile(ids, await api('action', { ids, action: 'archive' }))
  assert.deepEqual([...success.keys()], ['work:a'])
  assert.equal(failed[0].error, 'offline')
  assert.equal(reconcile(ids, []).failed.length, 2)
})
test('marketing previews respect account boundaries and protected transactional mail', () => {
  const rule = {
    action: 'marketing',
    box: 'primary',
    scope: 'domain',
    target: row.domain,
    rules: [row.domain],
  }
  const next = project(row, [rule])
  assert.equal(next.kind, 'Marketing')
  assert.equal(project(next, [{ ...rule, rules: [] }]).kind, 'Humans')
  for (const extra of [{ box: 'work' }, { protectedSender: true }, { ruleLocked: true }])
    assert.equal(project({ ...row, ...extra }, [rule]).kind, 'Humans')
})
