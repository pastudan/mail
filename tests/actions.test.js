import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
process.env.MAIL_HOME = mkdtempSync(tmpdir() + '/mail-actions-')
process.env.MAIL_ACCOUNT = 'test@example.org'
function fakeToken(scope) {
  writeFileSync(
    process.env.MAIL_HOME + '/token.json',
    JSON.stringify({
      email: process.env.MAIL_ACCOUNT,
      expires: Date.now() + 3600000,
      access_token: 'fake',
      scope: 'https://www.googleapis.com/auth/gmail.' + scope,
    }),
  )
}
fakeToken('modify')
const requests = []
const original = globalThis.fetch
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body)
  requests.push({ url, body })
  if (url.endsWith('/bad/modify')) return Response.json({ error: {} }, { status: 403 })
  return Response.json({ id: 'test', labelIds: body.addLabelIds || [] })
}
after(() => {
  globalThis.fetch = original
  rmSync(process.env.MAIL_HOME, { recursive: true, force: true })
})
const { setMail, getMail } = await import('../server/sync.js')
const { act } = await import('../server/actions.js')
const { disconnect } = await import('../server/google.js')
for (const id of ['good', 'bad', 'another']) {
  setMail({
    id,
    internalDate: Date.now(),
    labelIds: ['INBOX'],
    payload: {
      headers: [
        { name: 'From', value: 'Shop <shop@news.example.org>' },
        { name: 'Subject', value: 'Spring sale' },
        { name: 'List-Unsubscribe', value: '<mailto:leave@example.org?subject=leave&body=remove%20me>' },
      ],
    },
  })
}
test('spam changes label IDs and reports partial Gmail errors', async () => {
  const results = await act({ action: 'spam', ids: ['good', 'bad'] })
  assert.equal(results.filter((r) => r.ok).length, 1)
  assert.equal(results.filter((r) => r.error).length, 1)
  assert.deepEqual(requests[0].body, { addLabelIds: ['SPAM'], removeLabelIds: ['INBOX'] })
  assert.deepEqual(getMail('good').labelIds, ['SPAM'])
  assert.deepEqual(getMail('bad').labelIds, ['INBOX'])
})
test('the block action creates one sender filter for duplicates', async () => {
  await act({ action: 'block', ids: ['good', 'another'] })
  assert.equal(requests.length, 3)
  assert.ok(requests.at(-1).url.endsWith('settings/filters'))
  assert.deepEqual(requests.at(-1).body, {
    criteria: { from: 'shop@news.example.org' },
    action: { addLabelIds: ['TRASH'] },
  })
})
test('email unsubscribe honors review choices and generates mail locally', async () => {
  const skipped = await act({ action: 'unsubscribe', ids: ['good'], selected: { good: 'skip' } })
  assert.equal(skipped[0].skip, 'Skipped')
  assert.equal(requests.length, 3)
  await act({ action: 'unsubscribe', ids: ['good', 'another'] })
  assert.equal(requests.length, 4)
  const raw = Buffer.from(requests.at(-1).body.raw, 'base64url').toString()
  assert.match(raw, /To: leave@example.org\r\n/)
  assert.equal(Buffer.from(raw.split('\r\n\r\n')[1], 'base64').toString(), 'remove me')
})
test('disconnected or read-only mode cannot submit actions', async () => {
  disconnect()
  await assert.rejects(act({ action: 'spam', ids: ['good'] }), /Enable/)
  fakeToken('readonly')
  const readonly = await import('../server/google.js?readonly')
  assert.equal(readonly.connected(), true)
  assert.equal(readonly.writable(), false)
  await assert.rejects(readonly.gmail('messages/send', { raw: 'test' }), /Enable/)
  assert.equal(requests.length, 4)
})
