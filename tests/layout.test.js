import test from 'node:test'
import assert from 'node:assert/strict'
import {
  names,
  zones,
  initialLayout,
  readLayout,
  panels,
  targetAt,
  snap,
  resize,
  floating,
  bringForward,
  gap,
} from '../src/layout.js'
const size = { w: 1200, h: 720 }
function checkTiles(layout, size) {
  const boxes = Object.values(panels(layout, size))
  assert.equal(boxes.length, 3)
  for (const r of boxes) {
    assert.ok(r.w >= 308 && r.h >= 124 && r.x >= 0 && r.y >= 0)
    assert.ok(r.x + r.w <= size.w && r.y + r.h <= size.h)
    for (const other of boxes) {
      if (other === r) continue
      assert.ok(
        other.x >= r.x + r.w + gap ||
          other.y >= r.y + r.h + gap ||
          r.x >= other.x + other.w + gap ||
          r.y >= other.y + other.h + gap,
      )
    }
  }
}
test('snap targets prefer corners and leave the interior free', () => {
  const points = [
    [5, 5],
    [600, 4],
    [1198, 16],
    [10, 380],
    [1200, 390],
    [80, 720],
    [600, 722],
    [1200, 662],
  ]
  assert.deepEqual(
    points.map(([x, y]) => targetAt(x, y, size)),
    zones,
  )
  assert.equal(targetAt(300, 400, size), null)
})
test('each panel can take each edge and corner without overlap', () => {
  let layout = initialLayout
  for (const name of names)
    for (const zone of zones) {
      layout = snap(layout, name, zone)
      for (const viewport of [size, { w: 640, h: 285 }, { w: 961, h: 556 }]) {
        checkTiles(layout, viewport)
        const { w, h } = viewport,
          r = panels(layout, viewport)[name]
        if (zone.includes('left')) assert.equal(r.x, 0)
        if (zone.includes('right')) assert.equal(r.x + r.w, w)
        if (zone.includes('top')) assert.equal(r.y, 0)
        if (zone.includes('bottom')) assert.equal(r.y + r.h, h)
        assert.equal(r.w === w, ['top', 'bottom'].includes(zone))
        assert.equal(r.h === h, ['left', 'right'].includes(zone))
      }
    }
})
test('shared edges and corners resize both neighbors and enforce minimums', () => {
  const { Marketing: r } = panels(initialLayout, size)
  const moved = resize(initialLayout, 'Marketing', r, 'ne', 75, 35, size)
  const boxes = panels(moved, size)
  assert.equal(boxes.Marketing.w, r.w + 75)
  assert.equal(boxes.Updates.x, r.x + r.w + gap + 75)
  assert.equal(boxes.Humans.h, r.y - gap + 35)
  assert.deepEqual(moved.floats, {})
  for (const dx of [-2000, 2000])
    for (const dy of [-900, 900])
      checkTiles(resize(initialLayout, 'Marketing', r, 'ne', dx, dy, size), size)
})
test('floating windows stay reachable, can be raised and can return to tiles', () => {
  const layout = snap(initialLayout, 'Marketing', 'right')
  let state = floating(layout, 'Marketing', { x: 2000, y: -10, w: 460, h: 365 }, size)
  const boxes = panels(state, size)
  assert.equal(boxes.Humans.w, size.w)
  assert.equal(boxes.Updates.w, size.w)
  assert.equal(boxes.Marketing.y, 0)
  assert.equal(boxes.Marketing.x + boxes.Marketing.w, size.w)
  state = resize(state, 'Marketing', boxes.Marketing, 'sw', -150, 123, size)
  assert.equal(panels(state, size).Marketing.w, 610)
  state = floating(state, 'Updates', { x: 310, y: 220, w: 330, h: 350 }, size)
  state = bringForward(state, 'Marketing')
  assert.equal(state.stack.at(-1), 'Marketing')
  assert.deepEqual(readLayout(JSON.stringify(state)), state)
  const redocked = snap(state, 'Updates', 'top right')
  assert.deepEqual(redocked.floats, {})
  checkTiles(redocked, size)
})
test('invalid saved layouts safely fall back to the default inbox', () => {
  for (const item of [
    null,
    {},
    { ...initialLayout, order: ['Humans', 'Updates', 'Humans'] },
    { ...initialLayout, floats: { Updates: { x: 35 } } },
    { ...initialLayout, x: null },
  ]) {
    assert.deepEqual(readLayout(JSON.stringify(item)), initialLayout)
  }
  assert.deepEqual(readLayout('{'), initialLayout)
})

test('joined Updates shares the Humans panel, with two resizable tiles and a separate saved layout', async () => {
  const { joinedLayout, edges } = await import('../src/layout.js')
  assert.deepEqual(readLayout(JSON.stringify(joinedLayout)), joinedLayout)
  for (const side of edges)
    for (const name of ['Humans', 'Marketing']) {
      const layout = snap(joinedLayout, name, side)
      const tiles = panels(layout, size)
      assert.equal(tiles.Updates, undefined)
      const r = tiles[name]
      const horizontal = ['top', 'bottom'].includes(side)
      assert.equal(horizontal ? r.w : r.h, horizontal ? size.w : size.h)
      assert.equal(
        side === 'top'
          ? r.y
          : side === 'left'
            ? r.x
            : side === 'right'
              ? size.w - r.x - r.w
              : size.h - r.y - r.h,
        0,
      )
      const other = name === 'Humans' ? 'Marketing' : 'Humans'
      const free = panels(floating(layout, name, r, size), size)
      assert.deepEqual(free[other], { x: 0, y: 0, ...size })
    }
  const r = panels(joinedLayout, size).Humans
  const changed = panels(resize(joinedLayout, 'Humans', r, 's', 0, 25, size), size)
  assert.equal(changed.Humans.h, r.h + 25)
  assert.equal(changed.Marketing.y, r.h + 25 + gap)
})

test('any section can join another, make a stack of three, then pull back out', async () => {
  const { joinBelow, separate, dropZone } = await import('../src/layout.js')
  for (const first of names)
    for (const second of names.filter((n) => n !== first)) {
      const third = names.find((n) => n !== first && n !== second)
      const pair = joinBelow(initialLayout, second, first)
      assert.deepEqual(pair.group, [first, second])
      assert.deepEqual(Object.keys(panels(pair, size)).sort(), [first, third].sort())
      assert.equal(panels(pair, size)[first].w, size.w)
      for (const target of [first, second]) {
        const all = joinBelow(pair, third, target)
        assert.deepEqual(all.group, target === first ? [first, third, second] : [first, second, third])
        assert.deepEqual(panels(all, size), { [first]: { x: 0, y: 0, ...size } })
        assert.deepEqual(readLayout(JSON.stringify(all)), all)
        for (const name of names) {
          const split = separate(all, name)
          assert.deepEqual(
            split.group,
            all.group.filter((n) => n !== name),
          )
          assert.equal(dropZone(split, 0, 30, size), 'left')
          const tiles = panels(snap(split, name, 'left'), size)
          assert.equal(tiles[name].x, 0)
          assert.equal(tiles[split.group[0]].x, tiles[name].w + gap)
          const detached = separate(split, split.group[1])
          assert.equal(dropZone(detached, 0, 30, size), 'top left')
          checkTiles(snap(detached, name, 'top left'), size)
        }
      }
    }
})
test('nested sections can be reordered, including the first in a floating group', async () => {
  const { joinBelow, separate, joinedLayout } = await import('../src/layout.js')
  const tile = { x: 130, y: 50, w: 480, h: 300 }
  const pair = floating(joinedLayout, 'Humans', tile, size)
  const reversed = joinBelow(pair, 'Humans', 'Updates')
  assert.deepEqual(reversed.group, ['Updates', 'Humans'])
  assert.deepEqual(reversed.floats.Updates, pair.floats.Humans)
  assert.equal(reversed.floats.Humans, undefined)
  assert.deepEqual(readLayout(JSON.stringify(reversed)), reversed)
  const ungrouped = separate(reversed, 'Updates')
  assert.equal(ungrouped.group, undefined)
  assert.deepEqual(ungrouped.floats.Humans, pair.floats.Humans)
})
test('existing arrangements migrate and malformed stacks fall back safely', async () => {
  const { joinedLayout } = await import('../src/layout.js')
  assert.deepEqual(readLayout(JSON.stringify({ ...initialLayout, y: 0.58, joined: true })), joinedLayout)
  for (const group of [[], ['Humans'], ['Updates', 'Updates'], ['Humans', 'Spam'], false]) {
    assert.deepEqual(readLayout(JSON.stringify({ ...initialLayout, group })), initialLayout)
  }
})
