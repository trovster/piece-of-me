import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ cut, home, polygon }, T] } = await modules(['sim/Cut', 'sim/Table'])
after(() => server.close())
const { clicks, deal, keepOn, lift, pick, pile, place, quarter, wrap } = T
const SCREENS = [393 / 700, 734 / 372, 820 / 1100, 1180 / 760, 1440 / 840], ASPECTS = [0.5, 0.75, 1, 1.5, 2]
/** A piece's outline where it lies. */
const lying = (points, p) => points.map((_, k) => {
  const x = points[k & ~1] * (p.up ? 1 : -1), y = points[k | 1], c = Math.cos(p.a), s = Math.sin(p.a)
  return k % 2 ? p.y + x * s + y * c : p.x + x * c - y * s
})
const range = (list, odd) => { const v = list.filter((_, i) => i % 2 === odd); return [Math.min(...v), Math.max(...v)] }

for (const level of [6, 20, 200]) for (const mode of ['easy', 'medium', 'hard']) {
  test(`the deal: ${level}, ${mode}`, () => {
    for (const shape of SCREENS) for (const aspect of level === 200 ? [0.75, 1.5] : ASPECTS) {
      const seed = Math.round(shape * 1000 + aspect * 10), c = cut(seed, level, aspect), z = deal(c, level, mode, seed, aspect, shape), n = c.outlines.length
      const what = `screen ${shape.toFixed(2)}, photo ${aspect}`
      assert.ok(Math.abs(z.w / z.h - shape) < 1e-9, what)
      assert.deepEqual([...z.loose].sort((a, b) => a - b), z.pieces.map((_, i) => i))
      const at = z.pieces.map((p, i) => lying(polygon(c.outlines[i]), p))
      for (const p of at) {
        const [l, r] = range(p, 0), [t, b] = range(p, 1), e = 1e-6
        assert.ok(l > -z.w / 2 - e && r < z.w / 2 + e && t > -z.h / 2 - e && b < z.h / 2 + e, `on the table: ${what}`)
        assert.ok(r < -c.w / 2 + e || l > c.w / 2 - e || b < -c.h / 2 + e || t > c.h / 2 - e, `off the board: ${what}`)
      }
      const { shows, touches } = pile(c, z.pieces, z.loose), messy = z.loose.filter(touches).length / n
      const down = z.pieces.filter((p) => !p.up).length, least = Math.min(...z.loose.map(shows))
      if (mode === 'easy') { assert.equal(messy, 0, what); assert.equal(down, 0) }
      else { assert.ok(messy >= 0.3, `overlapping ${messy}: ${what}`); assert.equal(down, Math.round(n / 3)) }
      assert.ok(least >= 1 / 3, `least shown ${least}: ${what}`)
      if (mode === 'hard') assert.ok(new Set(z.pieces.map((p) => p.a.toFixed(3))).size > n * 0.8)
      else assert.ok(z.pieces.every((p) => p.a === 0))
    }
  })
}
test('a piece clicks in only when it is close, face up and upright', () => {
  const c = cut(3, 20, 0.75), z = deal(c, 20, 'hard', 3, 0.75, 1), i = 7, to = home(c, i)
  const at = (dx, a = 0, up = true, px = 100) => { Object.assign(z.pieces[i], { x: to.x + dx, y: to.y, a, up }); return clicks(z, c, i, px) }
  assert.ok(at(0.115) && !at(0.125))
  assert.ok(at(0, 0.17) && at(0, -0.17) && !at(0, 0.18))
  assert.ok(!at(0, 0, false), 'face down')
  assert.ok(!at(0, Math.PI / 2) && !at(0, Math.PI), 'turned')
  assert.ok(!at(c.pw), 'in the next place along')
  assert.ok(at(0.25, 0, true, 22) && !at(0.3, 0, true, 22), 'six pixels when the pieces are tiny')
  assert.ok(!at(0.34, 0, true, 5), 'but never more than a third of a piece')
})
test('four quarter turns at most put any piece upright', () => {
  for (let a = -3.1; a < 3.2; a += 0.05) {
    let b = a, turns = 0
    while (Math.abs(wrap(b)) > 1e-9) { b = quarter(b); turns++ }
    assert.ok(turns <= 4, `${a} took ${turns}`)
  }
  assert.ok(Math.abs(quarter(0) - Math.PI / 2) < 1e-9)
})
test('you take the top piece under your finger, or the nearest', () => {
  const c = cut(3, 20, 0.75), z = deal(c, 20, 'medium', 3, 0.75, 1), points = c.outlines.map((o) => polygon(o)), [a, b] = z.loose
  Object.assign(z.pieces[a], { x: 50, y: 0 }); Object.assign(z.pieces[b], { x: 50.3, y: 0 })
  assert.equal(pick(z, points, 50.1, 0, 0), b)
  lift(z.loose, a)
  assert.equal(pick(z, points, 50.1, 0, 0), a)
  assert.equal(pick(z, points, 49.1, 0, 0), -1)
  assert.equal(pick(z, points, 49.1, 0, 0.5), a)
})
test('a whole game, played by a bot', () => {
  for (const level of [6, 20, 200]) {
    const c = cut(9, level, 1.5), z = deal(c, level, 'hard', 9, 1.5, 0.6), n = c.outlines.length
    let clicked = 0
    for (let i = 0; i < n; i++) {
      const p = z.pieces[i]
      assert.ok(z.loose.includes(i))
      if (!p.up) p.up = true
      while (Math.abs(wrap(p.a)) > 0.01) p.a = quarter(p.a)
      Object.assign(p, keepOn(z, home(c, i).x + 0.05, home(c, i).y - 0.05))
      if (clicks(z, c, i, 60)) { place(z, c, i); clicked++ }
    }
    assert.equal(clicked, n); assert.equal(z.loose.length, 0)
  }
})
