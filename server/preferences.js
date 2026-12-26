import { account, read, save } from './google.js'
import { createHash } from 'node:crypto'

const file =
  'options-' +
  createHash('sha256')
    .update(account || 'unconfigured')
    .digest('hex')
    .slice(0, 20)
export const prefs = {
  rules: [],
  ai: { mode: 'off', model: 'anthropic/claude-opus-5.6', limit: 25 },
  providers: {},
  autoTracking: { enabledAt: 0, limit: 50, month: '', used: 0 },
  ...read(file),
}
export const persist = () => save(file, prefs)
export const shared = (d) =>
  [
    'gmail.com',
    'googlemail.com',
    'yahoo.com',
    'outlook.com',
    'hotmail.com',
    'icloud.com',
    'live.com',
    'me.com',
    'proton.me',
    'protonmail.com',
    'aol.com',
  ].includes(d)
export function marketingRule(row, scope, enabled) {
  if (
    !['email', 'domain'].includes(scope) ||
    typeof enabled !== 'boolean' ||
    row.protectedSender ||
    !row.email.includes('@')
  )
    throw Error('Unavailable for this sender.')
  if (scope === 'domain' && shared(row.domain) && enabled)
    throw Error('Shared email provider. Choose an individual sender.')
  const target = row[scope]
  prefs.rules = prefs.rules.filter((x) => x !== target)
  if (enabled) prefs.rules.push(target)
  persist()
}
export const billingMonth = () => new Date().toISOString().slice(0, 7)
export function options() {
  const { key, ...ai } = prefs.ai
  const auto = prefs.autoTracking
  return {
    ai: { ...ai, hasKey: !!key },
    providers: Object.keys(prefs.providers),
    rules: prefs.rules,
    autoTracking: {
      enabledAt: auto.enabledAt,
      limit: auto.limit,
      used: auto.month === billingMonth() ? auto.used : 0,
      error: auto.error,
    },
  }
}
export function configure({ service, key, client, mode, model, limit, remove }) {
  if (service === 'Bridge') {
    if (
      !['off', 'unsure', 'all'].includes(mode) ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 5000 ||
      !/^[-.\w/]{2,100}$/.test(model)
    )
      throw Error('Check your model ID and daily limit (1–5,000).')
    const previous = prefs.ai
    const secret = remove ? '' : key?.trim() || previous.key
    if (!secret && mode !== 'off') throw Error('Add a Bridge API key or choose Off.')
    prefs.ai = {
      ...previous,
      mode,
      model,
      limit,
      key: secret,
      enabledAt: mode === 'off' ? 0 : previous.enabledAt || Date.now(),
      error: '',
    }
  } else if (service === 'autoTracking') {
    if (!['on', 'off'].includes(mode) || !Number.isInteger(limit) || limit < 1 || limit > 500)
      throw Error('Choose a monthly limit of 1–500 packages.')
    if (mode === 'on' && !prefs.providers.EasyPost?.key) throw Error('Save an EasyPost key first.')
    const auto = prefs.autoTracking
    auto.enabledAt = mode === 'on' ? auto.enabledAt || Date.now() : 0
    auto.limit = limit
    auto.error = ''
  } else if (['UPS', 'FedEx', 'USPS', 'EasyPost'].includes(service)) {
    if (remove) {
      delete prefs.providers[service]
      if (service === 'EasyPost') prefs.autoTracking.enabledAt = 0
    } else {
      if (!key?.trim() || (service !== 'EasyPost' && !client?.trim()))
        throw Error('Missing credentials.')
      prefs.providers[service] = { key: key.trim(), client: client?.trim() }
    }
  } else throw Error('Unknown integration.')
  persist()
  return options()
}
