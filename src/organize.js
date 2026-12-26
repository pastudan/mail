// Keep the latest carrier event for a tracking number. Order IDs can cover
// separate packages, so include the item description when available.
export function recentCards(mail, now = Date.now()) {
  const seen = new Set(),
    packages = new Set()
  return mail.filter((m) => {
    const c = m.card
    if (!c || now - m.time > 14 * 864e5) return false
    const key =
      (m.box || 'primary') +
      '|' +
      (c.type === 'flight'
        ? c.detail
        : c.ref
          ? c.ref + (c.type === 'amazon' ? c.detail : '')
          : c.type === 'amazon'
            ? c.detail
            : m.id)
    if (c.packageId) {
      if (packages.has(m.box + '|' + c.packageId)) return false
      packages.add(m.box + '|' + c.packageId)
    } else if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
export function senderRows(mail) {
  const bySender = new Map()
  for (const m of mail) {
    const address = (m.box || 'primary') + '|' + m.email
    let r = bySender.get(address)
    if (!r) {
      r = { ...m, total: 0 }
      bySender.set(address, r)
    }
    r.total++
  }
  return [...bySender.values()].sort((a, b) => b.total - a.total)
}

// A calendar date belongs to the delivery address. Interpret it at local noon
// so UTC conversion never shifts the day displayed to the reader.
export function deliveryLabel(c) {
  if (
    !c ||
    c.type === 'flight' ||
    /^(delivered|returned|canceled|refund|return |payment declined|pickup)/i.test(c.status)
  )
    return ''
  if (!c.eta)
    return c.carrier ||
      c.type === 'amazon' ||
      [
        'Shipped',
        'In transit',
        'Arriving',
        'Out for delivery',
        'Label created',
        'Delayed',
        'Rescheduled',
        'Preparing',
      ].includes(c.status)
      ? 'Delivery date TBD'
      : ''
  const day = /^\d{4}-\d{2}-\d{2}$/.test(c.eta)
    ? new Date(c.eta + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : c.eta
  return 'Est. delivery ' + day + (c.window ? ' · ' + c.window : '')
}

// Gmail's thread ID is authoritative. Input is newest first, already filtered to the view.
export function conversations(rows) {
  const grouped = new Map()
  for (const row of rows) {
    const key = (row.box || 'primary') + '|' + (row.thread || row.id)
    const head = grouped.get(key)
    if (!head) {
      grouped.set(key, { ...row, memberIds: [row.id] })
      continue
    }
    head.memberIds.push(row.id)
    const authors = (head.authors ||= new Map([[head.email, head.name]]))
    authors.set(row.email, row.name)
    if (authors.size > 1)
      head.participants =
        [...authors.values()]
          .slice(0, 3)
          .map((n) => n.split(/[ ,]/)[0])
          .join(', ') + (authors.size > 3 ? '…' : '')
    head.threadUnread ||= row.labels.includes('UNREAD')
    head.attachment ||= row.attachment
  }
  return [...grouped.values()]
}
export const actionIds = (action, rows) => [
  ...new Set(
    rows.flatMap((row) =>
      ['archive', 'inbox', 'read', 'unread'].includes(action) && row.memberIds
        ? row.memberIds
        : [row.id],
    ),
  ),
]
