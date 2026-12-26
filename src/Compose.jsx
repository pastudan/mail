import React, { useState, useRef, useEffect } from 'react'
import { Minus, Maximize2, Minimize2, X, Paperclip, Trash2, Link, Smile } from 'lucide-react'

const clean = (d) => ({
  to: d.to || '',
  cc: d.cc || '',
  bcc: d.bcc || '',
  subject: d.subject || '',
  body: d.body || '',
  reply: d.reply,
})
function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: file.name, data: reader.result.split(',')[1] })
    reader.onerror = () => reject(Error('Could not read attachment.'))
    reader.readAsDataURL(file)
  })
}
export function Compose({ draft, account, live, locked, api, settings, done }) {
  const [mode, setMode] = useState('normal'),
    [fields, set] = useState(() => clean(draft))
  const [cc, showCc] = useState(!!draft.cc),
    [bcc, showBcc] = useState(!!draft.bcc)
  const [busy, working] = useState(false),
    [error, fail] = useState(''),
    [files, attach] = useState([])
  const picker = useRef(),
    body = useRef()
  const key = 'mail-draft-' + (live ? account : 'sample')
  const dirty = fields.body || fields.subject || fields.to || fields.cc || fields.bcc
  useEffect(() => {
    if (dirty) sessionStorage.setItem(key, JSON.stringify(fields))
    else sessionStorage.removeItem(key)
  }, [fields])
  const update = (k) => (e) => set({ ...fields, [k]: e.target.value })
  const mini = mode === 'mini'
  function close(discard = false) {
    if (busy) return
    if (!discard && files.length) {
      setMode('mini')
      return
    }
    if (discard) sessionStorage.removeItem(key)
    done(!discard && dirty ? 'Draft saved in this tab' : '')
  }
  async function submit(e) {
    e.preventDefault()
    if (locked) return settings()
    if (busy) return
    working(true)
    fail('')
    try {
      if (live) await api('send', { ...fields, attachments: await Promise.all(files.map(fileData)) })
      sessionStorage.removeItem(key)
      done(live ? 'Message sent' : 'Demo · Message was not sent')
    } catch (e) {
      fail(e.message)
    } finally {
      working(false)
    }
  }
  if (busy)
    return (
      <div className="composer mini" role="status">
        <div className="composeTitle">Sending…</div>
      </div>
    )
  const address = (name, title) => (
    <label className="address">
      {title}
      <input
        type="email"
        multiple
        autoFocus={name === 'to' && !draft.reply}
        required={name === 'to'}
        value={fields[name]}
        onChange={update(name)}
        aria-label={title}
      />
    </label>
  )
  function insert(text) {
    const el = body.current
    const start = el.selectionStart,
      end = el.selectionEnd
    set({ ...fields, body: fields.body.slice(0, start) + text + fields.body.slice(end) })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + text.length, start + text.length)
    })
  }
  return (
    <form className={'composer ' + mode} aria-label="Compose message" onSubmit={submit}>
      <div className="composeTitle">
        <button type="button" className="titleText" onClick={() => setMode(mini ? 'normal' : 'mini')}>
          {fields.subject || (draft.reply ? 'Reply' : 'New Message')}
        </button>
        <button
          type="button"
          title={mini ? 'Restore' : 'Minimize'}
          onClick={() => setMode(mini ? 'normal' : 'mini')}
        >
          <Minus size={17} />
        </button>
        <button
          type="button"
          title={mode === 'large' ? 'Restore size' : 'Expand'}
          onClick={() => setMode(mode === 'large' ? 'normal' : 'large')}
        >
          {mode === 'large' ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button type="button" title="Save draft and close" onClick={() => close()}>
          <X size={16} />
        </button>
      </div>
      <div className="composeContent" hidden={mini}>
        <div className="from">
          From <span>{live ? account : 'demo@example.org'}</span>
        </div>
        <div className="toLine">
          {address('to', 'To')}
          {!cc && (
            <button type="button" onClick={() => showCc(true)}>
              Cc
            </button>
          )}
          {!bcc && (
            <button type="button" onClick={() => showBcc(true)}>
              Bcc
            </button>
          )}
        </div>
        {cc && address('cc', 'Cc')}
        {bcc && address('bcc', 'Bcc')}
        <input
          className="subjectLine"
          placeholder="Subject"
          aria-label="Subject"
          value={fields.subject}
          onChange={update('subject')}
        />
        <textarea
          ref={body}
          aria-label="Message body"
          autoFocus={!!draft.reply}
          value={fields.body}
          onChange={update('body')}
          required
        />
        <div className="outgoing">
          {files.map((f, i) => (
            <button type="button" key={i} onClick={() => attach(files.filter((_, j) => i !== j))}>
              {f.name}
              <X size={12} />
            </button>
          ))}
        </div>
        {error && <div className="composeError">{error}</div>}
        <div className="composeFoot">
          <button
            className="send"
            type={locked ? 'button' : 'submit'}
            onClick={locked ? settings : undefined}
            title={locked ? 'Enable Gmail sending in settings' : 'Send message'}
          >
            {live ? 'Send' : 'Simulate send'}
          </button>
          <input
            type="file"
            hidden
            multiple
            ref={picker}
            onChange={(e) => {
              const next = [...files, ...e.target.files]
              if (next.reduce((n, f) => n + f.size, 0) > 15 * 1024 ** 2)
                fail('Choose attachments totaling 15 MB or less.')
              else {
                attach(next)
                fail('')
              }
              e.target.value = ''
            }}
          />
          <button type="button" title="Attach files" onClick={() => picker.current.click()}>
            <Paperclip size={18} />
          </button>
          <button type="button" title="Insert link" onClick={() => insert('https://')}>
            <Link size={18} />
          </button>
          <button type="button" title="Insert smile" onClick={() => insert('🙂')}>
            <Smile size={18} />
          </button>
          <div className="spacer" />
          {locked && <small>Read only</small>}
          <button type="button" title="Discard draft" onClick={() => close(true)}>
            <Trash2 size={17} />
          </button>
        </div>
      </div>
    </form>
  )
}
