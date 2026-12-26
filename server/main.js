import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
// Demo mode never imports Gmail, reads the mail directory or starts workers.
const demo = process.argv.includes('--demo')
const dev = !demo && process.argv.includes('--dev')
const origin = demo ? 'http://127.0.0.1:4318' : (await import('./google.js')).origin
const { boot } = demo ? {} : await import('./mailbox.js')
const { dispatch, finishLogin, startAccounts } = demo ? {} : await import('./accounts.js')
const host = new URL(origin).host
async function api(path, req) {
  if (
    req.method !== 'POST' ||
    req.headers.origin !== origin ||
    req.headers['content-type'] !== 'application/json'
  )
    throw Error('Invalid local request')
  if (demo) {
    if (path === '/api/accounts')
      return [{ key: 'primary', connected: false, configured: false, progress: {}, demo: true }]
    throw Error('This is an isolated demo. Start Mail without --demo to connect a mailbox.')
  }
  let raw = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > (path === '/api/send' ? 23_000_000 : 1_000_000)) throw Error('Request too large')
  }
  const input = JSON.parse(raw)
  return dispatch(path, input)
}
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.headers.host !== host) {
    res.writeHead(403)
    res.end()
    return
  }
  try {
    const url = new URL(req.url, origin)
    if (url.pathname === '/health') return res.end('mail-local-v1')
    if (!demo && url.pathname === '/callback') {
      await finishLogin(url.searchParams)
      res.writeHead(303, { Location: '/' })
      return res.end()
    }
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify(await api(url.pathname, req)))
    }
    if (vite) return vite.middlewares(req, res)
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    if (
      /^\/marks\/(?:mail\.(?:svg|png)|ups\.svg|amazon\.svg|fedex\.svg|usps\.svg|united\.jpg)$/.test(path)
    ) {
      res.setHeader(
        'Content-Type',
        path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.png') ? 'image/png' : 'image/jpeg',
      )
      return res.end(readFileSync('dist' + path))
    }
    if (!/^\/(index\.html|assets\/[a-zA-Z0-9_.-]+)$/.test(path)) throw Error('Not found')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'",
    )
    res.setHeader(
      'Content-Type',
      { css: 'text/css', js: 'text/javascript', html: 'text/html' }[path.split('.').pop()] ||
        'application/octet-stream',
    )
    res.end(readFileSync('dist' + path))
  } catch (e) {
    res.statusCode = 400
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: e.code === 'ENOENT' ? 'Run npm run build first' : e.message }))
  }
})
const vite = dev
  ? await (
      await import('vite')
    ).createServer({ server: { middlewareMode: true, hmr: { server }, cors: false }, appType: 'spa' })
  : null
server.listen(Number(new URL(origin).port), '127.0.0.1', () => {
  console.log('Mail at ' + origin)
  if (demo) return
  boot()
  startAccounts()
})
if (process.env.MAIL_DESKTOP_PARENT) {
  const parent = Number(process.env.MAIL_DESKTOP_PARENT)
  setInterval(() => {
    if (process.ppid !== parent) process.exit(0)
  }, 3000).unref()
}
