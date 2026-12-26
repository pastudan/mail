import React, { useState, useEffect } from 'react'
import { HardDrive, ChevronLeft, ChevronRight, Paperclip, Pause, Play, Download } from 'lucide-react'

const bytes = (n) =>
  n < 1024 * 1024
    ? (n / 1024).toFixed(1) + ' KB'
    : n < 1024 ** 3
      ? (n / 1024 ** 2).toFixed(1) + ' MB'
      : (n / 1024 ** 3).toFixed(2) + ' GB'
export function Cache({ cache, api, refresh }) {
  const [error, set] = useState('')
  const [pending, change] = useState(null)
  if (!cache) return null
  const mode = pending || cache.mode
  async function toggle() {
    try {
      set('')
      const next = mode === 'full' ? 'paused' : 'full'
      change(next)
      await api('cache', { mode: next })
      await refresh()
    } catch (e) {
      set(e.message)
    } finally {
      change(null)
    }
  }
  return (
    <div className="cache">
      <div className="flex">
        <HardDrive size={17} />
        <strong>Offline mail</strong>
        <div className="spacer" />
        <button className="pill" onClick={toggle} disabled={!!pending}>
          {mode === 'full' ? (
            <>
              <Pause size={13} />
              Pause
            </>
          ) : (
            <>
              <Play size={13} />
              {mode === 'paused' ? 'Resume' : 'Download all'}
            </>
          )}
        </button>
      </div>
      <p>
        {cache.cached.toLocaleString()}
        {cache.total ? ' of ' + cache.total.toLocaleString() : ''} messages · {bytes(cache.bytes)} ·{' '}
        {bytes(cache.free)} free
      </p>
      {cache.total > 0 && <progress max={cache.total} value={cache.cached} />}
      <p className="muted">
        {pending
          ? pending === 'paused'
            ? 'Pausing…'
            : 'Starting…'
          : mode === 'paused'
            ? 'Paused'
            : cache.complete
              ? 'Up to date'
              : cache.running
                ? 'Downloading messages and attachments'
                : 'Full mailbox including attachments'}{' '}
        · All folders, including Spam and Trash
      </p>
      {(error || cache.error) && <p className="warn">{error || cache.error}</p>}
    </div>
  )
}
export function Offline({ api, cache, open, query, page, setPage, settings }) {
  const [data, set] = useState({ rows: [], count: 0 })
  useEffect(() => {
    let active = true
    const timer = setTimeout(
      () =>
        api('offline', { query, page })
          .then((r) => {
            if (active) set(r)
          })
          .catch((e) => set({ rows: [], count: 0, error: e.message })),
      140,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, page, cache?.cached])
  return (
    <section className="panel scroll">
      <div className="sectionTitle">
        <HardDrive size={18} />
        Offline <small>{data.count.toLocaleString()}</small>
        <div className="spacer" />
        <button className="pill" onClick={settings}>
          {cache?.mode === 'full' ? 'Download status' : 'Offline settings'}
        </button>
        <button
          className="icon"
          disabled={!page}
          aria-label="Previous page"
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          className="icon"
          disabled={100 * (page + 1) >= data.count}
          aria-label="Next page"
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <p className="hint">
        {data.error || 'Search downloaded mail, including bodies and filenames, across all folders.'}
      </p>
      {data.rows.map((m) => (
        <button
          key={m.id}
          className={'row offlineRow ' + (m.labels.includes('UNREAD') ? 'unread' : '')}
          onClick={() => open(m)}
        >
          <span className="sender">{m.name}</span>
          {['DRAFT', 'SENT', 'SPAM', 'TRASH']
            .filter((l) => m.labels.includes(l))
            .map((l) => (
              <small key={l}>{l}</small>
            ))}
          <span className="subject">
            {m.subject}
            <span className="snippet"> – {m.snippet}</span>
          </span>
          {m.attachment && <Paperclip size={14} />}
          <time>{new Date(m.time).toLocaleDateString()}</time>
        </button>
      ))}
    </section>
  )
}
export function Attachments({ api, body, id }) {
  const [note, set] = useState('')
  const [saving, start] = useState(false)
  if (!body?.attachments?.length) return null
  async function save(index) {
    try {
      start(true)
      set('Saving to Downloads…')
      const r = await api('attachment', { id, index })
      set('Saved ' + r.name + ' in Downloads')
    } catch (e) {
      set(e.message)
    } finally {
      start(false)
    }
  }
  return (
    <div className="files">
      {body.attachments.map((f, i) => (
        <button
          className="pill"
          key={i}
          onClick={() => save(i)}
          disabled={saving || !f.available}
          title="Save to Downloads"
        >
          <Download size={14} />
          {f.name} · {bytes(f.size)}
        </button>
      ))}
      <p>{note}</p>
    </div>
  )
}
