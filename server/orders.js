// Extract only the package identifiers. Never follow a redirect in a message
// or pass arbitrary paths or query parameters on to the browser.
export function amazonPackage(content, order) {
  for (const match of content.matchAll(
    /https:\/\/www\.amazon\.com\/(?:gp\/r\.html|progress-tracker\/package)\?[^\s<>"']{1,4096}/gi,
  )) {
    try {
      let url = new URL(match[0].replaceAll('&amp;', '&'))
      if (url.pathname === '/gp/r.html') url = new URL(url.searchParams.get('U'))
      if (url.origin !== 'https://www.amazon.com' || url.pathname !== '/progress-tracker/package')
        continue
      const id = url.searchParams.get('orderId')
      const index = url.searchParams.get('packageIndex')
      const shipment = url.searchParams.get('shipmentId')
      if (
        !/^\d{3}-\d{7}-\d{7}$/.test(id) ||
        (order && order !== id) ||
        !/^\d{1,4}$/.test(index) ||
        !shipment ||
        !/^[-\w]{1,64}$/.test(shipment)
      )
        continue
      const params = new URLSearchParams({ orderId: id, packageIndex: index, shipmentId: shipment })
      return {
        order: id,
        packageId: id + '/' + shipment + '/' + index,
        packageUrl: 'https://www.amazon.com/progress-tracker/package?' + params,
      }
    } catch {}
  }
}
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const datePattern =
  /\b(?:arriving|arrives|expected(?: delivery)?|(?:estimated |scheduled )?delivery(?: date)?|coming)(?: on| by|:)?\s+((?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,? 20\d\d)?|today|tomorrow|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)\b(?:\s+((?:by |between )?\d{1,2}(?::\d\d)?\s*[ap]m(?:\s*(?:-|–|and)\s*\d{1,2}(?::\d\d)?\s*[ap]m)?))?/i
export function deliveryEstimate(text, time) {
  const found = text.slice(0, 30000).replace(/\s+/g, ' ').match(datePattern)
  if (!found) return {}
  const [, label, window] = found
  const sent = new Date(Number(time))
  if (!Number.isFinite(sent.getTime())) return { eta: label, window }
  const d = new Date(sent)
  const calendar = label.toLowerCase().match(/([a-z]{3})[a-z]* (\d{1,2})(?:,? (20\d\d))?$/)
  if (calendar) {
    const month = months.indexOf(calendar[1])
    const day = Number(calendar[2])
    const year = Number(calendar[3] || sent.getFullYear() + (month < sent.getMonth() - 6 ? 1 : 0))
    d.setFullYear(year, month, day)
    if (month < 0 || d.getMonth() !== month || d.getDate() !== day) return {}
  } else {
    const day = weekdays.indexOf(label.toLowerCase().slice(0, 3))
    const delta = day >= 0 ? (day - sent.getDay() + 7) % 7 : label.toLowerCase() === 'tomorrow' ? 1 : 0
    d.setDate(sent.getDate() + delta)
  }
  return {
    eta: [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-'),
    window,
  }
}
