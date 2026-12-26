import React, { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'

export function useAppearance() {
  const [options, set] = useState(() => ({
    darkMail: localStorage.getItem('mail.darkMail') !== 'false',
    dense: localStorage.getItem('mail.dense') !== 'false',
    text: localStorage.getItem('mail.text') !== 'false',
    labels: localStorage.getItem('mail.labels') !== 'false',
  }))
  function change(name, value) {
    localStorage.setItem('mail.' + name, String(value))
    set((prev) => ({ ...prev, [name]: value }))
  }
  return [options, change]
}

export function Appearance({ options, change }) {
  return (
    <fieldset className="appearance">
      <legend>Appearance</legend>
      <label>
        Density
        <select
          value={options.dense ? 'compact' : 'standard'}
          onChange={(e) => change('dense', e.target.value === 'compact')}
        >
          <option value="compact">Gmail compact</option>
          <option value="standard">Standard</option>
        </select>
      </label>
      <label>
        Button labels
        <select
          value={options.text ? 'text' : 'icons'}
          onChange={(e) => change('text', e.target.value === 'text')}
        >
          <option value="text">Text</option>
          <option value="icons">Icons</option>
        </select>
      </label>
      <label>
        HTML email
        <select
          value={options.darkMail ? 'dark' : 'original'}
          onChange={(e) => change('darkMail', e.target.value === 'dark')}
        >
          <option value="dark">Dark</option>
          <option value="original">Original colors</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={options.labels}
          onChange={(e) => change('labels', e.target.checked)}
        />
        Show Gmail labels in the sidebar
      </label>
    </fieldset>
  )
}

export function GmailLabels({ accounts, labels, view, go }) {
  const [closed, collapse] = useState(new Set())
  const [more, expand] = useState(false)
  if (!labels.length) return null
  const visible = (l) =>
    l.labelListVisibility !== 'labelHide' &&
    (l.labelListVisibility !== 'labelShowIfUnread' || l.unread > 0)
  return (
    <>
      <h4 className="labelHead">Labels</h4>
      {accounts.map((account) => {
        const rows = labels.filter(
          (l) => l.box === account.key && (more || visible(l) || l.key === view),
        )
        if (!rows.length) return null
        const parents = new Map(rows.map((l) => [l.name, l.key]))
        return (
          <React.Fragment key={account.key}>
            {accounts.length > 1 && (
              <div className="labelAccount truncate" title={account.account}>
                {account.account}
              </div>
            )}
            {rows.map((l) => {
              const parts = l.name.split('/')
              const parentKeys = parts
                .slice(1)
                .map((_, i) => parents.get(parts.slice(0, i + 1).join('/')))
                .filter(Boolean)
              if (parentKeys.some((p) => closed.has(p))) return null
              const children = rows.some((r) => r.name.startsWith(l.name + '/'))
              const Twist = closed.has(l.key) ? ChevronRight : ChevronDown
              return (
                <div
                  className="labelLine"
                  key={l.key}
                  style={{ paddingLeft: Math.min(4, parentKeys.length) * 10 }}
                >
                  {children && (
                    <button
                      className="twist"
                      aria-label={'Toggle ' + l.name}
                      aria-expanded={!closed.has(l.key)}
                      onClick={() => {
                        const next = new Set(closed)
                        if (next.has(l.key)) next.delete(l.key)
                        else next.add(l.key)
                        collapse(next)
                      }}
                    >
                      <Twist size={13} />
                    </button>
                  )}
                  <button
                    className={
                      'nav gmailLabel' + (l.key === view ? ' on' : '') + (l.unread ? ' hasUnread' : '')
                    }
                    onClick={() => go(l.key)}
                    title={l.name + ' · ' + l.unread + ' unread conversations in the local index'}
                  >
                    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                      <path
                        fill={l.color?.backgroundColor || '#b5b5b5'}
                        d="M2 3h10l5 6-5 6H2a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1"
                      />
                    </svg>
                    <b className="truncate">{parentKeys.length ? parts.at(-1) : l.name}</b>
                    <span>{l.unread ? l.unread.toLocaleString() : ''}</span>
                  </button>
                </div>
              )
            })}
          </React.Fragment>
        )
      })}
      {labels.some((l) => !visible(l)) && (
        <button className="nav" onClick={() => expand(!more)}>
          {more ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          {more ? 'Fewer labels' : 'More labels'}
        </button>
      )}
    </>
  )
}
