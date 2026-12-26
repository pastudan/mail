import React, { useState } from 'react'

export function Integrations({ api, options, refresh, items }) {
  const { ai, providers, autoTracking } = options
  const [service, choose] = useState(providers.includes('EasyPost') ? 'EasyPost' : 'UPS')
  const [feedback, note] = useState({})
  const [saving, setSaving] = useState(false)
  async function save(e, name) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    note({ [name]: 'Saving…' })
    const form = e.currentTarget,
      values = Object.fromEntries(new FormData(form))
    const remove = e.nativeEvent.submitter?.value === 'remove'
    try {
      await api('configure', {
        service: name,
        ...values,
        limit: Number(values.limit),
        mode: remove ? 'off' : values.mode,
        remove,
      })
      if (form.elements.key) form.elements.key.value = ''
      await refresh()
      note({ [name]: remove ? 'Credentials removed' : 'Saved on this Mac' })
    } catch (err) {
      note({ [name]: err.message })
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      <details className="integration">
        <summary>
          Bridge classification{' '}
          <span>
            {ai.mode === 'off' ? 'Off' : ai.mode === 'unsure' ? 'Unsure only' : 'All eligible'} ·{' '}
            {ai.hasKey ? 'Key saved' : 'No key'}
          </span>
        </summary>
        <form key={ai.mode} onSubmit={(e) => save(e, 'Bridge')}>
          <p>
            Of {items.length.toLocaleString()} indexed messages,{' '}
            {items.filter((m) => m.uncertain).length.toLocaleString()} would qualify as unsure and{' '}
            {items.filter((m) => m.eligible).length.toLocaleString()} as eligible. No historical messages
            are sent.
          </p>
          <p>
            For new mail only. Shares sender domain, subject, up to 280 preview characters and two header
            flags with Bridge and the model provider. Redaction is partial. Sensitive data can still
            appear. API usage may cost money.
          </p>
          <label>
            Classify
            <select name="mode" defaultValue={ai.mode}>
              <option value="off">Off</option>
              <option value="unsure">Unsure only</option>
              <option value="all">All eligible incoming mail</option>
            </select>
          </label>
          <label>
            Model
            <input list="models" name="model" defaultValue={ai.model} required />
          </label>
          <datalist id="models">
            <option value="anthropic/claude-opus-5.6" />
            <option value="openai/gpt-6.3-astra" />
          </datalist>
          <label>
            Daily limit
            <input name="limit" type="number" min="1" max="5000" defaultValue={ai.limit} required />
          </label>
          <label>
            API key
            <input
              name="key"
              type="password"
              autoComplete="new-password"
              placeholder={ai.hasKey ? 'Leave blank to keep existing key' : 'Bridge key'}
            />
          </label>
          <p>
            Manual rules and recognized sensitive, transactional and policy notices stay local.
            Suggestions only affect categories in Mail.{' '}
            {ai.day === new Date().toISOString().slice(0, 10) ? ai.used : 0} calls today (UTC).
          </p>
          {ai.error && <p className="warn">{ai.error}</p>}
          <div className="flex">
            <button disabled={saving} className="primary">
              Save
            </button>
            {ai.hasKey && (
              <button disabled={saving} value="remove">
                Remove key
              </button>
            )}
            <small role="status">{feedback.Bridge}</small>
          </div>
        </form>
      </details>
      <details className="integration">
        <summary>
          Package tracking{' '}
          <span>
            {autoTracking?.enabledAt ? 'EasyPost · Automatic' : providers.join(', ') || 'Email only'}
          </span>
        </summary>
        {providers.includes('EasyPost') && autoTracking && (
          <form
            className="autoTracking"
            key={autoTracking.enabledAt + '-' + autoTracking.limit}
            onSubmit={(e) => save(e, 'autoTracking')}
          >
            <label>
              Automatic tracking
              <select name="mode" defaultValue={autoTracking.enabledAt ? 'on' : 'off'}>
                <option value="off">Off</option>
                <option value="on">New shipments only</option>
              </select>
            </label>
            <p>
              Mail sends EasyPost the carrier and tracking number from new authenticated shipment emails.
              Standard rates are 2¢ for UPS or FedEx and 3¢ for USPS per new tracker. Hourly updates are
              included.
            </p>
            <label>
              Monthly limit
              <input
                type="number"
                name="limit"
                required
                min="1"
                max="500"
                defaultValue={autoTracking.limit}
              />
            </label>
            <p>
              {autoTracking.used} of {autoTracking.limit} automatic attempts this month (UTC). Up to $
              {(autoTracking.limit * 0.03).toFixed(2)} at standard rates.
              {autoTracking.used >= autoTracking.limit && ' Limit reached.'} Turning this off stops new
              enrollments. Manage existing trackers in each message.
            </p>
            {autoTracking.error && <p className="warn">{autoTracking.error}</p>}
            <div className="flex">
              <button disabled={saving} className="primary">
                Save tracking settings
              </button>
              <small role="status">{feedback.autoTracking}</small>
            </div>
          </form>
        )}
        <p>
          Saving a key alone starts no trackers. You can also start tracking manually in a message.
          Manual requests are outside the automatic limit.
        </p>
        <form key={service} onSubmit={(e) => save(e, service)}>
          <label>
            Provider
            <select value={service} onChange={(e) => choose(e.target.value)}>
              {['UPS', 'FedEx', 'USPS', 'EasyPost'].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          {service !== 'EasyPost' && (
            <label>
              Client ID
              <input name="client" autoComplete="off" />
            </label>
          )}
          <label>
            {service === 'EasyPost' ? 'API key' : 'Client secret'}
            <input
              type="password"
              name="key"
              autoComplete="new-password"
              placeholder={providers.includes(service) ? 'Key saved · Enter a replacement' : ''}
            />
          </label>
          <div className="flex">
            <button disabled={saving} className="primary">
              Save {service}
            </button>
            {providers.includes(service) && (
              <button disabled={saving} value="remove">
                Remove credentials
              </button>
            )}
            <small role="status">{feedback[service]}</small>
          </div>
        </form>
      </details>
    </>
  )
}
export function Tracker({ card, api, id, options, update, settings }) {
  const [busy, wait] = useState(false),
    [error, note] = useState('')
  if (!card.carrier || !card.ref || !options) return null
  const { tracked, carrier, ref } = card
  async function run(service) {
    wait(true)
    note('')
    try {
      await update(await api('track', { id, service, ref }))
    } catch (e) {
      note(e.message)
    } finally {
      wait(false)
    }
  }
  const direct = options.providers.includes(carrier),
    easy = options.providers.includes('EasyPost')
  return (
    <div className="tracker">
      <small>
        {tracked
          ? (tracked.automatic ? 'Automatic · ' : '') +
            tracked.service +
            ' · Checked ' +
            new Date(tracked.checked).toLocaleString() +
            ' · Email reported ' +
            tracked.emailStatus +
            (tracked.error ? ' · ' + tracked.error : '')
          : 'Status from email · ' + ref}
      </small>
      {card.autoNotice && <small className="warn">{card.autoNotice}</small>}
      <div className="flex wrap">
        {tracked && (
          <button className="link" disabled={busy} onClick={() => run('stop')}>
            {tracked.snapshot ? 'Clear saved status' : 'Stop local tracking'}
          </button>
        )}
        {(!tracked || tracked.snapshot) && !direct && !easy && (
          <button className="link" onClick={settings}>
            Set up live tracking
          </button>
        )}
        {(direct || easy) && (
          <details>
            <summary>{busy ? 'Checking…' : tracked ? 'Refresh status' : 'Track package'}</summary>
            <p>
              Share {ref} for hourly checks while Mail runs, until delivery or 45 days after the email.
            </p>
            {direct && (
              <button className="link" disabled={busy} onClick={() => run(carrier)}>
                Check with {carrier}
              </button>
            )}
            {easy && (
              <button className="link" disabled={busy} onClick={() => run('EasyPost')}>
                {tracked?.service === 'EasyPost'
                  ? 'Refresh with EasyPost'
                  : 'Use EasyPost · ' + (carrier === 'USPS' ? '3¢' : '2¢') + ' per new tracker'}
              </button>
            )}
          </details>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
