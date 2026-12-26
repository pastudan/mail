import { randomUUID } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIP } from 'node:net'
import { gmail, account, writable } from './google.js'
import { sender, validAddress, header, classify, methods } from './classify.js'
import { shared } from './preferences.js'
import { allMail, getMail, setMail } from './sync.js'

export function publicIPv4(address) {
  if (isIP(address) !== 4) return false
  const [a, b] = address.split('.').map(Number)
  return (
    a !== 0 &&
    a !== 10 &&
    a !== 127 &&
    a < 224 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && [0, 168, 88].includes(b)) &&
    !(a === 198 && [18, 19, 51].includes(b)) &&
    !(a === 203 && b === 0)
  )
}
async function postUnsubscribe(link) {
  const url = new URL(link)
  if (url.protocol !== 'https:' || url.port || isIP(url.hostname) || !url.hostname.includes('.'))
    throw Error('Unsafe destination')
  const { address } = await lookup(url.hostname, { family: 4 })
  if (!publicIPv4(address)) throw Error('Private destination refused')
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'POST',
        family: 4,
        lookup: (_, opts, done) => done(null, address, 4),
        signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      },
      (res) => {
        res.resume()
        if (res.statusCode >= 200 && res.statusCode < 300) resolve()
        else reject(Error('Provider returned HTTP ' + res.statusCode + ' · review the link manually'))
      },
    )
    req.on('error', reject)
    req.end('List-Unsubscribe=One-Click')
  })
}
function recipients(value, required = false) {
  if (!value && !required) return ''
  const list = String(value || '')
    .split(',')
    .map((item) => item.trim())
  if (list.length > 100 || !list.every(validAddress))
    throw Error('Use valid comma-separated email addresses.')
  return list.join(', ')
}
function fold(base64) {
  return (base64.match(/.{1,76}/g) || []).join('\r\n')
}
export function messageSource({ to, cc, bcc, subject, body, replyId, attachments = [] }) {
  if (
    typeof subject !== 'string' ||
    /[\r\n\0]/.test(subject) ||
    typeof body !== 'string' ||
    !body.trim()
  )
    throw Error('Check subject and message.')
  const headers = ['From: ' + account, 'To: ' + recipients(to, true)]
  if (cc) headers.push('Cc: ' + recipients(cc))
  if (bcc) headers.push('Bcc: ' + recipients(bcc))
  const words = Array.from(subject)
  const encoded = []
  for (let i = 0; i < words.length; i += 24)
    encoded.push('=?UTF-8?B?' + Buffer.from(words.slice(i, i + 24).join('')).toString('base64') + '?=')
  headers.push('Subject: ' + encoded.join('\r\n '), 'MIME-Version: 1.0')
  if (replyId && /^<[^\s<>]+>$/.test(replyId))
    headers.push('In-Reply-To: ' + replyId, 'References: ' + replyId)
  const text = [
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    fold(Buffer.from(body).toString('base64')),
  ]
  if (!attachments.length) return Buffer.from([...headers, ...text].join('\r\n')).toString('base64url')
  const boundary = 'mail-' + randomUUID()
  headers.push(
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
    '',
    '--' + boundary,
    ...text,
  )
  let size = 0
  for (const { name, data } of attachments) {
    if (
      !name ||
      /[\r\n\0]/.test(name) ||
      typeof data !== 'string' ||
      !/^[a-zA-Z\d+/]*={0,2}$/.test(data)
    )
      throw Error('Invalid attachment')
    size += Buffer.byteLength(data, 'base64')
    if (size > 15 * 1024 ** 2) throw Error('Attachments exceed 15 MB.')
    const filename = encodeURIComponent(name).replace(/'/g, '%27')
    headers.push(
      '--' + boundary,
      'Content-Type: application/octet-stream',
      "Content-Disposition: attachment; filename*=UTF-8''" + filename,
      'Content-Transfer-Encoding: base64',
      '',
      fold(data),
    )
  }
  return Buffer.from([...headers, '--' + boundary + '--', ''].join('\r\n')).toString('base64url')
}
export function send(input) {
  const m = input.reply && getMail(input.reply)
  return gmail('messages/send', {
    raw: messageSource({ ...input, replyId: m && header(m, 'message-id') }),
    threadId: m?.threadId,
  })
}
export function plan(action, ids, bulk = false) {
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 500)
    throw Error('Select between 1 and 500 messages.')
  const unique = new Map()
  const domains = action === 'blockDomain' ? allMail().map((m) => header(m, 'from')) : []
  const items = ids
    .map(getMail)
    .filter(Boolean)
    .sort((a, b) => Number(b.internalDate) - Number(a.internalDate))
  for (const m of items) {
    const { id, email, domain, kind, protectedSender, subject } = classify(m)
    const byDomain = action === 'blockDomain'
    const hosts = byDomain
      ? [
          ...new Set([
            domain,
            email.split('@').pop(),
            ...domains
              .map((v) => sender(v).email.split('@').pop())
              .filter((h) => h.endsWith('.' + domain) && validAddress('a@' + h)),
          ]),
        ].sort()
      : []
    const key = byDomain
      ? domain
      : action === 'block'
        ? email
        : action === 'unsubscribe'
          ? email + '|' + header(m, 'list-id')
          : id
    if (unique.has(key)) continue
    const choices = methods(m)
    let skip = ''
    const risky = ['unsubscribe', 'block', 'blockDomain', 'spam'].includes(action)
    if (risky && protectedSender) skip = 'Protected sender'
    else if (byDomain && (shared(domain) || !validAddress(email) || !validAddress('a@' + domain)))
      skip = 'Choose an individual sender'
    else if (byDomain && hosts.join(' ').length > 1000)
      skip = 'Too many subdomains. Choose an individual sender.'
    else if (byDomain && m.blockedDomain) skip = 'Already blocked'
    else if (risky && kind !== 'Marketing' && (bulk || ids.length > 1)) skip = 'Outside marketing'
    else if (action === 'block' && m.blocked) skip = 'Already blocked'
    else if (action === 'unsubscribe' && m.requested) skip = 'Already requested'
    else if (action === 'block' && !validAddress(email)) skip = 'Invalid address'
    else if (action === 'unsubscribe' && !choices.web && !choices.mail) skip = 'No supported header'
    const method = choices.post ? 'post' : choices.mail ? 'mail' : choices.web ? 'web' : null
    unique.set(key, {
      id,
      email: byDomain ? '@' + domain : email,
      hosts,
      subject: byDomain ? hosts.join(', ') : subject,
      skip,
      kind,
      ...(action === 'unsubscribe' ? { choices, method } : {}),
    })
  }
  return [...unique.values()]
}
const changes = {
  spam: [['SPAM'], ['INBOX']],
  archive: [[], ['INBOX']],
  inbox: [['INBOX'], ['SPAM', 'TRASH']],
  read: [[], ['UNREAD']],
  unread: [['UNREAD'], []],
  star: [['STARRED'], []],
  unstar: [[], ['STARRED']],
}
export async function act({ action, ids, selected = {}, reviewedHosts, bulk }) {
  if (!writable()) throw Error('Enable mailbox actions in settings first.')
  const result = []
  for (const row of plan(action, ids, bulk)) {
    const { id, email, skip, choices } = row
    if (skip || selected[id] === 'skip') {
      result.push({ id, email, skip: skip || 'Skipped' })
      continue
    }
    const m = getMail(id)
    try {
      if (action === 'unsubscribe') {
        const method = selected[id] || row.method
        if (method === 'post' && choices.post) await postUnsubscribe(choices.web)
        else if (method === 'mail' && choices.mail) await send(choices.mail)
        else throw Error('Open the link manually to finish')
        m.requested = Date.now()
      } else if (action === 'blockDomain') {
        if (JSON.stringify(row.hosts) !== JSON.stringify(reviewedHosts))
          throw Error('Domain list changed. Review again.')
        const filter = await gmail('settings/filters', {
          criteria: { query: '{' + row.hosts.map((host) => 'from:(@' + host + ')').join(' ') + '}' },
          action: { addLabelIds: ['TRASH'] },
        })
        m.blockedDomain = filter.id
      } else if (action === 'block') {
        const filter = await gmail('settings/filters', {
          criteria: { from: email },
          action: { addLabelIds: ['TRASH'] },
        })
        m.blocked = filter.id
      } else if (Object.hasOwn(changes, action)) {
        const [addLabelIds, removeLabelIds] = changes[action]
        const updated = await gmail('messages/' + id + '/modify', { addLabelIds, removeLabelIds })
        m.labelIds = updated.labelIds || []
      } else throw Error('Unknown action')
      // A body download or background sync may have enriched the same row
      // while Gmail was responding. Merge only the field this action changed.
      const current = getMail(id) || m
      if (Object.hasOwn(changes, action)) current.labelIds = m.labelIds
      else if (action === 'unsubscribe') current.requested = m.requested
      else if (action === 'block') current.blocked = m.blocked
      else current.blockedDomain = m.blockedDomain
      setMail(current)
      result.push({ id, email, ok: true, labels: current.labelIds, requested: current.requested })
    } catch (err) {
      result.push({ id, email, error: err.message })
    }
  }
  return result
}
