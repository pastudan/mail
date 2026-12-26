import { amazonPackage, deliveryEstimate } from './orders.js'
import { prefs } from './preferences.js'
import { summarize } from './summary.js'
import { getDomain } from 'tldts'

export const header = (m, name) =>
  m.payload?.headers
    ?.filter((h) => h.name.toLowerCase() === name.toLowerCase())
    .map((h) => h.value)
    .join(', ') || ''
export const domainOf = (host) => getDomain(host, { allowPrivateDomains: true }) || host
export const validAddress = (s) => /^[a-z0-9_+.'%-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s)
export function sender(from) {
  const parts = from.trim().match(/^([^<>]*)<([^<>]+)>$/)
  const email = (parts ? parts[2] : from).trim().toLowerCase()
  const name = parts?.[1].trim().replace(/^"|"$/g, '') || email.split('@')[0] || 'Unknown'
  return { name, email, domain: domainOf(email.split('@').pop()) }
}
export function methods(m) {
  const result = {}
  const h = header(m, 'list-unsubscribe').replace(/\r?\n[ \t]+/g, ' ')
  const links = [...h.matchAll(/<([^<>]+)>/g)].map((x) => x[1])
  for (const link of links.length ? links : [h]) {
    try {
      const url = new URL(link.trim())
      if (url.protocol === 'https:' && !url.password && !url.username && !url.port)
        result.web ||= url.href
      if (url.protocol === 'mailto:') {
        const to = decodeURIComponent(url.pathname)
        const subject = url.searchParams.get('subject') || 'Unsubscribe'
        const body = url.searchParams.get('body') || 'Unsubscribe'
        if (
          validAddress(to) &&
          !/[\r\n\0]/.test(subject) &&
          subject.length <= 400 &&
          body.length <= 1000
        )
          result.mail ||= { to, subject, body }
      }
    } catch {}
  }
  const auth = header(m, 'authentication-results').split(/,\s*mx\.google\.com/i)[0]
  const { domain } = sender(header(m, 'from'))
  const signed = (m.payload?.headers || []).some((h) => {
    if (h.name.toLowerCase() !== 'dkim-signature') return false
    const fields = Object.fromEntries(h.value.split(';').map((p) => p.trim().split(/=(.*)/s)))
    const names = (fields.h || '')
      .toLowerCase()
      .split(':')
      .map((x) => x.trim())
    return (
      fields.d &&
      domainOf(fields.d) === domain &&
      names.includes('list-unsubscribe') &&
      names.includes('list-unsubscribe-post') &&
      /^mx\.google\.com;/i.test(auth.trim()) &&
      auth
        .split(';')
        .some(
          (part) =>
            /dkim=pass\b/i.test(part) &&
            fields.b &&
            fields.b.replace(/\s/g, '').startsWith(part.match(/header\.b="?([\w+/]+)/)?.[1] || '!'),
        )
    )
  })
  const unique = ['list-unsubscribe', 'list-unsubscribe-post'].every(
    (key) => m.payload?.headers?.filter((h) => h.name.toLowerCase() === key).length === 1,
  )
  if (
    result.web &&
    unique &&
    signed &&
    /^list-unsubscribe=one-click$/i.test(header(m, 'list-unsubscribe-post').trim())
  )
    result.post = true
  return result
}
export function decode(s = '') {
  return s
    .replace(/&(#x[\da-f]+|#\d+|nbsp|amp|quot|lt|gt|apos);/gi, (m, k) => {
      if (k.startsWith('#')) {
        const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1))
        return n >= 0 && n <= 1114111 ? String.fromCodePoint(n) : m
      }
      return { nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>', apos: "'" }[k] || m
    })
    .replace(/[\u200b-\u200f\ufeff]/g, '')
}
export function bodyText(payload) {
  const plain = [],
    html = []
  function visit(p) {
    if (p.filename) return
    if (p.body?.data && ['text/plain', 'text/html'].includes(p.mimeType)) {
      const text = Buffer.from(p.body.data, 'base64url').toString()
      if (p.mimeType === 'text/plain') plain.push(text)
      else html.push(text)
    }
    p.parts?.forEach(visit)
  }
  visit(payload)
  const markup = html.join('\n')
  const visible = decode(
    markup
      .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<(br|\/p|\/div|\/tr)\b[^>]*>/gi, '\n')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
  return {
    text: plain.join('\n').trim() || visible.trim(),
    html: markup,
    evidence: [plain.join(' '), visible, markup].join(' ').slice(0, 600000),
  }
}
export function parseCard(subject, content, domain, time) {
  const s = (subject + ' ' + content).replace(/\s+/g, ' ')
  const ups = s.match(/\b1Z[A-Z0-9]{16}\b/i)?.[0].toUpperCase()
  const usps =
    s
      .match(/(?:\busps\b|TrackConfirmAction|tLabels=)[^\d]{0,70}\b(9\d{19,21}|[A-Z]{2}\d{9}US)\b/i)?.[1]
      ?.toUpperCase() ||
    (domain === 'usps.com' && s.match(/\b9\d{19,21}\b/)?.[0])
  const fedex =
    s.match(
      /(?:fedex(?:\.com)?|trknbr=|tracknumbers=)[^\d]{0,65}(\d{12}|\d{15}|\d{20}|\d{22})\b/i,
    )?.[1] ||
    (domain === 'fedex.com' && s.match(/\b(\d{12}|\d{15}|\d{20}|\d{22})\b/)?.[1])
  const order = s.match(/\b\d{3}-\d{7}-\d{7}\b/)?.[0]
  const flight = s.match(/\bUA\s?(\d{1,4})\b/i)
  if (
    domain === 'united.com' &&
    !/refund|mileageplus offer/i.test(subject) &&
    (flight ||
      /itinerary|check in for|your flight|purchase with united|what to know about your trip|time to check in|boarding pass|united airlines booking confirmation|united reservation/i.test(
        subject,
      ))
  ) {
    const date = s
      .slice(flight?.index || 0)
      .match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? 20\d\d/i)?.[0]
    const route =
      s.match(/\b([A-Z]{3})\s*(?:→|to|–|-)\s*([A-Z]{3})\b/) ||
      s.match(/\(([A-Z]{3})\).{1,140}?\(([A-Z]{3})\)/)
    const status = /cancel[le]+d/i.test(subject)
      ? 'Canceled'
      : /delay/i.test(subject)
        ? 'Delayed'
        : /check[ -]?in/i.test(subject)
          ? 'Check in'
          : /boarding/i.test(subject)
            ? 'Boarding'
            : 'Itinerary'
    const departure = s.slice(flight?.index || 0).match(/\b(\d{1,2}:\d{2})\s*(AM|PM)\b/i)
    return {
      type: 'flight',
      title: route ? route[1] + ' → ' + route[2] : 'United Airlines',
      detail:
        [flight && 'UA' + flight[1], date, departure && departure[1] + ' ' + departure[2].toUpperCase()]
          .filter(Boolean)
          .join(' · ') || subject,
      status,
      url: 'https://www.united.com/en/us/flightstatus',
    }
  }
  if (
    !ups &&
    !usps &&
    !fedex &&
    (/how (?:did|was) your order|delivery address up|last call:|your question about|customer service forwarded|your message to the amazon marketplace|action advised|software package|package registry|package manager|free delivery on|document delivery service|promotional credit/i.test(
      subject,
    ) ||
      (domain === 'google.com' && /package|delivery/i.test(subject)))
  )
    return
  const parcel = domain === 'amazon.com' ? amazonPackage(content, order) : null
  const amazon =
    domain === 'amazon.com' &&
    (parcel ||
      order ||
      /^(ordered|delivered|shipped|arriving|out for delivery|delayed|order update|delivery update|return request|dropoff confirmed)|your amazon.*order/i.test(
        subject,
      ))
  const statusText = subject + ' ' + content.slice(0, 350)
  const stages = [
    [/label (?:has been )?created|awaiting carrier pickup|shipment ready for ups/i, 'Label created'],
    [/return request|return started/i, 'Return started'],
    [/dropoff confirmed|return received/i, 'Returned'],
    [/has been refunded|refund processed/i, 'Refunded'],
    [/order .*has arrived/i, 'Delivered'],
    [/order .* is confirmed|thanks for your delivery order/i, 'Ordered'],
    [/delay in shipping/i, 'Delayed'],
    [/winging its way/i, 'In transit'],
    [/working on your order|your next club shipment/i, 'Preparing'],
    [/there was an issue/i, 'Issue'],
    [/ready to ship|packed and ready|preparing to ship/i, 'Preparing'],
    [/en route|on its way|on the move/i, 'In transit'],
    [
      /your order is confirmed|order .*has been placed|thank you for your order|order received/i,
      'Ordered',
    ],
    [/delivered to you|delivery complete/i, 'Delivered'],
    [/delivery estimate update|delivery date changed|updated delivery details/i, 'Rescheduled'],
    [/pickup|pick up/i, 'Pickup'],
    [/issue with your order/i, 'Issue'],
    [/returned|refund issued/i, 'Returned'],
    [/rescheduled/i, 'Rescheduled'],
    [/payment declined/i, 'Payment declined'],
    [/couldn.t deliver|failed delivery|delivery attempt|not delivered|delivery exception/i, 'Exception'],
    [/cancel[le]+d/i, 'Canceled'],
    [/delayed|running late/i, 'Delayed'],
    [/out for delivery/i, 'Out for delivery'],
    [/will be delivered|scheduled for delivery|arriving|coming today|coming tomorrow/i, 'Arriving'],
    [/\bdelivered\b/i, 'Delivered'],
    [/on (?:its |the )?way|on the way|shipped|in transit/i, 'In transit'],
    [/order confirmed|order confirmation|ordered|thanks for your order/i, 'Ordered'],
  ]
  const status =
    stages.find(([r]) => r.test(subject))?.[1] ||
    stages.find(([r]) => r.test(statusText))?.[1] ||
    (/delivery update/i.test(subject)
      ? 'Delivery update'
      : /order update/i.test(subject)
        ? 'Order update'
        : domain === 'order.online'
          ? 'Ordered'
          : 'Update')
  if (
    ups ||
    usps ||
    fedex ||
    amazon ||
    (domain === 'ups.com' && /pre-arrival/i.test(subject)) ||
    /\b(shipment|package|delivery|order update|order confirmation|order confirmed|your order|has shipped|ready to ship|is en route|out for delivery|has been shipped|pick up your order)\b/i.test(
      subject,
    )
  ) {
    const tracking = ups || usps || fedex
    const carrier = ups ? 'UPS' : usps ? 'USPS' : fedex ? 'FedEx' : undefined
    const viaFedex = /\b(?:via|shipped (?:by|with)|carrier[: ])\s*fedex\b/i.test(s)
    const orderId = order || parcel?.order
    const url = ups
      ? 'https://www.ups.com/track?tracknum=' + ups
      : usps
        ? 'https://tools.usps.com/go/TrackConfirmAction?tLabels=' + usps
        : fedex
          ? 'https://www.fedex.com/fedextrack/?trknbr=' + fedex
          : viaFedex
            ? 'https://www.fedex.com/en-us/tracking.html'
            : amazon
              ? parcel?.packageUrl ||
                (orderId
                  ? 'https://www.amazon.com/gp/your-account/order-details?orderID=' + orderId
                  : 'https://www.amazon.com/gp/your-account/order-history')
              : null
    const item =
      amazon &&
      subject.match(/^(?:shipped|delivered|ordered|out for delivery|arriving)[^:]{0,45}:\s*(.+)$/i)?.[1]
    const estimate = deliveryEstimate(s, time)
    const merchantNotice =
      carrier &&
      domain !== carrier.toLowerCase() + '.com' &&
      status === 'In transit' &&
      !/in transit|carrier picked up|picked up by/i.test(subject)
    return {
      type: amazon ? 'amazon' : 'package',
      carrier,
      title: usps
        ? 'USPS'
        : amazon
          ? 'Amazon'
          : ups || domain === 'ups.com'
            ? 'UPS'
            : fedex || domain === 'fedex.com' || viaFedex
              ? 'FedEx'
              : domain === 'dhl.com'
                ? 'DHL'
                : null,
      detail: item || tracking || orderId || subject,
      status: merchantNotice ? 'Shipped' : status,
      url,
      packageId: parcel?.packageId,
      ...estimate,
      ref: tracking || orderId,
    }
  }
}
const critical =
  /\b(?:security (?:alert|code|incident|device)|data breach|verification code|passcode|password|account (?:access|notification|activity|alert|will be deleted)|signature requested|fraud|two.factor|sign.in|authorized third.party|action required)\b/i
const operations =
  /\b(?:property taxes|taxes due|credit score|credit\+|added you to|your balance|closing regions|subscription is changing|upcoming changes?|changes? to (?:our|your)|access for|security preference|verification|account notice|changes? (?:on|effective)|important (?:notice|update)|license renewal|upcoming renewal|changes? (?:are|is) coming|automatic renewal|service changes?|profile (?:was|has been) updated|your product on|balance due|billing changes?|your subscription|payment due|new device|your dispute|settlement|showroom details|ready for pickup|payment declined|billing notice|failed payment|service discontinuation|closing your account|new login|updated security|access granted)\b/i
const accountNotice =
  /\b(?:changes? to (?:your|the) [\w -]{0,32}account|your account (?:was|is|has)|account update|margin call|trade confirmation|proxy vote|shareholder|class action|settlement notice|scheduled maintenance|incident report|service disruption|access request|invited you|invitation:|sign-in|login|withdrawal|fraud|credit report|billing alert)\b/i
const transactional =
  /\b(receipt|invoice|statement|payment|autopay|paid|deposit|order [\w#-]+ confirmed|confirmed|confirmation|your tickets|your reservation|reservation reminder|refund|tracking|renewal|tax forms|waitlist|eligibility code|appointment|document is ready|wire transfer|transaction alert)\b/i
const terms =
  /\b(terms (?:of (?:use|service|sale)|(?:and|&) conditions)|privacy (?:notice|policy|choices)|user agreements?|service agreements?|updated terms|changes to (?:our |the )?terms|tos update)\b/i
export function classify(m) {
  const { name, email, domain } = sender(header(m, 'from'))
  const subject = header(m, 'subject') || '(no subject)'
  const snippet = decode(m.snippet).replace(/\s+/g, ' ')
  const labels = m.labelIds || []
  const list = !!m.payload?.headers?.some((h) => h.name.toLowerCase() === 'list-unsubscribe')
  const options = list ? methods(m) : {}
  let card = m.card || parseCard(subject, snippet, domain, m.internalDate)
  if (m.card?.status === 'Update') {
    const fresh = parseCard(subject, snippet, domain, m.internalDate)
    if (fresh && fresh.status !== 'Update') card = { ...m.card, status: fresh.status }
    if (!fresh && !m.card.ref && /your question about|action advised|how did your order/i.test(subject))
      card = null
  }
  const protectedSender = [
    'schwab.com',
    'schwabemail.com',
    'schwabalerts.com',
    'schwabplan.com',
  ].includes(domain)
  const summary = summarize(subject, domain)
  const reply = /^(re|fw|fwd):/i.test(subject) || !!header(m, 'in-reply-to')
  let kind = 'Humans',
    reason = 'Personal correspondence'
  if (protectedSender || critical.test(subject)) {
    kind = 'Updates'
    reason = protectedSender ? 'Protected Schwab sender' : 'Account or security notice'
  } else if (!reply && terms.test(subject)) {
    kind = 'Terms'
    reason = 'Terms or privacy notice'
  } else if (summary && (summary.type !== 'discussion' || domain === 'linkedin.com') && !reply) {
    kind = 'Updates'
    reason = summary.title
  } else if (
    accountNotice.test(subject) ||
    operations.test(subject) ||
    ['mercury.com', 'redwoodcu.org', 'splitwise.com', 'schwabfunds.com'].includes(domain)
  ) {
    kind = 'Updates'
    reason = 'Account or service notice'
  } else if (
    (domain === 'github.com' && (/notifications@/i.test(email) || /^(re: )?\[/i.test(subject))) ||
    (list && reply)
  ) {
    kind = 'Updates'
    reason = 'Discussion notification'
  } else if (
    !header(m, 'in-reply-to') &&
    /^(sales|marketing|business|outreach)@/i.test(email) &&
    /greetings|production schedule|product catalog|partnership opportunity|special offer/i.test(subject)
  ) {
    kind = 'Marketing'
    reason = 'Sales outreach'
  } else if (reply && !list) {
    reason = 'Reply or forward'
  } else if (card || transactional.test(subject)) {
    kind = 'Updates'
    reason = card ? 'Order, package or flight' : 'Transactional subject'
  } else if (
    list ||
    labels.includes('CATEGORY_PROMOTIONS') ||
    /newsletter|% off|\bsale\b|weekly digest/i.test(subject)
  ) {
    kind = 'Marketing'
    reason = list ? 'List-Unsubscribe header' : 'Promotion or newsletter'
  } else if (
    /no[_.-]?reply|notifications?|alerts?@/i.test(email) ||
    labels.some((l) => ['CATEGORY_UPDATES', 'CATEGORY_SOCIAL', 'CATEGORY_FORUMS'].includes(l))
  ) {
    kind = 'Updates'
    reason = 'Automated notification'
  }
  const rule = prefs.rules.includes(email) ? 'email' : prefs.rules.includes(domain) ? 'domain' : null
  const locked =
    protectedSender ||
    critical.test(subject) ||
    terms.test(subject) ||
    card ||
    transactional.test(subject) ||
    accountNotice.test(subject) ||
    operations.test(subject) ||
    summary ||
    ['mercury.com', 'redwoodcu.org', 'splitwise.com', 'schwabfunds.com'].includes(domain)
  const eligible =
    !locked &&
    !rule &&
    ![
      'fidelity.com',
      'investordelivery.com',
      'americanexpress.com',
      'robinhood.com',
      'chase.com',
      'bankofamerica.com',
      'capitalone.com',
      'citi.com',
      'paypal.com',
      'coinbase.com',
      'venmo.com',
      'stripe.com',
      'alpaca.markets',
      'ramp.com',
      'gusto.com',
      'wellsfargo.com',
      'onemedical.com',
      'intuit.com',
      'binance.us',
      'plaid.com',
    ].includes(domain) &&
    !labels.some((l) => ['SENT', 'DRAFT', 'TRASH', 'SPAM'].includes(l)) &&
    !/\b(otp|one.time|security|verification|code|bank|brokerage|balance|login|passcode|password|confidential|tax|medical|financial|portfolio|payment|deposit|authentication|sign.in)\b/i.test(
      subject + ' ' + snippet,
    )
  const uncertain =
    eligible &&
    reason !== 'Discussion notification' &&
    !summary &&
    ((!list && !header(m, 'in-reply-to') && ['Humans', 'Updates'].includes(kind)) ||
      (list && labels.includes('CATEGORY_UPDATES')) ||
      (reply && !header(m, 'in-reply-to')))
  const beforeRule = rule && !locked ? { kind, reason } : undefined
  if (rule && !locked) {
    kind = 'Marketing'
    reason = rule === 'email' ? 'Your sender rule' : 'Your domain rule'
  } else if (eligible && m.modelClass) {
    kind = m.modelClass
    reason = 'Bridge · ' + m.modelName
  }
  return {
    rule,
    beforeRule,
    ruleLocked: !!locked,
    eligible,
    uncertain,
    modelClass: m.modelClass,
    id: m.id,
    thread: m.threadId,
    time: Number(m.internalDate),
    name,
    email,
    domain,
    subject,
    snippet,
    labels,
    list,
    kind,
    reason,
    protectedSender,
    card: kind === 'Updates' ? card : null,
    summary: kind === 'Updates' && !card ? summary : null,
    methods: Object.keys(options),
    requested: m.requested,
    blocked: m.blocked,
    blockedDomain: m.blockedDomain,
    attachment: /multipart\/mixed/i.test(header(m, 'content-type')),
  }
}
