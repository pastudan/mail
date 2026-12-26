import { Worker } from 'node:worker_threads'
import { createHash } from 'node:crypto'
import { account, home, read, save, configured } from './google.js'
import { handle } from './mailbox.js'
import { validAddress } from './classify.js'

// Each secondary Gmail account owns a separate module graph, SQLite files, tokens,
// timers and preferences. Only the desktop OAuth client is shared.
const accounts = new Map([['primary', account]])
const workers = new Map(),
  oauth = new Map()
const keyOf = (email) => createHash('sha256').update(email).digest('hex').slice(0, 20)
function client(key, email) {
  if (key === 'primary') return handle
  if (workers.has(key)) return workers.get(key).call
  const worker = new Worker(new URL('./worker.js', import.meta.url), {
    env: {
      ...process.env,
      MAIL_HOME: home + '/accounts/' + key,
      MAIL_ACCOUNT: email,
      MAIL_CLIENT_HOME: home,
    },
    execArgv: [],
  })
  let n = 0
  const pending = new Map()
  const call = (path, input) =>
    new Promise((resolve, reject) => {
      const id = ++n
      pending.set(id, { resolve, reject })
      worker.postMessage({ id, path, input })
    })
  worker.on('message', ({ id, result, error }) => {
    const entry = pending.get(id)
    pending.delete(id)
    if (error) entry?.reject(Error(error))
    else entry?.resolve(result)
  })
  const stopped = () => {
    if (workers.get(key)?.worker === worker) workers.delete(key)
    for (const p of pending.values()) p.reject(Error('Mailbox worker stopped. Reopen Mail.'))
    pending.clear()
  }
  worker.on('error', stopped)
  worker.on('exit', stopped)
  workers.set(key, { worker, call })
  return call
}
export function startAccounts() {
  for (const email of read('accounts') || []) {
    if (!validAddress(email) || email === account) continue
    const key = keyOf(email)
    accounts.set(key, email)
    client(key, email)
  }
}
function forget(state) {
  const item = oauth.get(state)
  if (!item) return
  oauth.delete(state)
  clearTimeout(item.timer)
  if (!accounts.has(item.key) && ![...oauth.values()].some((x) => x.key === item.key))
    workers.get(item.key)?.worker.terminate()
}
export async function dispatch(path, input) {
  let key = input.mailbox ?? 'primary',
    email = accounts.get(key)
  if (path === '/api/accounts') {
    return Promise.all(
      [...accounts].map(async ([key, email]) => ({
        ...(await client(key, email)('/api/status', {})),
        key,
      })),
    )
  }
  if (path === '/api/add-account') {
    email = String(input.email || '')
      .trim()
      .toLowerCase()
    if (!configured() || !validAddress(email) || email.length > 254)
      throw Error('Enter a valid Gmail or Workspace address.')
    if ([...accounts.values()].some((x) => x?.toLowerCase() === email))
      throw Error('Account already added. Use its settings to reconnect.')
    if (oauth.size >= 8) throw Error('Too many pending sign-ins. Try again in ten minutes.')
    key = keyOf(email)
    path = '/api/connect'
    input = { write: false }
  } else if (!accounts.has(key)) throw Error('Unknown mailbox.')
  const result = await client(key, email)(path, input)
  if (path === '/api/connect') {
    const state = new URL(result.url).searchParams.get('state')
    const timer = setTimeout(() => forget(state), 600000).unref()
    oauth.set(state, { key, email, timer })
  }
  return result
}
export async function finishLogin(params) {
  const state = params.get('state')
  const login = oauth.get(state)
  if (!login) throw Error('Sign-in canceled or expired. Try again.')
  const { key, email } = login
  try {
    await client(key, email)('callback', params.toString())
    if (!accounts.has(key)) {
      save(
        'accounts',
        [...accounts.entries()]
          .filter(([k]) => k !== 'primary')
          .map(([, v]) => v)
          .concat(email),
      )
      accounts.set(key, email)
    }
  } finally {
    forget(state)
  }
}
