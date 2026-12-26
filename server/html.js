// Parse outside the browser. The renderer only gets text and an explicit set of
// formatting nodes, never message markup, arbitrary attributes or raw CSS.
import { parse } from 'parse5'
const tags = new Set(
  'a abbr address article aside b bdi bdo blockquote br caption center code dd del div dl dt em font footer h1 h2 h3 h4 h5 h6 header hr i ins kbd li main mark ol p pre s section small span strong sub sup table tbody td tfoot th thead tr u ul wbr'.split(
    ' ',
  ),
)
const drop = new Set(
  'head style script link meta base iframe frame frameset object embed applet form input select option textarea button template audio video source track canvas noscript noembed noframes plaintext xmp'.split(
    ' ',
  ),
)
const color = /^(?:#[a-f\d]{3,8}|(?:rgb|rgba|hsl|hsla)\([\d.,%\s]+\)|[a-z]{3,20})$/i
const size = /^(?:0|\d{1,3}(?:\.\d{1,2})?(?:px|pt|%|em|rem))$/
function formatting(a) {
  const style = {}
  const entries = [
    ['color', a.color],
    ['background-color', a.bgcolor],
    ['text-align', a.align],
    ['width', a.width?.replace(/^(\d+)$/, '$1px')],
  ]
  for (const d of (a.style || '').slice(0, 4096).split(';')) {
    const i = d.indexOf(':')
    if (i > 0)
      entries.push([
        d.slice(0, i).trim().toLowerCase(),
        d
          .slice(i + 1)
          .trim()
          .replace(/\s*!important$/i, ''),
      ])
  }
  for (const [key, v] of entries) {
    if (!v || v.length > 64) continue
    if (['background', 'background-color', 'color'].includes(key) && color.test(v))
      style[key === 'color' ? 'color' : 'backgroundColor'] = v
    if (key === 'font-weight' && /^(bold|normal|[1-9]00)$/.test(v)) style.fontWeight = v
    if (key === 'font-style' && /^(normal|italic)$/.test(v)) style.fontStyle = v
    if (key === 'font-size' && /^(?:[89]|[1-4]\d)(?:px|pt)$/.test(v)) style.fontSize = v
    if (key === 'text-align' && /^(left|right|center|justify)$/.test(v)) style.textAlign = v
    if (key === 'text-decoration' && /^(underline|line-through|overline)$/.test(v))
      style.textDecoration = v
    if (key === 'vertical-align' && /^(top|middle|bottom|baseline)$/.test(v)) style.verticalAlign = v
    if (['width', 'max-width'].includes(key) && /^(?:\d{1,3}px|\d{1,2}%|100%)$/.test(v))
      style[key === 'width' ? 'width' : 'maxWidth'] = v
    if (
      ['padding', 'margin'].includes(key) &&
      v.split(/\s+/).length <= 4 &&
      v
        .split(/\s+/)
        .every((x) => x === 'auto' || (size.test(x) && parseFloat(x) <= 48 && /^(0|\d+px)$/.test(x)))
    )
      style[key] = v
  }
  return style
}
export function formattedMail(html) {
  if (!html?.trim() || html.length > 1500000) return null
  let nodes = 0,
    hasText = false,
    images = false
  function visit(n, depth) {
    if (++nodes > 16000 || depth > 80) throw Error('Message exceeds rendering limit')
    if (n.nodeName === '#text') {
      if (n.value.trim()) hasText = true
      return n.value
    }
    const t = n.tagName
    if (n.namespaceURI !== 'http://www.w3.org/1999/xhtml' || drop.has(t)) return null
    const a = Object.fromEntries(n.attrs.map(({ name, value }) => [name, value]))
    if (t === 'img') {
      images = true
      if (!a.alt?.trim()) return null
      hasText = true
      return { tag: 'span', alt: true, children: [a.alt.slice(0, 300)] }
    }
    if (
      a.hidden !== undefined ||
      /\b(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(a.style || '')
    )
      return null
    const el = {
      tag: tags.has(t) ? t : 'span',
      children: n.childNodes.map((c) => visit(c, depth + 1)).filter(Boolean),
    }
    if (t === 'a' && a.href && a.href.length <= 8192) {
      try {
        const u = new URL(a.href)
        if (u.protocol === 'https:' && !u.username && !u.password) el.href = u.href
      } catch {}
    }
    if (t === 'th' || t === 'td')
      for (const k of ['colspan', 'rowspan']) if (/^[1-9]\d?$/.test(a[k])) el[k] = Number(a[k])
    if (/(?:^|\s)gmail_quote(?:\s|$)/.test(a.class || '') || (t === 'blockquote' && a.type === 'cite'))
      el.quote = true
    if (a.dir === 'rtl') el.dir = 'rtl'
    el.style = formatting(a)
    return el
  }
  try {
    const body = parse(html)
      .childNodes.find((n) => n.tagName === 'html')
      ?.childNodes.find((n) => n.tagName === 'body')
    const root = visit(body, 0)
    if (!root || !hasText) return null
    root.tag = 'div'
    return { root, images }
  } catch {
    return null
  }
}
