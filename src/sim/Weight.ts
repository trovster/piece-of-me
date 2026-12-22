import type { Level } from './Cut.ts'

/** How heavy the pieces feel, from 0 (one of 200) to 1 (one of 6). */
export const heft = (level: Level) => (level === 6 ? 1 : level === 20 ? 0.55 : 0)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const STEP = 1 / 240, LEAN = (8 * Math.PI) / 180

/** A piece in your hand. It hangs from the point you hold, trails behind your finger and swings as it goes. */
export class Hand {
  /** Where it is held: on the table, and on the piece as it lies when upright. */
  x: number
  y: number
  private gx: number
  private gy: number
  private vx = 0
  private vy = 0
  private swing = 0
  private spin = 0
  private rest = 0
  /** How far it is lifted, 0 to 1. */
  z = 0

  /** The piece's own angle, without the swing. */
  a: number
  private weight: number
  private calm: boolean

  constructor(piece: { x: number; y: number; a: number }, x: number, y: number, weight: number, calm = false) {
    const { a } = piece
    this.x = x; this.y = y; this.a = a; this.weight = weight; this.calm = calm
    const c = Math.cos(a), s = Math.sin(a), dx = x - piece.x, dy = y - piece.y
    this.gx = dx * c + dy * s; this.gy = dy * c - dx * s
  }
  /** Moves towards a finger at x, y. */
  step(dt: number, x: number, y: number) {
    this.z = Math.min(1, this.z + dt / mix(0.09, 0.15, this.weight))
    if (this.calm) { this.x = x; this.y = y; return }
    // A critically damped spring trails a steady finger by 2 / pull seconds.
    const pull = 2 / mix(0.04, 0.085, this.weight)
    for (this.rest += Math.min(dt, 0.1); this.rest >= STEP; this.rest -= STEP) {
      this.vx += (pull * pull * (x - this.x) - 2 * pull * this.vx) * STEP
      this.vy += (pull * pull * (y - this.y) - 2 * pull * this.vy) * STEP
      this.x += this.vx * STEP; this.y += this.vy * STEP
      // Being pulled along by one side turns it. It hangs back to its own angle once you stop.
      const c = Math.cos(this.a), s = Math.sin(this.a), gx = this.gx * c - this.gy * s, gy = this.gx * s + this.gy * c
      const lean = LEAN * Math.tanh((gx * this.vy - gy * this.vx) * mix(0.1, 0.35, this.weight))
      this.spin += (260 * (lean - this.swing) - 19 * this.spin) * STEP
      this.swing += this.spin * STEP
    }
  }
  /** Where the piece itself is. */
  get look() {
    const a = this.a + this.swing, c = Math.cos(a), s = Math.sin(a)
    return { x: this.x - this.gx * c + this.gy * s, y: this.y - this.gx * s - this.gy * c, a, z: this.z }
  }
  /** Where it would lie if you put it straight down, without the swing. */
  get under() {
    const c = Math.cos(this.a), s = Math.sin(this.a)
    return { x: this.x - this.gx * c + this.gy * s, y: this.y - this.gx * s - this.gy * c }
  }
  /** How far it slides if you let go now. `px` is a piece's width on the screen: a slow, careful hand doesn't slide it at all. */
  slide(px: number) {
    const speed = Math.hypot(this.vx, this.vy), far = Math.min(0.5, Math.max(0, speed * px - 90) / 1800)
    return this.calm || !far ? { x: 0, y: 0 } : { x: (this.vx / speed) * far, y: (this.vy / speed) * far }
  }
}
