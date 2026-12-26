// The index remains the confirmed state. Pending actions are layered on top in
// click order, so removing a failed action never restores an old mailbox snapshot.
const changes = {
  spam: [['SPAM'], ['INBOX']],
  archive: [[], ['INBOX']],
  inbox: [['INBOX'], ['SPAM', 'TRASH']],
  read: [[], ['UNREAD']],
  unread: [['UNREAD'], []],
  star: [['STARRED'], []],
  unstar: [[], ['STARRED']],
}
export function changeMessage(m, action, result) {
  if (Object.hasOwn(changes, action)) {
    if (result?.labels) return { ...m, labels: result.labels }
    const [add, remove] = changes[action]
    return { ...m, labels: [...new Set([...m.labels.filter((l) => !remove.includes(l)), ...add])] }
  }
  if (!result) return { ...m, pendingAction: action }
  if (action === 'unsubscribe') return { ...m, requested: result.requested || Date.now() }
  if (action === 'block') return { ...m, blocked: true }
  if (action === 'blockDomain') return { ...m, blockedDomain: true }
  return m
}
export function project(m, pending) {
  for (const op of pending) {
    if (op.action === 'marketing') {
      if (m.box !== op.box || m[op.scope] !== op.target || m.protectedSender || m.ruleLocked) continue
      const rule = op.rules.includes(m.email) ? 'email' : op.rules.includes(m.domain) ? 'domain' : null
      const before = m.beforeRule || { kind: m.kind, reason: m.reason }
      m = rule
        ? {
            ...m,
            rule,
            beforeRule: before,
            kind: 'Marketing',
            reason: rule === 'email' ? 'Your sender rule' : 'Your domain rule',
          }
        : { ...m, ...before, rule: null, beforeRule: undefined }
    } else if (op.ids.has(m.id)) m = changeMessage(m, op.action)
  }
  return m
}

// Only overlapping writes wait for each other. A slow archive must not
// prevent working through unrelated messages or a second account.
export function writeQueue() {
  const tails = new Map()
  return (ids, task) => {
    const before = new Set(ids.map((id) => tails.get(id)).filter(Boolean))
    const next = Promise.all(before).then(task)
    const done = next.then(clean, clean)
    function clean() {
      for (const id of ids) if (tails.get(id) === done) tails.delete(id)
    }
    for (const id of ids) tails.set(id, done)
    return next
  }
}

// A plan may skip protected senders or combine multiple messages into one
// request. Only reconcile the operations the user actually confirmed.
export function reconcile(ids, results) {
  const byId = new Map(results.map((r) => [r.id, r]))
  const success = new Map(),
    failed = []
  for (const id of ids) {
    const row = byId.get(id)
    if (row?.ok) success.set(id, row)
    else
      failed.push({
        id,
        email: row?.email,
        error: row?.error || row?.skip || 'No confirmation received. Check Gmail.',
      })
  }
  return { success, failed }
}
