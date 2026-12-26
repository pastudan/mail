export const ownerOf = (id) => (id?.includes(':') ? id.split(':')[0] : 'primary')
export const localId = (id) => id?.split(':').at(-1)
export const qualify = (key, id) => (!id || key === 'primary' ? id : key + ':' + id)
function scoped(row, key) {
  return { ...row, box: key, id: qualify(key, row.id), thread: qualify(key, row.thread) }
}
export async function request(route, data = {}, key = 'primary') {
  const response = await fetch('/api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, mailbox: key }),
  })
  const result = await response.json()
  if (result.error) throw Error(result.error)
  return result
}
// Prefix IDs at the browser boundary. Never pass a foreign ID to another mailbox.
export async function api(route, data = {}, key) {
  if (data.ids) {
    const groups = Object.groupBy(data.ids, ownerOf)
    const batches = await Promise.all(
      Object.entries(groups).map(async ([owner, ids]) => {
        const selected =
          data.selected && Object.fromEntries(ids.map((id) => [localId(id), data.selected[id]]))
        try {
          const result = await request(
            route,
            { ...data, bulk: data.ids.length > 1, selected, ids: ids.map(localId) },
            owner,
          )
          return result.map((row) => scoped(row, owner))
        } catch (e) {
          if (route !== 'action') throw e
          // One offline account must not roll back other accounts' successes.
          return ids.map((id) => ({ id, box: owner, error: e.message }))
        }
      }),
    )
    return batches.flat()
  }
  const id = data.id || data.reply
  if (id && key && key !== ownerOf(id)) throw Error('Message belongs to a different account.')
  const owner = key || ownerOf(id)
  const result = await request(
    route,
    { ...data, id: localId(data.id), reply: localId(data.reply) },
    owner,
  )
  if (['messages', 'thread'].includes(route)) return result.map((row) => scoped(row, owner))
  if (['metadata', 'marketing', 'track'].includes(route)) return scoped(result, owner)
  if (route === 'body') result.message = scoped(result.message, owner)
  if (route === 'offline') result.rows = result.rows.map((row) => scoped(row, owner))
  return result
}
export function accountLabels(accounts) {
  const live = accounts.filter((a) => a.connected)
  return Object.fromEntries(
    live.map((a) => {
      const [local, domain] = a.account.split('@')
      const alias = domain === 'gmail.com' ? local : domain.split('.')[0]
      const conflicts = live.filter((b) =>
        b.account.split('@')[1] === 'gmail.com'
          ? b.account.split('@')[0] === alias
          : b.account.split('@')[1].split('.')[0] === alias,
      )
      return [a.key, live.length < 2 ? '' : conflicts.length > 1 ? a.account : alias]
    }),
  )
}
