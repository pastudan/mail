import React, { useState, useLayoutEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { darkTree } from './darkMail.js'
import { MoreHorizontal, Sun, Moon } from 'lucide-react'

function Quoted({ children }) {
  const [open, toggle] = useState(false)
  return (
    <>
      <button
        type="button"
        className="quoteToggle"
        aria-expanded={open}
        title={open ? 'Hide quoted text' : 'Show quoted text'}
        aria-label={open ? 'Hide quoted text' : 'Show quoted text'}
        onClick={() => toggle(!open)}
      >
        <MoreHorizontal size={16} />
      </button>
      {open && children}
    </>
  )
}

function renderNode(node, key) {
  if (typeof node === 'string') return node
  const { tag, style, href, colspan, rowspan, dir } = node
  const props = { style, key, dir, colSpan: colspan, rowSpan: rowspan }
  if (node.alt) props.className = 'imageAlt'
  if (href)
    Object.assign(props, {
      href,
      target: '_blank',
      rel: 'noreferrer noopener',
      referrerPolicy: 'no-referrer',
      title: href,
    })
  const el = React.createElement(
    tag,
    props,
    ['hr', 'br', 'wbr'].includes(tag) ? undefined : node.children.map(renderNode),
  )
  return node.quote ? <Quoted key={key}>{el}</Quoted> : el
}
const sheet = `
 :host {display:block;isolation:isolate;contain:content}
 .paper {padding:18px;color:#222;background:white;color-scheme:light;font:15px/1.5 -apple-system,BlinkMacSystemFont,Arial,sans-serif;overflow:auto;overflow-wrap:anywhere;border-radius:8px}
 * {box-sizing:border-box;max-width:100%}
 a[href]{color:#165bc4;text-decoration:underline;cursor:pointer}
 table{border-collapse:collapse;font:inherit;color:inherit}
 pre{white-space:pre-wrap}
 blockquote{border-left:2px solid #aaa;padding-left:12px;margin-left:5px}
 .imageAlt {display:inline-block;font-size:12px;color:#686868;background:#eee;padding:1px 4px;border-radius:3px}
 .quoteToggle{display:block;margin:8px 0;border:0;border-radius:5px;cursor:pointer;background:#eee;color:#333;height:20px}
 .paper.dark {color:#e6e6ea;background:#1f1f22;color-scheme:dark}
 .dark a[href]{color:#89bbff}
 .dark blockquote{border-color:#64646c}
 .dark .imageAlt,.dark .quoteToggle{background:#38383e;color:#d0d0d6}
 .dark hr{border:none;border-top:1px solid #54545a}
`
function Formatted({ tree, dark }) {
  const display = useMemo(() => (dark ? darkTree(tree.root) : tree.root), [tree, dark])
  const host = useRef(null)
  const [root, setRoot] = useState(null)
  useLayoutEffect(() => {
    setRoot(host.current.shadowRoot || host.current.attachShadow({ mode: 'open' }))
  }, [])
  return (
    <div ref={host}>
      {root &&
        createPortal(
          <>
            <style>{sheet}</style>
            <div className={dark ? 'paper dark' : 'paper'}>{renderNode(display, 0)}</div>
          </>,
          root,
        )}
    </div>
  )
}
export function MessageBody({ body, darkMail }) {
  const [override, setOverride] = useState(null)
  const dark = override ?? darkMail
  const [plain, set] = useState(false)
  if (!body) return <p>Loading message…</p>
  const text = body.text || '(No readable text)'
  const index = text.search(/\n(?:On [^\n]{3,250} wrote:|> |-{3,} Original Message)/i)
  return (
    <div className="bodyContent">
      {body.formatted && (
        <div className="bodyMode">
          {body.formatted.images && <small>Images blocked</small>}
          {!plain && (
            <button className="link" onClick={() => setOverride(!dark)}>
              {dark ? <Sun size={14} /> : <Moon size={14} />}
              {dark ? 'Original colors' : 'Dark mode'}
            </button>
          )}
          <button className="link" onClick={() => set(!plain)}>
            {plain ? 'Show HTML' : 'Show plain text'}
          </button>
        </div>
      )}
      {body.formatted && !plain ? (
        <Formatted tree={body.formatted} dark={dark} />
      ) : (
        <pre>
          {index > 0 ? (
            <>
              {text.slice(0, index)}
              <Quoted>{text.slice(index)}</Quoted>
            </>
          ) : (
            text
          )}
        </pre>
      )}
    </div>
  )
}
