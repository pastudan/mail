import test from 'node:test'
import assert from 'node:assert/strict'
import { formattedMail } from '../server/html.js'
import { darkTree, luminance } from '../src/darkMail.js'

const channels = (css) => css.match(/\d+/g).map(Number)
function contrast({ backgroundColor, color }) {
  return (luminance(channels(color)) + 0.05) / (luminance(channels(backgroundColor)) + 0.05)
}

test('dark reading preserves filtered markup, original colors, links and quotes', () => {
  const { root } = formattedMail(`<body bgcolor="#fff" style="color:#000">
    <table width="560"><tr><td colspan="2" style="padding:16px"><a href="https://example.org">Read</a></td></tr></table>
    <div class="gmail_quote">Earlier reply</div><img alt="Description" src="https://blocked.example">
    <script>blocked</script></body>`)
  const before = structuredClone(root)
  const dark = darkTree(root)
  assert.deepEqual(root, before)
  assert.deepEqual(channels(dark.style.backgroundColor), [31, 31, 34])
  assert.ok(contrast(dark.style) > 10)
  const data = JSON.stringify(dark)
  assert.match(data, /"width":"560px"/)
  assert.match(data, /"padding":"16px"/)
  assert.match(data, /"colspan":2/)
  assert.match(data, /"quote":true/)
  assert.match(data, /"href":"https:\/\/example.org\/"/)
  assert.match(data, /Description/)
  assert.doesNotMatch(data, /blocked/)
})

test('nested fills recheck inherited ink, even through translucent and already dark panels', () => {
  const { root } = formattedMail(
    '<div style="background:#101020;color:#eee"><p style="background:#f806"><b style="background:#fffc">Order</b></p><mark>due</mark></div>',
  )
  const panel = darkTree(root).children[0]
  assert.deepEqual(channels(panel.style.backgroundColor), [16, 16, 32])
  assert.deepEqual(channels(panel.style.color), [238, 238, 238])
  for (const item of [panel, ...panel.children, panel.children[0].children[0]]) {
    assert.ok(contrast(item.style) >= 4.5)
  }
})
test('keeps transparent padding hidden but recovers light text where an image was blocked', () => {
  const { root } = formattedMail(
    '<div style="background:url(https://blocked.example);color:#fff">Order status</div><span style="color:#0000">Padding</span>',
  )
  const [heading, padding] = darkTree(root).children
  assert.equal(heading.style.color, 'rgb(255,255,255)')
  assert.equal(padding.style.color, 'transparent')
})
test('tinted backgrounds retain their hue and readable text across the color range', () => {
  for (let r = 0; r <= 255; r += 17)
    for (let g = 0; g <= 255; g += 17)
      for (let b = 0; b <= 255; b += 17) {
        const backgroundColor = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
        const { style } = darkTree({
          tag: 'span',
          style: { backgroundColor, color: '#1336af' },
          children: ['Text'],
        })
        const [red, green, blue] = channels(style.backgroundColor)
        assert.ok(luminance([red, green, blue]) < 0.16, backgroundColor)
        assert.ok(contrast(style) >= 4.5, backgroundColor)
        if (r > g + 30 && r > b + 30) assert.ok(red > green && red > blue)
      }
})
