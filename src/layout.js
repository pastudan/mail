export const names = ['Humans', 'Marketing', 'Updates']
export const edges = ['left', 'right', 'top', 'bottom']
export const zones = [
  'top left',
  'top',
  'top right',
  'left',
  'right',
  'bottom left',
  'bottom',
  'bottom right',
]
export const initialLayout = { side: 'top', order: names, x: 0.53, y: 0.36, floats: {}, stack: names }
export const joinedLayout = { ...initialLayout, group: ['Humans', 'Updates'], y: 0.58 }
export const gap = 12
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const validOrder = (a) => Array.isArray(a) && a.length === 3 && names.every((n) => a.includes(n))
export function readLayout(raw) {
  try {
    const l = JSON.parse(raw)
    if (
      !edges.includes(l.side) ||
      !validOrder(l.order) ||
      !validOrder(l.stack) ||
      ![l.x, l.y].every(Number.isFinite)
    )
      return initialLayout
    // Upgrade the previous fixed Humans + Updates layout.
    if (l.joined) {
      l.group = joinedLayout.group
      delete l.joined
    }
    if (
      l.group !== undefined &&
      (!Array.isArray(l.group) ||
        l.group.length < 2 ||
        new Set(l.group).size !== l.group.length ||
        l.group.some((n) => !names.includes(n)))
    )
      return initialLayout
    for (const [name, r] of Object.entries(l.floats)) {
      if (
        !names.includes(name) ||
        l.group?.slice(1).includes(name) ||
        !['x', 'y', 'w', 'h'].every((k) => Number.isFinite(r[k]))
      )
        return initialLayout
    }
    return l
  } catch {
    return initialLayout
  }
}
// With three sections there can be at most one shared panel. Its first
// section owns the tile. Pulling that section out promotes the next one.
export function separate(layout, name) {
  const { group, ...base } = layout
  if (!group?.includes(name)) return layout
  const rest = group.filter((n) => n !== name)
  if (rest.length > 1) base.group = rest
  if (group[0] === name) {
    const replacement = rest[0]
    const swap = (n) => (n === name ? replacement : n === replacement ? name : n)
    base.order = layout.order.map(swap)
    base.stack = layout.stack.map(swap)
    if (layout.floats[name]) {
      const { [name]: box, ...others } = layout.floats
      base.floats = { ...others, [replacement]: box }
    }
  }
  return base
}
export function joinBelow(layout, name, target) {
  if (name === target || !names.includes(name) || !names.includes(target)) return layout
  const base = separate(layout, name)
  const group = base.group?.includes(target) ? [...base.group] : [target]
  group.splice(group.indexOf(target) + 1, 0, name)
  const floats = { ...base.floats }
  delete floats[name]
  // A single combined panel should occupy the whole workspace.
  return bringForward({ ...base, group, floats: group.length === names.length ? {} : floats }, group[0])
}
export function dropZone(layout, x, y, size) {
  const zone = targetAt(x, y, size)
  if (layout.group && zone?.includes(' ')) {
    return Math.min(x, size.w - x) < Math.min(y, size.h - y) ? zone.split(' ')[1] : zone.split(' ')[0]
  }
  return zone
}
export function targetAt(x, y, { w, h }) {
  const edge = Math.min(44, h / 6)
  const nearX = x < edge || x > w - edge,
    nearY = y < edge || y > h - edge
  if (!nearX && !nearY) return null
  const v = y < h / 2 ? 'top' : 'bottom',
    s = x < w / 2 ? 'left' : 'right'
  if (
    (nearX && Math.min(y, h - y) < Math.min(100, h * 0.24)) ||
    (nearY && Math.min(x, w - x) < Math.min(125, w * 0.2))
  )
    return v + ' ' + s
  return nearX ? s : v
}
export function snap(layout, name, target) {
  const other = layout.order.filter((n) => n !== name)
  const [v, s] = target.split(' ')
  let order = [name, ...other],
    side = v
  if (s && !layout.group) {
    // Keep the previous large panel full-height when placing a smaller panel in a corner.
    side = s === 'left' ? 'right' : 'left'
    order = v === 'top' ? [other[0], name, other[1]] : [other[0], other[1], name]
  }
  return {
    ...(layout.group ? { group: layout.group } : {}),
    side,
    order,
    x: 0.5,
    y: 0.5,
    floats: {},
    stack: [...other, name],
  }
}
const wide = (side) => side === 'top' || side === 'bottom'
export function limits({ w, h }) {
  return { minW: Math.min(308, (w - gap) / 2), minH: Math.min(124, (h - gap) / 2) }
}
function constrain(r, size) {
  const { w, h } = size,
    { minW, minH } = limits(size)
  const width = clamp(r.w, minW, w),
    height = clamp(r.h, minH, h)
  return { x: clamp(r.x, 0, w - width), y: clamp(r.y, 0, h - height), w: width, h: height }
}
export function panels(layout, size, folded = {}) {
  const { w, h } = size,
    { minW, minH } = limits(size)
  const {
    side,
    order: [a, b, c],
    floats,
  } = layout
  const horizontal = wide(side)
  let x = clamp(Math.round(layout.x * w), minW + gap / 2, w - minW - gap / 2)
  let y = clamp(Math.round(layout.y * h), minH + gap / 2, h - minH - gap / 2)
  const free = Object.keys(floats)
  const nested = layout.group?.slice(1) || []
  const docked = layout.order.filter((n) => !floats[n] && !nested.includes(n))
  const column = layout.group
    ? horizontal
    : free.length === 1 && (horizontal ? free[0] !== a : free[0] === a)
  const reversed = (layout.group || free[0] !== a) && (side === 'bottom' || side === 'right')
  if (!free.length && horizontal && folded[a]) y = side === 'top' ? 42 + gap / 2 : h - 42 - gap / 2
  if ((!free.length && !horizontal) || column) {
    const [first, last] = column ? (reversed ? [...docked].reverse() : docked) : [b, c]
    if (folded[first]) y = 42 + gap / 2
    else if (folded[last]) y = h - 42 - gap / 2
  }
  const full = { x: 0, y: 0, w, h }
  const left = { x: 0, w: x - gap / 2 },
    right = { x: x + gap / 2, w: w - x - gap / 2 }
  const top = { y: 0, h: y - gap / 2 },
    bottom = { y: y + gap / 2, h: h - y - gap / 2 }
  const [first, second] = horizontal ? [top, bottom] : [left, right]
  const [main, rest] = side === 'left' || side === 'top' ? [first, second] : [second, first]
  const rects = {
    [a]: { ...full, ...main },
    [b]: { ...rest, ...(horizontal ? left : top) },
    [c]: { ...rest, ...(horizontal ? right : bottom) },
  }
  // The remaining docked windows keep filling the inbox when one floats.
  for (const n of nested) delete rects[n]
  if (docked.length === 2) {
    const [one, two] = docked
    const pair = column ? [top, bottom] : [left, right]
    rects[one] = { ...full, ...pair[reversed ? 1 : 0] }
    rects[two] = { ...full, ...pair[reversed ? 0 : 1] }
  }
  if (docked.length === 1) rects[docked[0]] = full
  for (const name of free) {
    const r = floats[name]
    rects[name] = constrain({ x: r.x * w, y: r.y * h, w: r.w * w, h: r.h * h }, size)
  }
  return rects
}
export function bringForward(layout, name) {
  if (layout.stack.at(-1) === name) return layout
  return { ...layout, stack: [...layout.stack.filter((n) => n !== name), name] }
}
export function floating(layout, name, r, size) {
  const box = constrain(r, size)
  return {
    ...bringForward(layout, name),
    floats: {
      ...layout.floats,
      [name]: {
        x: box.x / size.w,
        y: box.y / size.h,
        w: box.w / size.w,
        h: box.h / size.h,
      },
    },
  }
}
export function resize(layout, name, r, dir, dx, dy, size) {
  const { w, h } = size,
    { minW, minH } = limits(size)
  const west = dir.includes('w'),
    east = dir.includes('e'),
    north = dir.includes('n'),
    south = dir.includes('s')
  const sharedX = (west && r.x > 0) || (east && r.x + r.w < w)
  const sharedY = (north && r.y > 0) || (south && r.y + r.h < h)
  if (!layout.floats[name] && (sharedX || sharedY)) {
    const x = (west ? r.x - gap / 2 : r.x + r.w + gap / 2) + dx
    const y = (north ? r.y - gap / 2 : r.y + r.h + gap / 2) + dy
    return {
      ...layout,
      x: sharedX ? clamp(x, minW + gap / 2, w - minW - gap / 2) / w : layout.x,
      y: sharedY ? clamp(y, minH + gap / 2, h - minH - gap / 2) / h : layout.y,
    }
  }
  const left = west ? clamp(r.x + dx, 0, r.x + r.w - minW) : r.x
  const top = north ? clamp(r.y + dy, 0, r.y + r.h - minH) : r.y
  const right = east ? clamp(r.x + r.w + dx, r.x + minW, w) : r.x + r.w
  const bottom = south ? clamp(r.y + r.h + dy, r.y + minH, h) : r.y + r.h
  return floating(layout, name, { x: left, y: top, w: right - left, h: bottom - top }, size)
}
