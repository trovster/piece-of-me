import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ cut, gridFor, home, inside, polygon, trim }] } = await modules(['sim/Cut'])
after(() => server.close())
const ASPECTS = [0.5, 9 / 16, 2 / 3, 0.75, 1, 4 / 3, 1.5, 16 / 9, 2], LEVELS = [6, 20, 200]

test('the grid suits the photo', () => {
  assert.deepEqual(gridFor(6, 1.5), { cols: 3, rows: 2 })
  assert.deepEqual(gridFor(6, 0.75), { cols: 2, rows: 3 })
  assert.deepEqual(gridFor(20, 0.75), { cols: 4, rows: 5 })
  const count = (a) => { const { cols, rows } = gridFor(200, a); return cols * rows }
  assert.deepEqual([4 / 3, 0.75, 1.5, 1, 16 / 9].map(count), [192, 192, 204, 196, 209])
  for (let a = 0.5; a <= 2; a += 0.01) {
    const { cols, rows } = gridFor(200, a), stretch = (a * rows) / cols
    assert.ok(count(a) >= 190 && count(a) <= 210 && stretch > 0.92 && stretch < 1.08, `${a}: ${cols} x ${rows}`)
  }
})
test('long photos are trimmed around the middle', () => {
  assert.deepEqual(trim(4000, 1000), { x: 1000, y: 0, w: 2000, h: 1000 })
  assert.deepEqual(trim(1000, 3000), { x: 0, y: 500, w: 1000, h: 2000 })
  assert.deepEqual(trim(1200, 1600), { x: 0, y: 0, w: 1200, h: 1600 })
})

/** Splits an outline into its four sides, each as absolute points. */
function sides(c, i) {
  const { x, y } = home(c, i), path = c.outlines[i].map((v, k) => v + (k % 2 ? y : x)), out = []
  let at = 0
  const row = Math.floor(i / c.cols), col = i % c.cols
  for (const flat of [row === 0, col === c.cols - 1, row === c.rows - 1, col === 0]) { const n = flat ? 6 : 18; out.push(path.slice(at, at + n + 2)); at += n }
  assert.equal(at + 2, path.length)
  return out
}
const flip = (p) => { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o }
const close = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9)
const area = (p) => { let s = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return s / 2 }

test('neighbours share the same edge, and the pieces make the whole picture', () => {
  for (const level of LEVELS) for (const aspect of ASPECTS) {
    const c = cut(level * 7 + 1, level, aspect)
    assert.ok(Math.abs(c.w / c.h - aspect) < 1e-9)
    const all = c.outlines.map((_, i) => sides(c, i))
    all.forEach(([, right, bottom], i) => {
      if (i % c.cols < c.cols - 1) assert.ok(close(right, flip(all[i + 1][3])))
      if (i + c.cols < all.length) assert.ok(close(bottom, flip(all[i + c.cols][0])))
    })
    const total = c.outlines.reduce((s, o) => s + area(polygon(o, 12)), 0)
    assert.ok(Math.abs(total - c.w * c.h) < 1e-6, `${level} ${aspect}: ${total} of ${c.w * c.h}`)
  }
})
test('no edge crosses another', () => {
  const crosses = (p, q) => {
    for (let i = 2; i < p.length; i += 2) for (let j = 2; j < q.length; j += 2) {
      const [ax, ay, bx, by] = p.slice(i - 2, i + 2), [cx, cy, dx, dy] = q.slice(j - 2, j + 2)
      const side = (x1, y1, x2, y2, x, y) => (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)
      if (side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < -1e-12 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < -1e-12) return true
    }
    return false
  }
  for (let seed = 1; seed <= 12; seed++) for (const aspect of [0.5, 1, 1.6]) {
    const level = LEVELS[seed % 3], c = cut(seed, level, aspect)
    c.outlines.forEach((_, i) => {
      const four = sides(c, i).map((s) => polygon(s))
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert.ok(!crosses(four[a], four[b]), `seed ${seed}, piece ${i}`)
    })
  }
})
test('the seed decides the cut', () => {
  assert.deepEqual(cut(5, 20, 0.75), cut(5, 20, 0.75))
  assert.notDeepEqual(cut(5, 20, 0.75).outlines, cut(6, 20, 0.75).outlines)
  const c = cut(5, 20, 0.75)
  for (const o of c.outlines) assert.ok(inside(polygon(o), 0, 0) && !inside(polygon(o), 0.9, 0.9))
})
test('the samples hold a picture and nothing else, so not where it was taken', () => {
  for (const name of readdirSync('public/assets/samples')) {
    const file = readFileSync(`public/assets/samples/${name}`), found = []
    for (let at = 12; at < file.length; at += 8 + file.readUInt32LE(at + 4) + (file.readUInt32LE(at + 4) & 1)) found.push(file.toString('latin1', at, at + 4))
    assert.deepEqual(found, ['VP8 '], name)
  }
})
