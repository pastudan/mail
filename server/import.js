import { parseEnv } from 'node:util'
import { readFileSync } from 'node:fs'
import { account } from './google.js'
import { prefs, persist } from './preferences.js'
if (!account) throw Error('Configure the account first.')
const env = parseEnv(readFileSync('.env', 'utf8'))
if (
  env.BRIDGE_BASE_URL &&
  env.BRIDGE_BASE_URL.replace(/\/$/, '') !== 'https://router.bridgedesktop.com/v1'
)
  throw Error('Unexpected Bridge endpoint.')
if (env.BRIDGE_API_KEY) prefs.ai.key = env.BRIDGE_API_KEY
if (env.EASYPOST_API_KEY) prefs.providers.EasyPost = { key: env.EASYPOST_API_KEY }
persist()
console.log(
  'Bridge key configured:',
  !!prefs.ai.key,
  'Mode:',
  prefs.ai.mode,
  'Tracking providers:',
  Object.keys(prefs.providers),
)
