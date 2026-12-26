import React, { Children, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, GripVertical } from 'lucide-react'
import {
  names,
  zones,
  initialLayout,
  joinedLayout,
  edges,
  joinBelow,
  separate,
  readLayout,
  panels,
  dropZone,
  snap,
  resize,
  floating,
  bringForward,
} from './layout.js'

const storageKey = 'mail.panels.v2'
function savedLayout() {
  const current = localStorage.getItem(storageKey)
  if (current) return readLayout(current)
  if (localStorage.getItem('mail.joinUpdates') === 'false')
    return readLayout(localStorage.getItem('mail.panels.v1'))
  const previous = readLayout(localStorage.getItem('mail.panels.joined.v1'))
  return previous.group ? previous : joinedLayout
}
export function usePanelLayout() {
  const [layout, set] = useState(savedLayout)
  function save(next) {
    set(next)
    localStorage.setItem(storageKey, JSON.stringify(next))
  }
  return [layout, save]
}

export function GroupActions({ name, layout, apply }) {
  return (
    <>
      {layout.group?.includes(name) && (
        <button onClick={() => apply(separate(layout, name))}>Move {name} to a separate panel</button>
      )}
      {names
        .filter((n) => n !== name && layout.group?.[layout.group.indexOf(name) - 1] !== n)
        .map((n) => (
          <button key={n} onClick={() => apply(joinBelow(layout, name, n))}>
            Show {name} below {n}
          </button>
        ))}
    </>
  )
}
const styleFor = ({ x, y, w, h }) => ({ left: x, top: y, width: w, height: h })
export function LayoutOptions({ layout, save, close, section }) {
  const [name, pick] = useState(section || 'Humans')
  const base = separate(layout, name)
  function apply(next) {
    save(next)
    close()
  }
  return (
    <div className="layoutOptions">
      <p>
        Drag a section header onto another header to share a scrolling panel. Drag it to an edge to snap,
        or hold Shift while dragging to float it.
      </p>
      <div className="names">
        {names.map((n) => (
          <button
            className={'pill ' + (name === n ? 'pressed' : '')}
            key={n}
            onClick={() => pick(n)}
            aria-pressed={name === n}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="moreList">
        <GroupActions {...{ name, layout, apply }} />
      </div>
      <div className={base.group ? 'snapOptions paired' : 'snapOptions'}>
        {(base.group ? edges : zones).map((zone) => {
          const boxes = panels(snap(base, name, zone), { w: 800, h: 500 })
          return (
            <button
              key={zone}
              onClick={() => apply(snap(base, name, zone))}
              aria-label={'Snap ' + name + ' to ' + zone}
            >
              <svg viewBox="-12 -12 824 524" aria-hidden="true">
                {Object.entries(boxes).map(([key, r]) => (
                  <rect
                    key={key}
                    x={r.x + 8}
                    y={r.y + 8}
                    width={r.w - 16}
                    height={r.h - 16}
                    rx="24"
                    fill={key === name ? 'var(--accent)' : '#ffffff30'}
                  />
                ))}
              </svg>
              {zone}
            </button>
          )
        })}
      </div>
      <footer>
        {layout.floats[name] && (
          <button onClick={() => apply(bringForward(layout, name))}>Bring to front</button>
        )}
        <button onClick={() => apply(initialLayout)}>Separate all</button>
        <button className="primary" onClick={() => apply(joinedLayout)}>
          <RotateCcw size={14} />
          Reset layout
        </button>
      </footer>
    </div>
  )
}

// Use the stationary sections as targets, even under a dragged floating pane.
// A shared pane's own body is left free for pulling sections out of it.
function joinTarget(event, g) {
  const { clientX: x, clientY: y } = event
  const edge = Math.min(x - g.root.left, g.root.right - x, y - g.root.top, g.root.bottom - y)
  if (edge < 10) return
  for (const el of document.elementsFromPoint(x, y)) {
    const section = el.closest('[data-section]')
    if (!section || !g.board.contains(section)) continue
    const target = section.dataset.section
    const pane = section.closest('.pane')
    const r = pane.getBoundingClientRect()
    const title = section.firstElementChild.getBoundingClientRect()
    const overHeader = y >= title.top && y <= title.bottom
    if (pane === g.pane) {
      if (overHeader && target !== g.name) return target
      if (!g.floating) return
      continue
    }
    if (overHeader || (edge >= 44 && x > r.left + r.width * 0.18 && x < r.right - r.width * 0.18))
      return target
    return
  }
}

export function Dashboard({ children, layout, save, emptyMarketing }) {
  const board = useRef(null),
    gesture = useRef(null),
    swallowClick = useRef(false)
  const [size, measure] = useState(null),
    [preview, draw] = useState(null),
    [overrides, fold] = useState({})
  const compact = !!(
    emptyMarketing &&
    layout.group &&
    !layout.group.includes('Marketing') &&
    ['top', 'bottom'].includes(layout.side) &&
    !Object.keys(layout.floats).length
  )
  const folded = useMemo(() => {
    const values = { Marketing: compact, ...overrides }
    // The shared tile only contracts when it is a single, folded section.
    if (layout.group) values[layout.group[0]] = false
    return values
  }, [compact, overrides, layout.group])
  const reveal = useRef(null)
  useLayoutEffect(() => {
    const name = reveal.current
    reveal.current = null
    if (!name) return
    const panel = board.current.querySelector('[data-section="' + name + '"]')
    const box = panel?.closest('.scroller')
    if (box) box.scrollTop += panel.getBoundingClientRect().top - box.getBoundingClientRect().top
  }, [layout])
  useLayoutEffect(() => {
    const el = board.current
    function update() {
      const { width: w, height: h } = el.getBoundingClientRect()
      gesture.current = null
      draw(null)
      measure(w >= 640 && h >= 285 ? { w, h } : null)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    const cancel = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return
      if (gesture.current) {
        gesture.current = null
        draw(null)
        swallowClick.current = true
      }
    }
    window.addEventListener('keydown', cancel)
    window.addEventListener('blur', cancel)
    return () => {
      observer.disconnect()
      window.removeEventListener('keydown', cancel)
      window.removeEventListener('blur', cancel)
    }
  }, [])
  function start(e, owner) {
    swallowClick.current = false
    if (!size || gesture.current || !e.isPrimary || e.button !== 0) return
    const handle = e.target.closest('[data-resize]')
    const title = e.target.closest('.sectionTitle')
    const drag = title && !e.target.closest('input,button:not(.categoryName),a,select')
    const raised = bringForward(layout, owner)
    if (layout.floats[owner] && raised !== layout) save(raised)
    if (!handle && !drag) return
    const name = handle ? owner : title.closest('[data-section]').dataset.section
    const root = board.current.getBoundingClientRect()
    const box = panels(layout, size, folded)[owner]
    const capture = handle || e.target.closest('.categoryName') || title
    capture.setPointerCapture(e.pointerId)
    gesture.current = {
      name,
      root,
      box,
      board: board.current,
      pane: e.currentTarget,
      floating: !!layout.floats[owner],
      base: handle ? layout : separate(layout, name),
      offset: title ? e.clientY - title.getBoundingClientRect().top : 0,
      dir: handle?.dataset.resize,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
    }
  }
  function move(e) {
    const g = gesture.current
    if (!g || e.pointerId !== g.id) return
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y
    if (!g.next && Math.hypot(dx, dy) < 5) return
    const { root, box, name, dir, base } = g
    if (dir) {
      g.next = resize(base, name, box, dir, dx, dy, size)
      draw({ name, dir, layout: g.next })
      return
    }
    const x = e.clientX - root.left,
      y = e.clientY - root.top
    const target = e.shiftKey ? null : joinTarget(e, g)
    const zone = target || e.shiftKey ? null : dropZone(base, x, y, size)
    let rect, label
    if (target) {
      g.next = joinBelow(layout, name, target)
      const el = board.current.querySelector('[data-section="' + target + '"]')
      const pane = el.closest('.pane').getBoundingClientRect()
      const bounds = el.getBoundingClientRect()
      const top = Math.max(pane.top, bounds.top),
        bottom = Math.min(pane.bottom, bounds.bottom)
      rect = {
        x: pane.left - root.left,
        y: top - root.top,
        w: pane.width,
        h: Math.max(40, bottom - top),
      }
      label = 'Place ' + name + ' below ' + target
    } else {
      if (zone) {
        g.next = snap(base, name, zone)
        label = 'Snap ' + name + ' · ' + zone
      } else {
        const w = base.floats[name] ? box.w : Math.min(box.w, size.w * 0.72)
        const h = base.floats[name] ? box.h : Math.min(box.h, size.h * 0.68)
        g.next = floating(
          base,
          name,
          { x: x - ((g.x - root.left - box.x) * w) / box.w, y: y - g.offset, w, h },
          size,
        )
        label = 'Float ' + name
      }
      rect = panels(g.next, size)[name]
    }
    g.target = target
    draw({ name, target, rect, label })
  }
  function end(e, cancel = false) {
    const g = gesture.current
    if (!g || e.pointerId !== g.id) return
    gesture.current = null
    draw(null)
    if (!g.next) return
    swallowClick.current = true
    if (!cancel) {
      if (!g.dir) {
        if (g.target) reveal.current = g.name
        fold((prev) => ({ ...prev, [g.name]: false }))
      }
      save(g.next)
    }
  }
  // Keep message lists stable while only their containing windows move.
  const sections = useMemo(() => {
    const all = Children.toArray(children)
    const group = layout.group || []
    const build = (child, nested = false) => {
      const name = child.props.name
      const after =
        group[0] === name
          ? group.slice(1).map((n) =>
              build(
                all.find((item) => item.props.name === n),
                true,
              ),
            )
          : null
      return React.cloneElement(child, {
        key: name,
        nested,
        after,
        fold: !!(after ? overrides[name] : folded[name]),
        setFold: (value) => fold((prev) => ({ ...prev, [name]: value })),
        grip: <GripVertical className="panelGrip" size={14} aria-hidden="true" />,
      })
    }
    return all.filter((child) => group.indexOf(child.props.name) < 1).map((child) => build(child))
  }, [children, folded, overrides, layout.group])
  const shown = preview?.layout || layout
  const boxes = size && panels(shown, size, folded)
  return (
    <div
      ref={board}
      className={'dashboard' + (size ? ' tiled' : '') + (preview ? ' arranging' : '')}
      onPointerMove={move}
      onPointerUp={(e) => end(e)}
      onPointerCancel={(e) => end(e, true)}
      onLostPointerCapture={(e) => end(e, true)}
      onClickCapture={(e) => {
        if (swallowClick.current && e.detail) {
          e.stopPropagation()
          e.preventDefault()
        }
        swallowClick.current = false
      }}
    >
      {sections.map((child) => {
        const name = child.props.name,
          active = preview?.dir && preview.name === name
        const rect = boxes?.[name]
        const z = active ? 10 : (shown.floats[name] ? 5 : 1) + shown.stack.indexOf(name)
        return (
          <div
            key={name}
            className={
              'pane' +
              (shown.floats[name] ? ' floating' : '') +
              (active ? ' moving' : '') +
              (folded[name] ? ' folded' : '')
            }
            style={
              rect ? { ...styleFor(rect), height: folded[name] ? 42 : rect.h, zIndex: z } : undefined
            }
            onPointerDownCapture={(e) => start(e, name)}
          >
            {child}
            {size &&
              !folded[name] &&
              ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'].map((dir) => (
                <div className={'resizeHandle ' + dir} key={dir} data-resize={dir} aria-hidden="true" />
              ))}
          </div>
        )
      })}
      {preview?.rect && (
        <div
          className={'snapGhost' + (preview.target ? ' joinGhost' : '')}
          style={styleFor(preview.rect)}
        >
          <span>{preview.label}</span>
        </div>
      )}
    </div>
  )
}
