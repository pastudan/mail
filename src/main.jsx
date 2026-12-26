import { changeMessage, project, reconcile, writeQueue } from './mutations.js'
import { useAppearance, Appearance, GmailLabels } from './Appearance.jsx'
import { labelRows } from './labels.js'
import { api, ownerOf, localId, accountLabels } from './mailboxes.js'
import { Accounts } from './Accounts.jsx'
import { MessageBody } from './MessageBody.jsx'
import { conversations, actionIds } from './organize.js'
import { Dashboard, GroupActions, LayoutOptions, usePanelLayout } from './Dashboard.jsx'
import { Integrations, Tracker } from './Integrations.jsx'
import { Cache, Offline, Attachments } from './Offline.jsx'
import { Compose } from './Compose.jsx'
import { useNavigation } from './navigation.js'
import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Menu,
  PanelsTopLeft,
  HardDrive,
  Mail,
  MailOpen,
  MailMinus,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePen,
  Inbox,
  Star,
  Archive,
  OctagonAlert,
  ShieldBan,
  ShieldCheck,
  FileText,
  RefreshCw,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Users,
  Tag,
  Package,
  ArrowLeft,
  X,
  Ellipsis,
  Paperclip,
  ExternalLink,
  CalendarDays,
  ReceiptText,
  KeyRound,
  MessageSquare,
  ChartNoAxesColumn,
  Maximize2,
  CheckCircle2,
  Plus,
  AtSign,
  Globe,
} from 'lucide-react'
import { demo } from './demo.js'
import './style.css'
import { recentCards, senderRows, deliveryLabel } from './organize.js'

const read = (m) => !m.threadUnread && !m.labels.includes('UNREAD')
const star = (m) => m.labels.includes('STARRED')
const stamp = (time) =>
  new Date(time).toDateString() === new Date().toDateString()
    ? new Date(time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const count = (n) => n.toLocaleString('en-US')
const labels = {
  unsubscribe: 'Unsubscribe',
  block: 'Block sender',
  blockDomain: 'Block domain',
  spam: 'Mark as spam',
  archive: 'Archive',
  inbox: 'Move to inbox',
  read: 'Mark as read',
  unread: 'Mark as unread',
  star: 'Star',
  unstar: 'Unstar',
}
const icons = {
  Offline: HardDrive,
  Humans: Users,
  Marketing: Tag,
  Updates: Package,
  Terms: FileText,
  Inbox,
  Starred: Star,
  'All mail': Mail,
  Spam: OctagonAlert,
  Archive,
  Subscriptions: MailMinus,
  'Header review': ShieldCheck,
  'Sender report': ChartNoAxesColumn,
}
function Icon({ icon: I, label, caption, className = '', onClick, active, children, ...props }) {
  return (
    <button
      title={label}
      aria-label={label}
      className={'icon ' + className + (caption ? ' captioned' : '') + (active ? ' active' : '')}
      onClick={onClick}
      {...props}
    >
      <I size={18} />
      {caption && <span>{caption === true ? label : caption}</span>}
      {children}
    </button>
  )
}
function CheckBox({ value, onChange, label, partial = false, disabled = false }) {
  return (
    <input
      type="checkbox"
      ref={(node) => {
        if (node) node.indeterminate = partial
      }}
      disabled={disabled}
      title={label}
      checked={!!value}
      onChange={onChange}
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
    />
  )
}
function Mark({ card: c }) {
  const logo =
    c.type === 'flight'
      ? 'united.jpg'
      : c.type === 'amazon'
        ? 'amazon.svg'
        : { UPS: 'ups.svg', USPS: 'usps.svg', FedEx: 'fedex.svg' }[c.title]
  if (logo)
    return (
      <span className={'mark realMark ' + logo.split('.')[0]}>
        <img src={'/marks/' + logo} alt="" />
      </span>
    )
  return (
    <span className="mark">
      <Package size={20} />
    </span>
  )
}
function Update({ m, open }) {
  const c = m.card
  const delivery = deliveryLabel(c)
  return (
    <button className={'update ' + (read(m) ? '' : 'unread')} onClick={() => open(m)}>
      <Mark card={c} />
      <span className="info">
        <span className="cap">
          {c.title || m.name}
          {m.memberIds?.length > 1 && <b className="threadCount"> {m.memberIds.length}</b>}
          {m.boxLabel && <span className="boxLabel">{m.boxLabel}</span>}
          {c.type === 'flight' && <small>United Airlines</small>}
          {c.title && c.title !== m.name && c.type === 'package' && <small>{m.name}</small>}
        </span>
        <span className="sub" title={c.detail}>
          {c.detail}
        </span>
        {delivery && <span className={'delivery' + (c.eta ? ' dated' : '')}>{delivery}</span>}
      </span>
      <span className="statusCol">
        <time>
          {c.tracked?.checked >= m.time
            ? c.tracked.service + ' · ' + stamp(c.tracked.checked)
            : stamp(m.time)}
        </time>
        <span
          className={
            'badge ' +
            (c.status === 'Delivered'
              ? 'green'
              : /Delayed|Canceled|Exception/.test(c.status)
                ? 'red'
                : '')
          }
        >
          {c.status}
        </span>
      </span>
    </button>
  )
}
const summaryIcons = {
  security: OctagonAlert,
  access: KeyRound,
  document: FileText,
  schedule: CalendarDays,
  receipt: ReceiptText,
  finance: ShieldCheck,
  discussion: MessageSquare,
}
function Row({ m, open, toggle, chosen, act, compact = false }) {
  const summary = compact && m.summary
  return (
    <div
      className={
        'row ' + (read(m) ? '' : 'unread ') + (chosen ? 'chosen ' : '') + (compact ? 'compact' : '')
      }
      onClick={() => open(m)}
    >
      <CheckBox value={chosen} onChange={() => toggle(m.id)} label={'Select ' + m.name} />
      {summary ? (
        <span className={'symbol ' + summary.type} title={summary.title}>
          {React.createElement(summaryIcons[summary.type], { size: 15 })}
        </span>
      ) : (
        <button
          className={'star ' + (star(m) ? 'gold' : '')}
          title={star(m) ? 'Unstar' : 'Star'}
          onClick={(e) => {
            e.stopPropagation()
            act(star(m) ? 'unstar' : 'star', [m])
          }}
        >
          <Star size={16} fill={star(m) ? 'currentColor' : 'none'} />
        </button>
      )}
      <span
        className="priorityMark"
        title={m.labels.includes('IMPORTANT') ? 'Important in Gmail' : undefined}
      >
        {m.labels.includes('IMPORTANT') ? '»' : ''}
      </span>
      <span className="sender" title={m.email}>
        <span className="truncate">{m.participants || m.name}</span>
        {m.memberIds?.length > 1 && (
          <b className="threadCount" title={m.memberIds.length + ' messages'}>
            {m.memberIds.length}
          </b>
        )}
        {m.total && <b className="total">{count(m.total)}</b>}
      </span>
      {m.boxLabel && (
        <span className="boxLabel" title={m.ownerEmail}>
          {m.boxLabel}
        </span>
      )}
      <button className="subject" title={m.subject}>
        {m.subject}
        {m.snippet && <span className="snippet"> – {m.snippet}</span>}
      </button>
      {m.attachment && <Paperclip size={15} className="clip" />}
      {m.protectedSender && <ShieldCheck size={15} className="safe" />}
      {m.pendingAction && <small>Pending…</small>}
      {m.requested && <CheckCircle2 className="safe" size={15} aria-label="Unsubscribe requested" />}
      {m.blocked && <ShieldBan size={15} aria-label="Blocked" />}
      <time>{stamp(m.time)}</time>
      <div className="quick" onClick={(e) => e.stopPropagation()}>
        {m.list && !m.protectedSender && (
          <Icon icon={MailMinus} label="Unsubscribe" onClick={() => act('unsubscribe', [m])} />
        )}
        {m.kind === 'Marketing' ? (
          <>
            <Icon icon={OctagonAlert} label="Mark as spam" onClick={() => act('spam', [m])} />
            <Icon icon={ShieldBan} label="Block sender" onClick={() => act('block', [m])} />
          </>
        ) : (
          <>
            {m.labels.includes('INBOX') ? (
              <Icon icon={Archive} label="Archive" onClick={() => act('archive', [m])} />
            ) : (
              <Icon icon={Inbox} label="Move to inbox" onClick={() => act('inbox', [m])} />
            )}
            <Icon
              icon={read(m) ? Mail : MailOpen}
              label={read(m) ? 'Mark as unread' : 'Mark as read'}
              onClick={() => act(read(m) ? 'unread' : 'read', [m])}
            />
          </>
        )}
      </div>
    </div>
  )
}
function SelectionActions({ rows, act, clear }) {
  return (
    <>
      <small>{rows.length} selected</small>
      <div className="spacer" />
      {Object.entries({
        unsubscribe: MailMinus,
        spam: OctagonAlert,
        block: ShieldBan,
        archive: Archive,
        read: MailOpen,
      }).map(([key, I]) => (
        <button
          key={key}
          className="action"
          title={labels[key]}
          aria-label={labels[key]}
          onClick={() => act(key, rows)}
        >
          <I size={16} />
          <span>{labels[key]}</span>
        </button>
      ))}
      <Icon icon={X} label="Clear selection" onClick={clear} />
    </>
  )
}
function Section({
  name,
  rows,
  go,
  common,
  children,
  fold,
  setFold,
  grip,
  after,
  nested = false,
  tools,
}) {
  const I = icons[name]
  const scroller = useRef(null)
  const [position, setPosition] = useState(null)
  function offset(section) {
    const box = scroller.current
    const target = box.querySelector('[data-section="' + section + '"]')
    return target.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
  }
  function checkPosition() {
    if (!after) return
    const box = scroller.current
    const current =
      box.scrollTop + box.clientHeight >= box.scrollHeight - 1
        ? after.at(-1)
        : after.findLast((item) => box.scrollTop >= offset(item.props.name) - 1)
    setPosition(box.scrollTop > 0 ? current?.props.name || null : null)
  }
  const shown = rows.slice(0, 100)
  const marked = shown.filter((m) => common.selected.has(m.id))
  const all = shown.length > 0 && marked.length === shown.length
  function toggleFold() {
    if (marked.length) common.select(new Set())
    setFold(!fold)
  }
  return (
    <section
      data-section={name}
      className={'panel ' + name + (after ? ' shared' : '') + (nested ? ' nestedPanel' : '')}
    >
      <div className={'sectionTitle' + (marked.length ? ' selecting' : '')}>
        <CheckBox
          label={'Select visible ' + name + ' messages'}
          disabled={fold || !shown.length}
          value={all}
          partial={marked.length > 0 && !all}
          onChange={() => common.select(new Set(all ? [] : shown.map((m) => m.id)))}
        />
        <button className="categoryName" onClick={toggleFold} aria-expanded={!fold}>
          <I size={18} />
          {name}
          {!marked.length && <small>{count(rows.length)}</small>}
        </button>
        {marked.length ? (
          <SelectionActions rows={marked} act={common.act} clear={() => common.select(new Set())} />
        ) : (
          <>
            <div
              className="spacer dragArea"
              title="Drag onto another header to group, to an edge to snap, or hold Shift to float"
            >
              {grip}
            </div>
            {after?.map((item) => {
              const target = item.props.name
              const top = position === target
              return (
                <button
                  key={target}
                  className="sectionAction jumpSection"
                  onClick={() => {
                    scroller.current.scrollTop = top ? 0 : offset(target)
                  }}
                  title={top ? 'Back to ' + name : 'Jump to ' + target}
                >
                  {top ? '↑ Top' : '↓ ' + target}
                </button>
              )
            })}
            {children}
            <Icon
              icon={Mail}
              caption="Unread"
              label={'Unread only in ' + name}
              aria-pressed={!!tools.unread}
              active={tools.unread}
              onClick={tools.filter}
            />
            <Icon
              icon={RefreshCw}
              className="icon sectionRefresh"
              caption="Refresh"
              label={'Refresh ' + name}
              onClick={tools.refresh}
            />
            {name === 'Humans' && (
              <Icon icon={PanelsTopLeft} label="Arrange panels" onClick={tools.arrange} />
            )}
            <Icon icon={Ellipsis} caption="More" label={name + ' actions'} onClick={tools.more} />
            <Icon
              icon={fold ? ChevronRight : ChevronDown}
              label={(fold ? 'Expand ' : 'Collapse ') + name}
              onClick={toggleFold}
            />
            <Icon
              icon={Maximize2}
              className="icon sectionExpand"
              label={'Show all ' + name}
              onClick={() => go(name)}
            />
          </>
        )}
      </div>
      {(!fold || after) && (
        <div
          className={nested ? 'nestedRows' : 'scroller'}
          ref={scroller}
          onScroll={after ? checkPosition : undefined}
        >
          {!fold && (
            <>
              {shown.map((m) =>
                name === 'Updates' && m.card ? (
                  <div
                    key={m.id}
                    className={'shipmentRow' + (common.selected.has(m.id) ? ' chosen' : '')}
                  >
                    <CheckBox
                      label={'Select ' + m.name}
                      value={common.selected.has(m.id)}
                      onChange={() => common.toggle(m.id)}
                    />
                    <Update m={m} open={common.open} />
                  </div>
                ) : (
                  <Row
                    key={m.id}
                    m={m}
                    {...common}
                    chosen={common.selected.has(m.id)}
                    compact={name !== 'Humans'}
                  />
                ),
              )}
              {!after && rows.length === 0 && <p className="empty">No messages here</p>}
              {rows.length > 100 && (
                <button className="more" onClick={() => go(name)}>
                  Show all {count(rows.length)}
                </button>
              )}
            </>
          )}
          {after}
        </div>
      )}
    </section>
  )
}
function Modal({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="inside">
        <div className="dialogTitle">
          {title}
          <Icon icon={X} label="Close" onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  )
}
const explanations = {
  blockDomain:
    'Create a Gmail filter moving future messages from the listed domain and known subdomains to Trash, including receipts and alerts. New subdomains may not match. Existing mail stays in place.',
  unsubscribe:
    'One request per sender and list. One-click sends a direct POST. Email sends the displayed message from your Gmail account. Open ordinary links individually to finish.',
  block:
    'Create Gmail filters that move future messages from these addresses to Trash, including receipts and alerts. Existing mail stays in place.',
  spam: 'Move the selected messages to Gmail Spam and remove them from the inbox.',
}
function Review({ review, close, execute, mail, live, locked, settings }) {
  const { action, rows } = review
  const [choices, set] = useState({})
  const mixed = new Set(mail.filter((m) => m.kind !== 'Marketing').map((m) => m.email))
  const method = (r) => choices[r.id] || r.method || 'apply'
  const enabled = rows.filter((r) => !r.skip && !['skip', 'web'].includes(method(r)))
  return (
    <Modal title={labels[action]} close={close}>
      <p>{explanations[action]}</p>
      {!live && <p className="notice">Sample mail · No requests will be sent.</p>}
      <div className="review">
        {rows.map((r) => (
          <div key={r.id}>
            <div className="flex">
              <div className="truncate">
                <strong>{r.email}</strong>
                <small>{r.subject}</small>
                {r.account && <small>{r.account}</small>}
              </div>
              {r.skip ? (
                <small>{r.skip}</small>
              ) : (
                <select
                  aria-label={'Action for ' + r.email}
                  value={method(r)}
                  onChange={(e) => set({ ...choices, [r.id]: e.target.value })}
                >
                  {action !== 'unsubscribe' ? (
                    <option value="apply">{labels[action]}</option>
                  ) : (
                    <>
                      {r.choices.post && <option value="post">One-click</option>}
                      {r.choices.mail && <option value="mail">Send email</option>}
                      {r.choices.web && <option value="web">Open link</option>}
                    </>
                  )}
                  <option value="skip">Skip</option>
                </select>
              )}
            </div>
            {action === 'blockDomain' && (
              <p className="warn">
                {mail.filter((m) => '@' + m.domain === r.email).length} indexed messages from this
                domain. Review all included hosts before continuing.
              </p>
            )}
            {!r.skip && mixed.has(r.email) && (
              <small className="warn">Also sends non-marketing mail</small>
            )}
            {action === 'blockDomain' && r.hosts?.length > 1 && (
              <div className="hostList">{r.hosts.join(' · ')}</div>
            )}
            {!r.skip && method(r) === 'mail' && (
              <details open>
                <summary>To {r.choices.mail.to}</summary>
                <small>Subject · {r.choices.mail.subject}</small>
                <pre>{r.choices.mail.body}</pre>
              </details>
            )}
            {!r.skip && ['web', 'post'].includes(method(r)) && (
              <small>
                {method(r) === 'web' ? (
                  live && !locked ? (
                    <a href={r.choices.web} target="_blank" rel="noreferrer">
                      Review on {new URL(r.choices.web).hostname} ↗
                    </a>
                  ) : locked ? (
                    'Read only · ' + new URL(r.choices.web).hostname
                  ) : (
                    'Sample link disabled'
                  )
                ) : (
                  'POST · ' + new URL(r.choices.web).hostname
                )}
              </small>
            )}
          </div>
        ))}
      </div>
      <footer>
        <button onClick={close}>Close</button>
        {locked ? (
          <button className="primary" onClick={settings}>
            Enable actions
          </button>
        ) : (
          <button
            className="primary"
            disabled={!enabled.length}
            onClick={() =>
              execute(
                Object.fromEntries(rows.map((r) => [r.id, method(r) === 'web' ? 'skip' : method(r)])),
              )
            }
          >
            {(live ? 'Confirm' : 'Simulate') + ' · ' + enabled.length}
          </button>
        )}
      </footer>
    </Modal>
  )
}
function Reader({
  darkMail,
  options,
  settings,
  update,
  mark,
  m,
  mail,
  close,
  go,
  act,
  compose,
  live,
  account,
  loaded,
  open,
}) {
  const [remote, setRemote] = useState(null)
  const [expanded, setExpanded] = useState(null)
  const [unstack, reveal] = useState(false)
  const local = new Map(mail.filter((x) => m.thread && x.thread === m.thread).map((x) => [x.id, x]))
  local.set(m.id, m)
  const members = remote?.length
    ? remote.map((x) => ({ ...x, ...local.get(x.id) }))
    : [...local.values()].sort((a, b) => a.time - b.time)
  const latest = members.at(-1)
  const ids = expanded ?? [latest.id]
  const allOpen = members.every((x) => ids.includes(x.id))
  const collapse =
    members.length >= 4 && !unstack && ids.every((id) => id === latest.id || id === members[0].id)
  const incoming = members.filter((x) => !x.labels.includes('SENT'))
  const inInbox = incoming.some((x) => x.labels.includes('INBOX'))
  const conversation = {
    ...m,
    memberIds: incoming.length ? incoming.map((x) => x.id) : [m.id],
    threadUnread: members.some((x) => !read(x)),
  }
  useEffect(() => {
    if (!live || !m.thread) return
    let active = true
    // Show cached sent and archived messages even while an online refresh is pending.
    async function loadThread() {
      for (const localOnly of [true, false]) {
        if (!active) return
        const rows = await api('thread', { id: m.id, localOnly })
        if (active) setRemote(rows)
      }
    }
    loadThread().catch(() => {})
    return () => {
      active = false
    }
  }, [m.id, m.thread, live])
  function toggle(id) {
    setExpanded(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
  }
  function expandAll() {
    reveal(!allOpen)
    setExpanded(allOpen ? [latest.id] : members.map((x) => x.id))
  }
  return (
    <section className="panel reader">
      <div className="tools">
        <Icon icon={ArrowLeft} label="Back" onClick={close} />
        <Icon
          caption
          icon={inInbox ? Archive : Inbox}
          label={inInbox ? 'Archive' : 'Move to inbox'}
          onClick={() => act(inInbox ? 'archive' : 'inbox', [conversation])}
        />
        <Icon
          caption
          icon={read(conversation) ? Mail : MailOpen}
          label={read(conversation) ? 'Mark as unread' : 'Mark as read'}
          onClick={() => act(read(conversation) ? 'unread' : 'read', [conversation])}
        />
        {!m.protectedSender && !m.labels.includes('SENT') && (
          <>
            <Icon caption icon={OctagonAlert} label="Mark as spam" onClick={() => act('spam', [m])} />
            <Icon caption icon={ShieldBan} label="Block sender" onClick={() => act('block', [m])} />
          </>
        )}
        <div className="spacer" />
        {live && (
          <a
            href={
              'https://mail.google.com/mail/u/?authuser=' +
              encodeURIComponent(account) +
              '#all/' +
              localId(m.id)
            }
            target="_blank"
            rel="noreferrer"
          >
            Open in Gmail <ExternalLink size={13} />
          </a>
        )}
      </div>

      <article>
        <div className="threadTitle">
          <h2>{members[0].subject}</h2>
          {members.length > 1 && (
            <button className="pill" onClick={expandAll}>
              {allOpen ? 'Collapse all' : 'Expand all'} · {members.length}
            </button>
          )}
        </div>
        {members.map((message, i) => {
          if (collapse && i > 0 && i < members.length - 1)
            return i === 1 ? (
              <button
                key="middle"
                className="threadStack"
                aria-label={'Show ' + (members.length - 2) + ' more messages'}
                onClick={() => reveal(true)}
              >
                <span>{members.length - 2}</span>
              </button>
            ) : null
          const visible = ids.includes(message.id)
          return (
            <div key={message.id} className={'threadItem' + (visible ? ' expanded' : '')}>
              <button
                className="threadHead"
                aria-expanded={visible}
                aria-label={
                  (visible ? 'Collapse ' : 'Expand ') +
                  message.name +
                  ' · ' +
                  new Date(message.time).toLocaleString()
                }
                onClick={() => toggle(message.id)}
              >
                <span className="initial">{message.name?.[0]?.toUpperCase() || '?'}</span>
                <span className="threadFrom">
                  <strong>{message.email === account ? 'me' : message.name}</strong>
                  {visible && <span className="muted">{message.email}</span>}
                  {visible && (
                    <small>
                      to{' '}
                      {message.to || (message.labels.includes('SENT') ? 'recipients' : account || 'me')}
                    </small>
                  )}
                </span>
                {!visible && <span className="truncate muted">{message.snippet}</span>}
                <time>{new Date(message.time).toLocaleString()}</time>
                {visible ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
              {visible && (
                <MessagePart
                  darkMail={darkMail}
                  m={message}
                  {...{
                    options,
                    settings,
                    update,
                    mark,
                    mail,
                    go,
                    act,
                    compose,
                    live,
                    account,
                    loaded,
                    open,
                  }}
                />
              )}
            </div>
          )
        })}
        {unstack && members.length >= 4 && !allOpen && (
          <button
            className="link"
            onClick={() => {
              reveal(false)
              setExpanded([latest.id])
            }}
          >
            Collapse conversation
          </button>
        )}
      </article>
    </section>
  )
}
function MessagePart({
  darkMail,
  options,
  settings,
  update,
  mark,
  m,
  mail,
  close,
  go,
  act,
  compose,
  live,
  account,
  loaded,
  open,
}) {
  const [body, set] = useState(null)
  useEffect(() => {
    let active = true
    if (live)
      api('body', { id: m.id })
        .then((b) => {
          if (active) {
            set(b)
            loaded(b.message)
          }
        })
        .catch((e) => set({ text: e.message }))
    else
      set({
        formatted: m.formatted,
        text: m.snippet + '\n\nThis is a sample message in the local demo.',
      })
    return () => {
      active = false
    }
  }, [m.id])
  const related = m.card?.ref ? mail.filter((x) => x.card?.ref === m.card.ref && x.id !== m.id) : []
  const stats = (key) => {
    const from = mail.filter((row) => row[key] === m[key])
    return (
      count(from.length) +
      ' indexed · ' +
      count(from.filter((r) => Date.now() - r.time < 30 * 864e5).length) +
      ' in 30 days'
    )
  }
  return (
    <div className="messagePart">
      {!m.labels.includes('SENT') && (
        <div className="stats">
          {['email', 'domain'].map((k, i) => (
            <div className="senderCard" key={k}>
              <button
                className="cardHead"
                onClick={() => go('All mail', (i ? 'domain:' : 'from:') + m[k])}
              >
                {i ? <Globe size={17} /> : <AtSign size={17} />}
                <span>
                  {i ? m.domain : 'This sender'}
                  <small>{stats(k)}</small>
                </span>
                <ChevronRight size={15} />
              </button>
              {!m.protectedSender && (
                <div className="ruleActions">
                  <button
                    disabled={options?.savingRule}
                    title={'Local rule for ' + m[k]}
                    onClick={() => mark(m, k)}
                  >
                    <Tag size={13} />
                    {(options ? options.rules.includes(m[k]) : m.rule === k)
                      ? 'Undo marketing'
                      : 'Mark as marketing'}
                  </button>
                  <button onClick={() => act(i ? 'blockDomain' : 'block', [m])}>
                    <ShieldBan size={13} />
                    Block {i ? 'domain' : 'sender'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {m.pendingAction && <p role="status">{labels[m.pendingAction]} in progress…</p>}
      {m.requested && (
        <p className="safe">Unsubscribe requested {new Date(m.requested).toLocaleDateString()}</p>
      )}
      {m.blockedDomain && <p>Domain filter created. Manage it in Gmail settings.</p>}
      {m.blocked && (
        <p>Future mail from this sender goes to Trash. Manage the filter in Gmail settings.</p>
      )}
      <div className="flex muted wrap">
        {m.kind} · {m.reason}
        {m.list && m.reason !== 'List-Unsubscribe header' && ' · List-Unsubscribe'}
        {m.list && !m.protectedSender && (
          <button className="link" onClick={() => act('unsubscribe', [m])}>
            Unsubscribe
          </button>
        )}
      </div>
      {m.summary && (
        <div className="cardDetails">
          {React.createElement(summaryIcons[m.summary.type], { size: 18 })}
          <strong>{m.summary.title}</strong>
          <span className="muted">{m.name}</span>
        </div>
      )}
      {m.card && (
        <div className="cardDetails">
          <Mark card={m.card} />
          <div>
            <strong>
              {m.card.title || m.name} · {m.card.status}
            </strong>
            <small>{m.card.detail}</small>
            {deliveryLabel(m.card) && (
              <span className={'delivery' + (m.card.eta ? ' dated' : '')}>{deliveryLabel(m.card)}</span>
            )}
            {m.card.status === 'Label created' && m.card.carrier === 'UPS' && (
              <small>UPS will estimate delivery after receiving the package.</small>
            )}
            {m.card.type === 'amazon' && !m.card.tracked && (
              <small>From Amazon email · {new Date(m.time).toLocaleDateString()}</small>
            )}
          </div>
          {m.card.url && (
            <a target="_blank" rel="noreferrer" href={m.card.url}>
              {m.card.carrier
                ? 'Track on ' + m.card.carrier
                : m.card.packageId
                  ? 'Track on Amazon'
                  : m.card.type === 'amazon'
                    ? 'View on Amazon'
                    : 'Check live status'}{' '}
              ↗
            </a>
          )}
        </div>
      )}
      {m.card && <Tracker card={m.card} id={m.id} {...{ api, options, settings, update }} />}
      {related.length > 0 && (
        <details className="events">
          <summary>
            {related.length} related updates · {m.card.ref}
          </summary>
          {related.map((item) => (
            <button key={item.id} onClick={() => open(item)}>
              <time>{stamp(item.time)}</time>
              {item.card.status} · {item.name}
            </button>
          ))}
        </details>
      )}
      {body?.cached && <small className="available">Available offline</small>}
      <Attachments id={m.id} body={body} api={api} />
      <MessageBody body={body} darkMail={darkMail} />
      <button
        className="pill"
        onClick={() =>
          compose({
            to: m.labels.includes('SENT')
              ? body?.to?.match(/<([^<>]+)>/)?.[1] || body?.to || ''
              : body?.reply?.match(/<([^<>]+)>/)?.[1] || body?.reply || m.email,
            subject: /^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject,
            reply: m.id,
          })
        }
      >
        Reply
      </button>
    </div>
  )
}
function Report({ mail, go, complete }) {
  const data = Object.values(Object.groupBy(mail, (m) => m.domain))
    .map((rows) => ({
      domain: rows[0].domain,
      n: rows.length,
      list: rows.filter((m) => m.list).length,
      exceptions: rows.filter((m) => m.list && m.kind !== 'Marketing').length,
      updates: rows.filter((m) => m.kind === 'Updates').length,
      cards: rows.filter((m) => m.card).length,
      summaries: rows.filter((m) => m.summary).length,
    }))
    .sort((a, b) => b.exceptions - a.exceptions || b.updates - a.updates || b.n - a.n)
  return (
    <div className="report">
      <h2>Sender report</h2>
      <p>
        {complete ? 'Last 12 months' : 'Partial index'} · {count(mail.length)} messages ·{' '}
        {count(data.length)} domains. Review flags messages with a List-Unsubscribe header outside
        Marketing. Counts reflect automated rules.
      </p>
      <table>
        <thead>
          <tr>
            {[
              'Domain',
              'Messages',
              'List header',
              'Review',
              'Updates',
              'Tracking',
              'Other summaries',
            ].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((r) => (
            <tr key={r.domain} onClick={() => go('All mail', 'domain:' + r.domain)}>
              {Object.entries(r).map(([k, v]) => (
                <td key={k} className={k === 'exceptions' && v ? 'warn' : ''}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function App() {
  const [appearance, changeAppearance] = useAppearance()
  const [layout, saveLayout] = usePanelLayout()
  const [sectionUnread, filterSection] = useState({})
  function arrange(next) {
    saveLayout(next)
    select(new Set())
    setLayoutVersion((v) => v + 1)
    show(null)
  }
  const [layoutVersion, setLayoutVersion] = useState(0)
  const [expandedOffers, showOffers] = useState(false)
  const [grouped, group] = useState(true),
    [marketingOnly, marketing] = useState(false)
  const [accounts, status] = useState(null)
  const [active, chooseAccount] = useState(() => localStorage.getItem('mail.default') || 'primary')
  const [hidden, setHidden] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('mail.hidden')) || []
    } catch {
      return []
    }
  })
  const [allMessages, setMail] = useState([]),
    [view, setView] = useState('Inbox'),
    [query, setQuery] = useState(''),
    [selected, select] = useState(new Set()),
    [opened, openId] = useState(null)
  const [popup, show] = useState(null),
    [pending, setPending] = useState([]),
    [failures, setFailures] = useState([]),
    [queue] = useState(writeQueue),
    [toast, say] = useState(''),
    [page, setPage] = useState(0),
    [side, sidebar] = useState(innerWidth > 900),
    [unread, onlyUnread] = useState(false)
  const connected = (accounts || []).filter((a) => a.connected)
  const shown = connected.filter((a) => !hidden.includes(a.key))
  const visibleAccounts = shown.length ? shown : connected
  const live = accounts ? connected.length > 0 : undefined
  const state = visibleAccounts.find((a) => a.key === active) ||
    visibleAccounts[0] ||
    accounts?.[0] || { progress: {} }
  const sync = state.progress
  const profile = (key) => accounts?.find((a) => a.key === key)
  const owner = (id) => profile(ownerOf(id))
  const config = profile(popup?.mailbox) || state
  const scopedApi = (key) => (route, data) => api(route, data, key)
  const visibleKeys = visibleAccounts.map((a) => a.key).join(',')
  const mail = useMemo(() => {
    const visible = new Set(visibleKeys.split(','))
    const base = live ? allMessages.filter((m) => visible.has(m.box)) : allMessages
    return pending.length ? base.map((m) => project(m, pending)) : base
  }, [allMessages, visibleKeys, live, pending])
  function changeAccounts(key, how) {
    const next = visibleAccounts.map((a) => a.key).filter((k) => k !== key)
    if (how !== 'hide') next.push(key)
    if (!next.length) return
    const inactive = connected.filter((a) => !next.includes(a.key)).map((a) => a.key)
    setHidden(inactive)
    localStorage.setItem('mail.hidden', JSON.stringify(inactive))
    if (how === 'default' || !next.includes(state.key)) {
      const selected = how === 'default' ? key : next[0]
      chooseAccount(selected)
      localStorage.setItem('mail.default', selected)
    }
    clear()
    setView('Inbox')
    setQuery('')
  }
  const last = useRef(''),
    search = useRef(null),
    revision = useRef(0)
  const navigate = useNavigation(
    { view, query, opened, page, unread, expandedOffers, grouped, marketingOnly },
    (route) => {
      setView(route.view)
      setQuery(route.query)
      openId(route.opened)
      setPage(route.page)
      onlyUnread(route.view === 'Inbox' && !route.query ? false : route.unread)
      showOffers(route.expandedOffers)
      group(route.grouped)
      marketing(route.marketingOnly)
      select(new Set())
      show(null)
    },
    live !== undefined,
  )
  const error = (e) => say(e.message)
  async function refresh(force = false) {
    const request = ++revision.current
    const boxes = await api('accounts')
    if (request !== revision.current) return
    const online = boxes.filter((b) => b.connected)
    const key = JSON.stringify(
      online.map((s) => [
        s.key,
        s.progress.last,
        s.progress.fetched,
        s.progress.running,
        s.options?.ai.revision,
        s.trackingRevision,
        s.cardRevision,
        s.options?.rules,
      ]),
    )
    if (key !== last.current || force) {
      const labels = accountLabels(boxes)
      const messages = (
        await Promise.all(
          online.map(async (b) =>
            (await api('messages', {}, b.key)).map((m) => ({
              ...m,
              ownerEmail: b.account,
              boxLabel: labels[b.key],
            })),
          ),
        )
      )
        .flat()
        .sort((a, b) => b.time - a.time)
      if (request !== revision.current) return
      if (last.current && (key === '[]') !== (last.current === '[]')) go('Inbox')
      setMail(online.length ? messages : demo())
    }
    last.current = key
    status(boxes)
  }
  useEffect(() => {
    refresh().catch(error)
    const check = () => {
      if (!document.hidden) refresh().catch(error)
    }
    document.addEventListener('visibilitychange', check)
    const interval = setInterval(check, 15000)
    const handler = (e) => {
      if (
        e.key === '/' &&
        !/INPUT|TEXTAREA/.test(e.target.tagName) &&
        !document.querySelector('dialog')
      ) {
        e.preventDefault()
        search.current.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => {
      document.removeEventListener('visibilitychange', check)
      clearInterval(interval)
      window.removeEventListener('keydown', handler)
    }
  }, [])
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => say(''), 5000)
      return () => clearTimeout(id)
    }
  }, [toast])
  const close = () => show(null)
  function clear() {
    select(new Set())
    setPage(0)
    openId(null)
  }
  function go(v, q = '') {
    if (opened || view !== v || query !== q || page || unread || expandedOffers || marketingOnly)
      navigate()
    showOffers(false)
    marketing(false)
    setView(v)
    setQuery(q)
    onlyUnread(false)
    clear()
    close()
    if (innerWidth <= 900) sidebar(false)
  }
  const toggle = (id) => {
    const sameSection = !main || chosen[0]?.kind === mail.find((m) => m.id === id)?.kind
    const next = new Set(sameSection ? chosen.map((m) => m.id) : [])
    next.has(id) ? next.delete(id) : next.add(id)
    select(next)
  }
  const open = (m) => {
    if (m.id === opened) return
    navigate()
    extraMail(allMessages.find((row) => row.id === m.id) || m)
    openId(m.id)
    select(new Set())
  }
  const loaded = (m) => {
    // A response started before a click must not overwrite confirmed mutations.
    const merge = (old) =>
      old?.id === m.id
        ? {
            ...old,
            ...m,
            labels: old.labels,
            blocked: old.blocked,
            blockedDomain: old.blockedDomain,
            requested: old.requested,
          }
        : old
    extraMail(merge)
    setMail((items) => items.map(merge))
  }
  const [draft, edit] = useState(null)
  // Give AppKit hit areas only. The app never needs the text of a search or message here.
  const header = useRef(null)
  useEffect(() => {
    const bridge = window.webkit?.messageHandlers?.mailHeader
    const bar = header.current
    if (!bridge || !bar) return
    const bounds = (el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return [x, y, width, height]
    }
    const report = () => {
      const controls = [bar.querySelector('input'), document.querySelector('.composer')].filter(Boolean)
      bridge.postMessage({
        height: popup ? 0 : bar.offsetHeight,
        controls: controls.map(bounds),
        buttons: [...bar.querySelectorAll('button')].map(bounds),
      })
    }
    const observer = new ResizeObserver(report)
    for (const el of [
      bar,
      ...bar.querySelectorAll('div,button,input'),
      document.querySelector('.composer'),
    ])
      if (el) observer.observe(el)
    return () => observer.disconnect()
  }, [live, popup, draft, !!query])
  const compose = (next = {}) => {
    if (draft) {
      say('Close the open draft first.')
      return
    }
    const from = next.reply ? owner(next.reply) : state
    if (live && !from?.connected) return say('Connect the sending account first.')
    const saved = sessionStorage.getItem('mail-draft-' + (live ? from.account : 'sample'))
    if (saved && next.reply) {
      say('Resume or discard the saved draft in Compose first.')
      return
    }
    edit({ ...(saved ? JSON.parse(saved) : next), mailbox: from?.key })
    if (innerWidth <= 900) sidebar(false)
  }
  useEffect(() => {
    edit(null)
  }, [live])
  const draftOwner = draft && profile(draft.mailbox)
  const items = useMemo(() => mail.filter((m) => !m.labels.includes('SPAM')), [mail])
  const inbox = useMemo(
    () => items.filter((m) => m.labels.includes('INBOX') && m.kind !== 'Terms'),
    [items],
  )
  const recent = useMemo(() => recentCards(inbox), [inbox])
  const groups = useMemo(
    () => ({
      Inbox: inbox,
      Starred: items.filter(star),
      Archive: items.filter((m) => !m.labels.includes('INBOX')),
      'All mail': items,
      Spam: mail.filter((m) => m.labels.includes('SPAM')),
      Tracking: items.filter((m) => m.card),
      Subscriptions: items.filter((m) => m.list),
      'Header review': items.filter((m) => m.list && m.kind !== 'Marketing'),
      ...Object.fromEntries(
        ['Humans', 'Marketing', 'Updates', 'Terms'].map((k) => [
          k,
          (k === 'Terms' ? items : inbox).filter((m) => m.kind === k),
        ]),
      ),
    }),
    [mail, items, inbox],
  )
  const folders = useMemo(() => labelRows(visibleAccounts, items), [accounts, visibleKeys, items])
  const folder = folders.find((l) => l.key === view)
  const viewTitle = folder?.name || (view.startsWith('label/') ? 'Gmail label' : view)
  const source = query && view === 'Inbox' ? items : folder?.rows || groups[view] || []
  const main = view === 'Inbox' && !query
  const matching = useMemo(
    () =>
      source.filter(
        (m) =>
          (main || !unread || !read(m)) &&
          query
            .toLowerCase()
            .trim()
            .split(/\s+/)
            .every((t) => {
              if (t === 'has:unsubscribe') return m.list
              if (t === 'is:unread') return !read(m)
              if (t === 'is:starred') return star(m)
              if (t.startsWith('domain:')) return m.domain === t.slice(7)
              if (t.startsWith('from:')) return m.email === t.slice(5)
              return [m.name, m.email, m.subject, m.snippet, m.card?.detail, m.card?.status]
                .join(' ')
                .toLowerCase()
                .includes(t)
            }),
      ),
    [source, unread, query, main],
  )
  const lists = ['Subscriptions', 'Header review'].includes(view)
  const subset = lists && marketingOnly ? matching.filter((m) => m.kind === 'Marketing') : matching
  const filtered = useMemo(
    () =>
      lists
        ? grouped
          ? senderRows(subset)
          : subset
        : view === 'Tracking'
          ? subset
          : conversations(subset),
    [lists, grouped, subset, view],
  )
  const sections = Object.groupBy(filtered, (m) => m.kind)
  if (main) {
    const rowsByThread = new Map(filtered.map((m) => [m.thread || m.id, m]))
    const priority = conversations(recent)
      .filter(
        (m) =>
          !rowsByThread.has(m.thread || m.id) || rowsByThread.get(m.thread || m.id).kind === 'Updates',
      )
      .map((m) => rowsByThread.get(m.thread || m.id) || m)
      .slice(0, 4)
    const ids = new Set(priority.map((m) => m.thread || m.id))
    sections.Updates = [
      ...priority,
      ...(sections.Updates || []).filter((m) => !ids.has(m.thread || m.id)),
    ]
  }
  if (main && expandedOffers)
    sections.Marketing = senderRows(
      items.filter((m) => m.kind === 'Marketing' && (!sectionUnread.Marketing || !read(m))),
    )
  if (main)
    for (const name of Object.keys(sections)) {
      if (sectionUnread[name]) sections[name] = sections[name].filter((m) => !read(m))
    }
  const visible = main
    ? ['Humans', 'Marketing', 'Updates'].flatMap((k) => sections[k]?.slice(0, 100) || [])
    : filtered.slice(page * 100, page * 100 + 100)
  const all = visible.length > 0 && visible.every((m) => selected.has(m.id))
  const [extra, extraMail] = useState(null)
  const canOpen = !live || visibleAccounts.some((a) => a.key === ownerOf(opened))
  const current = canOpen
    ? mail.find((m) => m.id === opened) ||
      (extra && extra.id === opened ? project(extra, pending) : null)
    : null
  const reading = owner(opened) || state
  const savingRule = pending.find((op) => op.action === 'marketing' && op.box === current?.box)
  useEffect(() => {
    if (live && opened && canOpen && !current)
      api('metadata', { id: opened }).then(extraMail).catch(error)
  }, [opened, live, canOpen])
  const chosen = visible.filter((m) => selected.has(m.id))
  function execute(action, ids, choice, rows) {
    const ready = rows ? rows.filter((r) => !r.skip && choice[r.id] !== 'skip').map((r) => r.id) : ids
    if (!ready.length) return
    const operation = { action, ids: new Set(ready) }
    if (
      ['unsubscribe', 'block', 'blockDomain'].includes(action) &&
      pending.some((op) => op.action === action && ready.some((id) => op.ids.has(id)))
    ) {
      close()
      return say('That request is already in progress.')
    }
    setPending((prev) => [...prev, operation])
    close()
    select(new Set())
    if (opened && ['archive', 'spam', 'inbox'].includes(action)) go('Inbox')
    say('')
    queue(ready, async () => {
      let results
      try {
        results = live
          ? await api('action', { action, ids, selected: choice, reviewedHosts: rows?.[0]?.hosts })
          : ready.map((id) => ({ id, ok: true }))
      } catch (e) {
        results = ready.map((id) => ({ id, error: e.message }))
      }
      const { success, failed } = reconcile(ready, results)
      // Invalidate older mailbox reads. No list reload is required on success.
      revision.current++
      const commit = (m) => (m && success.has(m.id) ? changeMessage(m, action, success.get(m.id)) : m)
      if (success.size) {
        setMail((prev) => prev.map(commit))
        extraMail(commit)
      }
      setPending((prev) => prev.filter((op) => op !== operation))
      if (failed.length) {
        setFailures((prev) => [...prev, ...failed.map((r) => ({ ...r, action }))])
        // A lost response can leave the outcome unknown. Reconcile from the
        // local server on the next poll without retrying external actions.
        last.current = 'refresh'
      } else if (!['star', 'unstar', 'read', 'unread'].includes(action)) {
        say(
          (live ? '' : 'Demo · ') +
            labels[action] +
            ' · ' +
            success.size +
            (action === 'unsubscribe' ? ' requested' : ''),
        )
      }
    })
  }
  async function update(row) {
    loaded(row)
    refresh(true).catch(error)
  }
  async function mark(row, scope) {
    if (pending.some((op) => op.action === 'marketing' && op.box === row.box)) return
    const target = row[scope]
    const existing = live ? owner(row.id).options.rules : row.rule ? [row[row.rule]] : []
    const enabled = !existing.includes(target)
    const rules = enabled ? [...existing, target] : existing.filter((r) => r !== target)
    const operation = { action: 'marketing', scope, target, box: row.box, rules }
    setPending((prev) => [...prev, operation])
    try {
      const result = live ? await api('marketing', { id: row.id, scope, enabled }) : null
      revision.current++
      const commit = (m) => m && project(m, [operation])
      setMail((prev) => prev.map(commit))
      extraMail(commit)
      if (result) {
        loaded(result)
        status((prev) =>
          prev.map((box) =>
            box.key === row.box ? { ...box, options: { ...box.options, rules } } : box,
          ),
        )
        // Recheck Bridge decisions on the next poll after removing a rule.
        last.current = 'refresh'
      }
      say(
        (enabled ? 'Marketing rule added for ' : 'Marketing rule removed for ') +
          target +
          ' · Gmail unchanged',
      )
    } catch (e) {
      error(e)
    } finally {
      setPending((prev) => prev.filter((op) => op !== operation))
    }
  }
  async function act(action, list = chosen) {
    const ids = actionIds(action, list)
    const locked = live && ids.find((id) => !owner(id)?.writable)
    if (locked && !explanations[action]) return show({ type: 'settings', mailbox: ownerOf(locked) })
    if (ids.length > 500) return say('Select up to 500 messages at a time.')
    if (action === 'archive' && list.length > 1) {
      show({ type: 'archive', ids })
      return
    }
    if (!explanations[action]) return execute(action, ids)
    const loading = { type: 'planning', action }
    show(loading)
    try {
      const rows = live
        ? await api('plan', { action, ids })
        : list
            .filter((m, i) => action === 'spam' || list.findIndex((x) => x.email === m.email) === i)
            .map((m) => ({
              ...m,
              email: action === 'blockDomain' ? '@' + m.domain : m.email,
              skip: m.protectedSender
                ? 'Protected sender'
                : m.kind !== 'Marketing' && ids.length > 1
                  ? 'Outside marketing'
                  : action === 'unsubscribe' && !m.list
                    ? 'No supported header'
                    : '',
              method: ['post', 'mail', 'web'].find((k) => m.methods.includes(k)),
              choices: {
                post: m.methods.includes('post'),
                web: m.methods.includes('web') ? 'https://example.org/preferences' : null,
                mail: m.methods.includes('mail')
                  ? { to: 'unsubscribe@example.org', subject: 'Unsubscribe', body: 'Unsubscribe' }
                  : null,
              },
            }))
      show((prev) =>
        prev === loading
          ? {
              type: 'review',
              action,
              rows: rows.map((r) => ({ ...r, account: owner(r.id)?.account })),
              ids,
              locked,
            }
          : prev,
      )
    } catch (e) {
      show((prev) => (prev === loading ? { type: 'error', message: e.message } : prev))
    }
  }
  const common = { open, act, toggle, selected, select }
  function bulkUnsubscribe() {
    const candidates = (sections.Marketing || []).filter((m) => m.list && !m.requested).slice(0, 500)
    if (candidates.length) act('unsubscribe', candidates)
    else say('No new list headers in this section')
  }
  async function refreshInbox() {
    say('Refreshing mail…')
    try {
      if (live) await Promise.all(visibleAccounts.map((b) => api('sync', {}, b.key)))
      await refresh(true)
      say(live ? 'Sync started' : 'Demo inbox refreshed')
    } catch (e) {
      error(e)
    }
  }
  function sectionTools(name) {
    return {
      unread: sectionUnread[name],
      filter: () => {
        select(new Set())
        filterSection((prev) => ({ ...prev, [name]: !prev[name] }))
      },
      refresh: refreshInbox,
      arrange: () => show({ type: 'layout', section: name }),
      more: () => show({ type: 'more', section: name }),
    }
  }
  const updatesPane = (
    <Section
      name="Updates"
      tools={sectionTools('Updates')}
      rows={sections.Updates || []}
      {...{ go, common }}
    >
      <button
        className="sectionAction tracking"
        title="Flights and deliveries across all mail, including archived messages"
        onClick={() => go('Tracking')}
      >
        All tracking
      </button>
    </Section>
  )
  const nav = (v) => {
    const I = icons[v],
      num =
        v === 'Offline'
          ? state.offline?.cached
          : v === 'Inbox'
            ? conversations(inbox).filter((m) => !read(m)).length
            : groups[v]?.length
    return (
      <button
        key={v}
        className={'nav ' + (v === view ? 'on' : '') + (num && v === 'Inbox' ? ' hasUnread' : '')}
        onClick={() => go(v)}
      >
        <I size={17} />
        {v === 'Terms' ? 'Terms & privacy' : v}
        <span>{num ? count(num) : ''}</span>
      </button>
    )
  }
  async function connect(write) {
    try {
      location.href = (await api('connect', { write }, config.key)).url
    } catch (e) {
      show({ type: 'error', message: e.message })
    }
  }
  const settings = () => show({ type: 'settings', mailbox: state.key })
  if (live === undefined)
    return (
      <div className="startup">
        <img className="mailLogo" src="/marks/mail.svg" alt="" draggable={false} />
        {toast || 'Opening Mail…'}
      </div>
    )
  return (
    <div
      className={
        'app ' +
        (side ? 'wide' : '') +
        (appearance.dense ? ' dense' : '') +
        (appearance.text ? ' textButtons' : '')
      }
    >
      <header ref={header}>
        <div className="brand">
          <Icon
            icon={Menu}
            label="Toggle sidebar"
            aria-controls="folders"
            aria-expanded={side}
            onClick={() => sidebar(!side)}
          />
          <button onClick={() => go('Inbox')}>
            <img className="mailLogo" src="/marks/mail.svg" alt="" draggable={false} />
            Mail
          </button>
        </div>
        <div className="search">
          <Search size={21} />
          <input
            placeholder={view === 'Offline' ? 'Search downloaded mail' : 'Search mail'}
            ref={search}
            aria-label="Search mail"
            value={query}
            onChange={(e) => {
              clear()
              if (view === 'Sender report') setView('All mail')
              setQuery(e.target.value)
            }}
          />
          {query && (
            <Icon
              icon={X}
              label="Clear search"
              onClick={() => {
                setQuery('')
                clear()
              }}
            />
          )}
          <Icon
            icon={SlidersHorizontal}
            label="Search filters"
            onClick={() => show({ type: 'filters' })}
          />
        </div>
        <div className="spacer" />
        <button className="connection" onClick={settings}>
          <i className={live ? 'online' : ''} />
          {pending.length
            ? 'Saving…'
            : live
              ? sync.running
                ? 'Syncing ' + count(mail.length)
                : sync.error
                  ? 'Sync paused'
                  : state.writable
                    ? 'Connected'
                    : 'Read only'
              : 'Demo inbox'}
        </button>
        <Icon icon={Settings} label="Settings" onClick={settings} />
        <button
          className="avatar"
          title="Accounts"
          aria-label="Accounts"
          onClick={() => (state.demo ? settings() : show({ type: 'accounts' }))}
        >
          {(state.account || 'demo').slice(0, 2).toUpperCase()}
        </button>
      </header>
      <div className="shade" aria-hidden="true" onClick={() => sidebar(false)} />
      <aside id="folders" inert={!side} aria-hidden={!side}>
        <button className="compose" onClick={() => compose()}>
          <SquarePen size={19} />
          Compose
        </button>
        {['Inbox', 'Starred', 'Archive', 'All mail', 'Spam'].map(nav)}
        {live && nav('Offline')}
        <h4>Categories</h4>
        {['Humans', 'Marketing', 'Updates', 'Terms'].map(nav)}
        <h4>Cleanup</h4>
        {['Subscriptions', 'Header review', 'Sender report'].map(nav)}
        {appearance.labels && (
          <GmailLabels accounts={visibleAccounts} labels={folders} view={view} go={go} />
        )}
        <div className="spacer" />
        <button className="bottom" onClick={settings}>
          {live ? (
            <>
              <RefreshCw size={15} />
              {sync.error ? 'Retry sync' : sync.complete ? 'Last 12 months' : 'Indexing mail'}
            </>
          ) : state.demo ? (
            <>
              <Settings size={16} /> Appearance
            </>
          ) : (
            <>
              <Plus size={17} />
              Connect Gmail
            </>
          )}
        </button>
      </aside>
      <main>
        {current ? (
          <Reader
            darkMail={appearance.darkMail}
            key={current.id}
            m={current}
            mail={items.filter((m) => m.box === current.box)}
            close={() => (history.state?.inside ? history.back() : openId(null))}
            {...{
              go,
              act,
              compose,
              live,
              loaded,
              open,
              mark,
              update,
              settings: () => show({ type: 'settings', mailbox: reading.key }),
              options: savingRule
                ? { ...reading.options, rules: savingRule.rules, savingRule: true }
                : reading.options,
              account: reading.account,
            }}
          />
        ) : view === 'Offline' ? (
          <Offline
            key={state.key}
            api={scopedApi(state.key)}
            cache={state.offline}
            {...{ open, query, page, setPage, settings }}
          />
        ) : view === 'Sender report' ? (
          <section className="panel scroll">
            <Report mail={items} go={go} complete={sync.complete} />
          </section>
        ) : (
          <>
            {!main && (
              <div className="tools">
                {view !== 'Tracking' && (
                  <CheckBox
                    value={all}
                    label="Select visible messages"
                    partial={!all && chosen.length > 0}
                    onChange={() => select(new Set(all ? [] : visible.map((m) => m.id)))}
                  />
                )}
                {chosen.length ? (
                  <SelectionActions rows={chosen} act={act} clear={() => select(new Set())} />
                ) : (
                  <>
                    <Icon icon={RefreshCw} caption label="Refresh" onClick={refreshInbox} />
                    <Icon
                      icon={Ellipsis}
                      caption="More"
                      label="More actions"
                      onClick={() => show({ type: 'more' })}
                    />
                    <div className="divider" />
                    <button
                      className={'pill ' + (view === 'Subscriptions' ? 'pressed' : '')}
                      onClick={() => go(view === 'Subscriptions' ? 'Inbox' : 'Subscriptions')}
                    >
                      <MailMinus size={15} />
                      List-Unsubscribe
                    </button>
                    <button
                      className={'pill unreadBtn ' + (unread ? 'pressed' : '')}
                      onClick={() => {
                        clear()
                        onlyUnread(!unread)
                      }}
                    >
                      <Mail size={15} />
                      Unread
                    </button>
                    <div className="spacer" />
                    <span className="range">
                      {(filtered.length ? page * 100 + 1 : 0) +
                        '–' +
                        Math.min((page + 1) * 100, filtered.length) +
                        ' of ' +
                        count(filtered.length)}
                    </span>
                    <Icon
                      icon={ChevronLeft}
                      label="Previous page"
                      disabled={!page}
                      onClick={() => setPage(page - 1)}
                    />
                    <Icon
                      icon={ChevronRight}
                      label="Next page"
                      disabled={(page + 1) * 100 >= filtered.length}
                      onClick={() => setPage(page + 1)}
                    />
                  </>
                )}
              </div>
            )}
            {main ? (
              <Dashboard
                emptyMarketing={!sections.Marketing?.length}
                key={layoutVersion}
                layout={layout}
                save={saveLayout}
              >
                <Section
                  name="Humans"
                  rows={sections.Humans || []}
                  {...{ go, common }}
                  tools={sectionTools('Humans')}
                />
                <Section
                  name="Marketing"
                  tools={sectionTools('Marketing')}
                  rows={sections.Marketing || []}
                  {...{ go, common }}
                >
                  <button
                    className="sectionAction scope"
                    title="Toggle between inbox messages and marketing senders across all mail"
                    onClick={() => {
                      showOffers(!expandedOffers)
                      clear()
                    }}
                  >
                    {expandedOffers ? 'Inbox only' : 'All senders'}
                  </button>
                  {!!sections.Marketing?.length && (
                    <button className="sectionAction bulk" onClick={bulkUnsubscribe}>
                      Bulk unsubscribe
                    </button>
                  )}
                </Section>
                {updatesPane}
              </Dashboard>
            ) : (
              <section className="panel scroll" key={view + page + query}>
                <div className="sectionTitle">
                  <Icon icon={ArrowLeft} label="Inbox" onClick={() => go('Inbox')} />
                  {query ? 'Search results · ' + viewTitle : viewTitle}
                  <small>
                    {count(filtered.length)}
                    {lists && grouped ? ' senders' : ''}
                  </small>
                  <div className="spacer" />
                  {lists && (
                    <>
                      {view === 'Subscriptions' && (
                        <button
                          className={'pill ' + (marketingOnly ? 'pressed' : '')}
                          onClick={() => {
                            marketing(!marketingOnly)
                            clear()
                          }}
                        >
                          Marketing only
                        </button>
                      )}
                      <button
                        className="pill"
                        onClick={() => {
                          group(!grouped)
                          clear()
                        }}
                      >
                        {grouped ? 'All messages' : 'Group senders'}
                      </button>
                    </>
                  )}
                </div>
                {view === 'Header review' && (
                  <p className="hint">
                    These messages include List-Unsubscribe and have signs of being useful. Bulk actions
                    skip them.
                  </p>
                )}
                {view === 'Subscriptions' && (
                  <p className="hint">
                    List-Unsubscribe headers in indexed mail.{' '}
                    {grouped
                      ? 'The newest message represents each address. Choose All messages to review individual lists.'
                      : ''}
                  </p>
                )}
                {view === 'Tracking' && (
                  <p className="hint">
                    Flights and deliveries, newest first. Status comes from email unless a carrier check
                    is shown. Open a card to check with the provider.
                  </p>
                )}
                {visible.map((m) =>
                  view === 'Tracking' ? (
                    <Update m={m} open={open} key={m.id} />
                  ) : (
                    <Row key={m.id} m={m} {...common} chosen={selected.has(m.id)} />
                  ),
                )}
                {!visible.length && <p className="empty">No messages found</p>}
              </section>
            )}
          </>
        )}
      </main>
      {popup?.type === 'accounts' && (
        <Modal title="Accounts" close={close}>
          <Accounts
            accounts={accounts}
            active={state.key}
            hidden={connected.filter((a) => !visibleAccounts.includes(a)).map((a) => a.key)}
            change={changeAccounts}
            settings={(mailbox) => show({ type: 'settings', mailbox })}
            close={close}
          />
        </Modal>
      )}
      {popup?.type === 'layout' && (
        <Modal title="Arrange panels" close={close}>
          <LayoutOptions section={popup.section} layout={layout} save={arrange} close={close} />
        </Modal>
      )}
      {popup?.type === 'planning' && (
        <Modal title={labels[popup.action]} close={close}>
          <p role="status">Checking senders and available actions…</p>
        </Modal>
      )}
      {popup?.type === 'review' && (
        <Review
          locked={!!popup.locked}
          settings={() => show({ type: 'settings', mailbox: ownerOf(popup.locked) })}
          review={popup}
          {...{ close, mail, live }}
          execute={(choices) => execute(popup.action, popup.ids, choices, popup.rows)}
        />
      )}
      {popup?.type === 'archive' && (
        <Modal title="Archive selected mail?" close={close}>
          <p>Remove {popup.ids.length} messages from the inbox. You can still find them in All mail.</p>
          <footer>
            <button onClick={close}>Cancel</button>
            <button className="primary" onClick={() => execute('archive', popup.ids)}>
              Archive
            </button>
          </footer>
        </Modal>
      )}
      {popup?.type === 'results' && (
        <Modal title="Unconfirmed actions" close={close}>
          {popup.results.map((r, i) => (
            <p key={i}>
              {labels[r.action]} · {r.email || owner(r.id)?.account} · {r.error}
            </p>
          ))}
        </Modal>
      )}
      {popup?.type === 'error' && (
        <Modal title="Couldn’t finish" close={close}>
          <p>{popup.message}</p>
        </Modal>
      )}
      {popup?.type === 'settings' && (
        <Modal title={config.demo ? 'Demo inbox' : 'Gmail account'} close={close}>
          {!config.demo && (
            <strong>{config.account || 'Set MAIL_ACCOUNT before starting the server'}</strong>
          )}
          <Appearance options={appearance} change={changeAppearance} />
          {config.connected ? (
            <>
              <p>
                {config.writable ? 'Mailbox actions enabled' : 'Read-only access'} ·{' '}
                {count(allMessages.filter((m) => m.box === config.key).length)} messages indexed
              </p>
              <p>
                {config.progress.running
                  ? 'Indexing the last 12 months…'
                  : config.progress.complete && config.progress.last
                    ? 'Last sync ' + new Date(config.progress.last).toLocaleString()
                    : 'Index incomplete'}
              </p>
              {config.progress.error && (
                <p className="warn">
                  {config.progress.error}{' '}
                  <button className="link" onClick={() => connect(false)}>
                    Reconnect read-only
                  </button>
                </p>
              )}
              {config.options && (
                <Integrations
                  items={allMessages.filter((m) => m.box === config.key)}
                  options={config.options}
                  api={scopedApi(config.key)}
                  refresh={refresh}
                />
              )}
              <Cache cache={config.offline} api={scopedApi(config.key)} refresh={refresh} />
              <p>
                Mail stores data on this Mac. Remote images stay off. Opening a message leaves its Gmail
                read status unchanged.
              </p>
              {!config.writable && (
                <p>
                  Enable actions to send mail, change labels and create sender filters. Blocking sends
                  future matches to Gmail Trash.
                </p>
              )}
              <footer>
                <button
                  onClick={async () => {
                    await api('disconnect', {}, config.key)
                    await refresh()
                    close()
                  }}
                >
                  Disconnect
                </button>
                <button
                  onClick={() => {
                    api('sync', {}, config.key).catch(error)
                    close()
                  }}
                >
                  Sync
                </button>
                {!config.writable && (
                  <button className="primary" onClick={() => connect(true)}>
                    Enable actions
                  </button>
                )}
              </footer>
            </>
          ) : config.demo ? (
            <p>
              This inbox uses fictional messages. Start Mail with <code>npm start</code> to set up Gmail.
            </p>
          ) : (
            <>
              <p>
                Connect Gmail to index the past 12 months locally. Start with read-only access to review
                list headers, senders and updates.
              </p>
              {!config.configured && (
                <p className="notice">
                  Google setup pending. Save the desktop OAuth JSON as{' '}
                  <code>~/.local/share/mail-local/credentials.json</code> and refresh.
                </p>
              )}
              <footer>
                <button onClick={close}>Keep exploring</button>
                <button className="primary" disabled={!config.configured} onClick={() => connect(false)}>
                  Connect Gmail
                </button>
              </footer>
            </>
          )}
        </Modal>
      )}
      {draft && (!live || draftOwner?.connected) && (
        <Compose
          key={String(live)}
          draft={draft}
          live={live}
          account={draftOwner?.account}
          locked={live && !draftOwner?.writable}
          api={scopedApi(draftOwner?.key)}
          settings={() => show({ type: 'settings', mailbox: draftOwner?.key })}
          done={(note) => {
            edit(null)
            say(note)
          }}
        />
      )}
      {popup?.type === 'filters' && (
        <Modal title="Search mail" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const values = Object.fromEntries(new FormData(e.target))
              go(
                'All mail',
                [
                  values.text,
                  values.from && 'from:' + values.from,
                  values.domain && 'domain:' + values.domain,
                  values.list && 'has:unsubscribe',
                  values.unread && 'is:unread',
                ]
                  .filter(Boolean)
                  .join(' '),
              )
            }}
          >
            <input name="text" placeholder="Words in subject or preview" />
            <input type="email" name="from" placeholder="Exact sender address" />
            <input name="domain" placeholder="Root domain, e.g. juniper.example" />
            <label>
              <input type="checkbox" name="list" /> Has List-Unsubscribe
            </label>
            <label>
              <input type="checkbox" name="unread" /> Unread only
            </label>
            <footer>
              <button className="primary">Search</button>
            </footer>
          </form>
        </Modal>
      )}
      {popup?.type === 'more' && (
        <Modal title={popup.section ? popup.section + ' actions' : 'More actions'} close={close}>
          <div className="moreList">
            {popup.section && (
              <>
                <button onClick={() => go(popup.section)}>Show all {popup.section}</button>
                <button
                  onClick={() => {
                    close()
                    refreshInbox()
                  }}
                >
                  Refresh inbox
                </button>
                <button
                  onClick={() => {
                    close()
                    sectionTools(popup.section).filter()
                  }}
                >
                  {sectionUnread[popup.section] ? 'Show read and unread' : 'Show unread only'}
                </button>
                {popup.section === 'Updates' && (
                  <button onClick={() => go('Tracking')}>All tracking</button>
                )}
                {popup.section === 'Marketing' && (
                  <button
                    onClick={() => {
                      close()
                      bulkUnsubscribe()
                    }}
                  >
                    Bulk unsubscribe
                  </button>
                )}
                {popup.section === 'Marketing' && (
                  <button
                    onClick={() => {
                      showOffers(!expandedOffers)
                      clear()
                      close()
                    }}
                  >
                    {expandedOffers ? 'Inbox only' : 'All senders'}
                  </button>
                )}
                <GroupActions name={popup.section} layout={layout} apply={arrange} />
                <button onClick={() => show({ type: 'layout', section: popup.section })}>
                  Arrange panels
                </button>
                <button onClick={() => go('Subscriptions')}>List-Unsubscribe</button>
              </>
            )}
            {(!popup.section || popup.section === 'Marketing') && (
              <button
                onClick={() => {
                  select(
                    new Set(visible.filter((m) => m.kind === 'Marketing' && m.list).map((m) => m.id)),
                  )
                  close()
                }}
              >
                Select visible marketing with List-Unsubscribe
              </button>
            )}
            <button onClick={() => go('Header review')}>Review potential exceptions</button>
            <button onClick={() => go('Sender report')}>View sender report</button>
            <button onClick={settings}>Account and sync</button>
          </div>
        </Modal>
      )}
      {!!failures.length && !popup && (
        <button
          className="toast"
          onClick={() => {
            show({ type: 'results', results: failures })
            setFailures([])
          }}
        >
          {failures.length} {failures.length === 1 ? 'action' : 'actions'} not confirmed · View details
        </button>
      )}
      {!failures.length && toast && (
        <button role="status" className="toast" onClick={() => say('')}>
          {toast}
          <X size={15} />
        </button>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
