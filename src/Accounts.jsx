import React, { useState } from 'react'
import { Plus, Settings, Check } from 'lucide-react'
import { api } from './mailboxes.js'
export function Accounts({ accounts, active, hidden, change, settings, close }) {
  const [adding, setAdding] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const shown = accounts.filter((a) => a.connected && !hidden.includes(a.key))
  async function add(e) {
    e.preventDefault()
    const email = new FormData(e.currentTarget).get('email')
    setBusy(true)
    try {
      location.href = (await api('add-account', { email })).url
      setAdding(false)
      close()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="accounts">
      <p>
        Check accounts to combine their inboxes. Pick a default for new messages and offline search.
        Replies use the receiving account.
      </p>
      {accounts.map((a) => (
        <div key={a.key} className="accountRow">
          <input
            type="checkbox"
            aria-label={'Show ' + a.account}
            checked={a.connected && !hidden.includes(a.key)}
            disabled={!a.connected || (shown.length === 1 && shown[0].key === a.key)}
            onChange={(e) => change(a.key, e.target.checked ? 'add' : 'hide')}
          />
          <button
            className="accountName"
            disabled={!a.connected}
            onClick={() => change(a.key, 'default')}
            title="Use as default"
          >
            <span className="truncate">
              {a.account || 'Gmail'}
              <small>
                {!a.connected ? 'Disconnected' : a.key === active ? 'Default account' : 'Make default'}
              </small>
            </span>
            {a.key === active && a.connected && <Check size={16} />}
          </button>
          <button className="icon" title={'Settings for ' + a.account} onClick={() => settings(a.key)}>
            <Settings size={16} />
          </button>
        </div>
      ))}
      {adding ? (
        <form onSubmit={add}>
          <label>
            Google account
            <input name="email" type="email" autoFocus placeholder="you@company.com" required />
          </label>
          <p>
            Opens Google for read-only access. The account may need to be a test user in your Google
            Cloud project or approved by your Workspace administrator. Full offline sync and paid
            tracking start off.
          </p>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            Continue with Google
          </button>
        </form>
      ) : (
        <button className="link" onClick={() => setAdding(true)}>
          <Plus size={16} />
          Add account
        </button>
      )}
    </div>
  )
}
