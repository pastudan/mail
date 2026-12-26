// A Gmail label ID is only unique within its mailbox. Count unread conversations
// in the same local index that opens when the user selects a label.
export function labelRows(accounts, items) {
  const byId = new Map()
  for (const account of accounts) {
    for (const label of account.gmailLabels || []) {
      const key = 'label/' + account.key + '/' + label.id
      byId.set(key, {
        ...label,
        key,
        account: account.account,
        box: account.key,
        rows: [],
        unread: new Set(),
      })
    }
  }
  if (!byId.size) return []
  for (const row of items) {
    for (const id of row.labels) {
      const label = byId.get('label/' + row.box + '/' + id)
      if (!label) continue
      label.rows.push(row)
      if (row.labels.includes('UNREAD')) label.unread.add(row.thread || row.id)
    }
  }
  return [...byId.values()].map((label) => ({ ...label, unread: label.unread.size }))
}
