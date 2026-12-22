import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ Hand, heft }] } = await modules(['sim/Weight'])
after(() => server.close())
const run = (hand, seconds, to) => { for (let t = 0; t < seconds; t += 1 / 60) hand.step(1 / 60, ...to(t)) }
const LEVELS = [6, 20, 200]

test('a held piece trails, then catches up with a still finger', () => {
  const lag = LEVELS.map((level) => {
    const hand = new Hand({ x: 0, y: 0, a: 0 }, 0.3, 0.2, heft(level))
    run(hand, 0.5, (t) => [0.3 + 6 * (t + 1 / 60), 0.2])
    const behind = 0.3 + 3 + 6 / 60 - hand.x
    run(hand, 0.3, () => [4, 0.2])
    assert.ok(Math.abs(hand.x - 4) < 0.02, `${level}: ${hand.x}`)
    return behind / 6
  })
  assert.ok(lag[0] > lag[1] && lag[1] > lag[2] && lag[2] > 0.02 && lag[0] < 0.11, String(lag))
})
test('it swings when pulled by one side, up to 8 degrees, and settles back', () => {
  for (const a of [0, 1.2]) {
    const hand = new Hand({ x: 0, y: 0, a }, 0, -0.45, heft(6))
    let most = 0
    run(hand, 0.6, (t) => { most = Math.max(most, Math.abs(hand.look.a - a)); return [12 * t, -0.45] })
    assert.ok(most > 0.06 && most < 0.19, String(most))
    run(hand, 1.2, () => [7, -0.45])
    assert.ok(Math.abs(hand.look.a - a) < 0.004, String(hand.look.a - a))
    assert.equal(hand.a, a, 'its own angle never changes')
  }
})
test('a slide is at most half a piece, and a careful drop does not slide', () => {
  for (const level of LEVELS) {
    const fast = new Hand({ x: 0, y: 0, a: 0 }, 0, 0, heft(level)), slow = new Hand({ x: 0, y: 0, a: 0 }, 0, 0, heft(level))
    run(fast, 0.3, (t) => [40 * t, 0]); run(slow, 0.3, (t) => [0.5 * t, 0])
    const far = fast.slide(100)
    assert.ok(far.x > 0.3 && far.x <= 0.5 && Math.abs(far.y) < 1e-9, String(far.x))
    assert.deepEqual(slow.slide(100), { x: 0, y: 0 })
  }
})
test('with reduced motion it follows exactly', () => {
  const hand = new Hand({ x: 1, y: 1, a: 0.5 }, 1.2, 1, 1, true)
  hand.step(1 / 60, 3, 4)
  const { x, y, a } = hand.look
  assert.ok(Math.abs(x - 2.8) < 1e-9 && Math.abs(y - 4) < 1e-9 && a === 0.5)
  assert.deepEqual(hand.slide(100), { x: 0, y: 0 })
})
