// Only work on the renderer's allowlisted tree. No message HTML, CSS rules or
// resources are loaded to resolve colors. The canvas is just a CSS color parser.
let ctx
function parseColor(value) {
  if (!value || /^(inherit|initial|unset|revert|currentcolor)$/i.test(value)) return null
  if (!value.startsWith('#')) {
    if (!CSS.supports('color', value)) return null
    ctx ??= document.createElement('canvas').getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = value
    value = ctx.fillStyle
    if (value.startsWith('rgba(')) return value.slice(5, -1).split(',').map(Number)
  }
  if (!/^#[a-f0-9]+$/i.test(value)) return null
  const hex = value.slice(1)
  if (![3, 4, 6, 8].includes(hex.length)) return null
  const digits = hex.length < 5 ? [...hex].map((c) => c + c).join('') : hex
  const [r, g, b, a = 255] = digits.match(/../g).map((c) => parseInt(c, 16))
  return [r, g, b, a / 255]
}

const page = [31, 31, 34]
const ink = [230, 230, 234]
const link = [137, 187, 255]
const highlight = [100, 79, 18]
const css = (rgb) => 'rgb(' + rgb.join(',') + ')'
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const linear = Array.from({ length: 256 }, (_, i) => {
  const x = i / 255
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
})
export const luminance = ([r, g, b]) => 0.2126 * linear[r] + 0.7152 * linear[g] + 0.0722 * linear[b]

function surface(rgb) {
  if (luminance(rgb) <= 0.14) return rgb
  // Lower the neutral component of pale fills, retaining their tint. White
  // maps to the page itself, while gray dividers still stand out.
  const min = Math.min(...rgb)
  const shade = 31 + Math.round(38 * (1 - min / 255))
  const tinted = rgb.map((v, i) => shade + (i === 2 ? 3 : 0) + Math.round((v - min) * 0.68))
  const scale = Math.min(1, Math.sqrt(0.13 / luminance(tinted)))
  return tinted.map((v) => Math.round(v * scale))
}

function readable(rgb, bg) {
  const required = (luminance(bg) + 0.05) * 4.5 - 0.05
  if (luminance(rgb) >= required) return rgb
  // Keep some hierarchy between near-black body copy and muted captions.
  const strength = Math.max(...rgb)
  const target = Math.max(required, 0.37 + 0.42 * Math.max(0, 1 - strength / 145))
  let lo = 0,
    hi = 1
  for (let i = 0; i < 9; i++) {
    const t = (lo + hi) / 2
    if (luminance(mix(rgb, [255, 255, 255], t)) < target) lo = t
    else hi = t
  }
  return mix(rgb, [255, 255, 255], hi)
}

export function darkTree(root) {
  const colors = new Map()
  function color(value) {
    if (!colors.has(value)) colors.set(value, parseColor(value))
    return colors.get(value)
  }
  function visit(node, parentBg, parentInk) {
    if (typeof node === 'string') return node
    const style = { ...node.style }
    const fill = color(style.backgroundColor)
    const text = color(style.color)
    const bg = fill?.[3]
      ? mix(parentBg, surface(fill.slice(0, 3)), fill[3])
      : node.tag === 'mark'
        ? highlight
        : parentBg
    // The sender's stylesheet or background image may have been removed.
    // A same-color pair alone is not evidence that text should be invisible.
    let fg = node.href ? link : parentInk
    if (text) fg = text[3] ? mix(bg, text, text[3]) : null
    if (bg !== parentBg) style.backgroundColor = css(bg)
    else delete style.backgroundColor
    if (fg !== parentInk || bg !== parentBg || style.color)
      style.color = fg ? css(readable(fg, bg)) : 'transparent'
    return { ...node, style, children: node.children.map((child) => visit(child, bg, fg)) }
  }
  return visit(root, page, ink)
}
