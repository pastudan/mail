import { isMainThread } from 'node:worker_threads'
import { createHash, randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

if (isMainThread) process.umask(0o077)
export const home = process.env.MAIL_HOME || homedir() + '/.local/share/mail-local'
mkdirSync(home, { recursive: true, mode: 0o700 })
export const origin = 'http://127.0.0.1:' + (process.env.PORT || 4317)
export const account = process.env.MAIL_ACCOUNT || read('account')?.email
export function read(name) {
  const file = home + '/' + name + '.json'
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
}
export function save(name, json) {
  const file = home + '/' + name + '.json'
  writeFileSync(file + '.tmp', JSON.stringify(json), { mode: 0o600 })
  renameSync(file + '.tmp', file)
}
const client = () =>
  (process.env.MAIL_CLIENT_HOME
    ? existsSync(process.env.MAIL_CLIENT_HOME + '/credentials.json')
      ? JSON.parse(readFileSync(process.env.MAIL_CLIENT_HOME + '/credentials.json', 'utf8'))
      : null
    : read('credentials')
  )?.installed
export const configured = () => !!client()?.client_id
const scopes = 'https://www.googleapis.com/auth/gmail.'
let session = read('token')
export const connected = () => !!session && session.email === account
export const writable = () => connected() && session.scope.split(' ').includes(scopes + 'modify')
export function disconnect() {
  session = null
  rmSync(home + '/token.json', { force: true })
}
let pending
export function login(write = false) {
  if (!configured()) throw Error('Add Google desktop credentials first.')
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(48).toString('base64url')
  pending = { state, verifier, until: Date.now() + 600000 }
  const params = new URLSearchParams({
    client_id: client().client_id,
    redirect_uri: origin + '/callback',
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: write ? scopes + 'modify ' + scopes + 'settings.basic' : scopes + 'readonly',
    login_hint: account || '',
    state,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + params
}
async function token(params) {
  const { client_id, client_secret } = client()
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id, client_secret, ...params }),
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw Error('Google authorization expired or failed. Reconnect Gmail.')
  const data = await res.json()
  return { ...data, expires: Date.now() + data.expires_in * 1000 }
}
export async function callback(params) {
  if (
    !pending ||
    Date.now() > pending.until ||
    params.get('state') !== pending.state ||
    !params.get('code')
  )
    throw Error('Sign-in canceled or expired. Try again.')
  const code_verifier = pending.verifier
  pending = null
  const t = await token({
    code: params.get('code'),
    code_verifier,
    redirect_uri: origin + '/callback',
    grant_type: 'authorization_code',
  })
  const r = await fetch(base + 'profile', { headers: { Authorization: 'Bearer ' + t.access_token } })
  if (!r.ok)
    throw Error('Cannot read profile. Check that the Gmail API is enabled and permission granted.')
  const { emailAddress: email } = await r.json()
  if (!email || email.toLowerCase() !== account?.toLowerCase())
    throw Error('Choose the configured Gmail address.')
  session = { ...t, email: account, refresh_token: t.refresh_token || session?.refresh_token }
  save('token', session)
}
const base = 'https://gmail.googleapis.com/gmail/v1/users/me/'
let refreshing
async function access() {
  if (!connected()) throw Error('Connect Gmail first.')
  if (session.expires < Date.now() + 60000) {
    const current = session
    refreshing ??= token({ refresh_token: session.refresh_token, grant_type: 'refresh_token' })
      .then((t) => {
        if (current !== session) throw Error('Account changed.')
        session = { ...current, ...t }
        save('token', session)
      })
      .finally(() => (refreshing = null))
    await refreshing
  }
  return session.access_token
}
export async function gmail(path, body, attempt = 0) {
  if (body && !writable()) throw Error('Enable mailbox actions in settings.')
  const bearer = await access()
  let res
  try {
    res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    if (!body && attempt < 3 && connected()) {
      await sleep(1000 * 2 ** attempt)
      return gmail(path, null, attempt + 1)
    }
    throw e
  }
  if (res.ok) return res.status === 204 ? {} : res.json()
  const reason = (await res.json().catch(() => null))?.error?.errors?.[0]?.reason
  if (!body && attempt < 6 && (res.status === 429 || res.status >= 500 || /rateLimit/i.test(reason))) {
    await sleep(Math.max(Number(res.headers.get('retry-after')) || 0, 2 ** attempt) * 1000)
    return gmail(path, null, attempt + 1)
  }
  throw Object.assign(Error('Gmail ' + res.status + ' ' + (reason || 'request failed')), {
    status: res.status,
  })
}
