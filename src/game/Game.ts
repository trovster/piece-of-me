import type { Haptics } from '../Haptics.ts'
import { cut as cutUp, home } from '../sim/Cut.ts'
import type { Cut } from '../sim/Cut.ts'
import { clicks, keepOn, lift, pick, place, quarter, wrap } from '../sim/Table.ts'
import type { Puzzle } from '../sim/Table.ts'
import { Hand, heft } from '../sim/Weight.ts'
import { Pieces, canvas, grain } from './Pieces.ts'
import type { Look } from './Pieces.ts'
import type { Sound } from './Sound.ts'

export const FELT = '#5b3a52'
/** Vibration: milliseconds on, off, on… */
const FEEL = { lift: [10], turn: [15], click: [20], finish: [30, 60, 30, 60, 90] }
interface Move { from: Look; to: Look; t: number; dur: number; /** How long it takes to land, if not all of `dur`. */ fall?: number; /** How high it hops on the way. */ hop: number; done?: () => void; land?: () => void }
interface View { scale: number; x: number; y: number }
interface Hooks {
  /** Something was moved, so the puzzle needs saving. */
  changed(): void
  /** A piece clicked in. */
  placed(): void
  finished(): void
  say(text: string): void
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t
const out = (t: number) => 1 - (1 - t) ** 3, calmly = matchMedia('(prefers-reduced-motion: reduce)')

/** The table: draws it, and does what Input asks. Positions are in CSS pixels from the canvas's top left. */
export class Game {
  puzzle: Puzzle | null = null
  sound: Sound | null = null
  /** Whether the finished picture is on show. */
  ended = false
  private cut!: Cut
  private photo!: HTMLCanvasElement
  private pieces: Pieces | null = null
  private g: CanvasRenderingContext2D
  /** Everything that is lying still. Only the pieces on the move are drawn afresh. */
  private still = canvas(1, 1)
  private stale = true
  private felt: CanvasPattern
  private view: View = { scale: 1, x: 0, y: 0 }
  private glide: { from: View; to: View; t: number; dur: number } | null = null
  private moves = new Map<number, Move>()
  private glows = new Map<number, number>()
  /** `x` and `y` are where the finger is on the screen, or where the keys have sent the piece on the table. */
  private hand: { i: number; hold: Hand; x: number; y: number; keys: boolean } | null = null
  private heights: number[] = []
  private chosen = -1
  private fade = -1
  private running = 0
  private last = 0
  private el: HTMLCanvasElement
  private area: HTMLElement
  private haptics: Haptics
  private hooks: Hooks
  private box = { x: 0, y: 0, w: 1, h: 1 }
  private dpr = 1
  private onFrame: () => void

  /** `area` is an element over the part of the canvas that is clear of the buttons and the notch. */
  constructor(el: HTMLCanvasElement, area: HTMLElement, haptics: Haptics, hooks: Hooks, onFrame: () => void) {
    this.el = el; this.area = area; this.haptics = haptics; this.hooks = hooks; this.onFrame = onFrame
    this.g = el.getContext('2d', { alpha: false })!
    this.felt = this.g.createPattern(grain(320, FELT, 6500, 0.075, 6), 'repeat')!
    new ResizeObserver(() => this.resize()).observe(el)
    new ResizeObserver(() => this.resize()).observe(area)
  }

  // ---- Opening and closing

  /** `fresh` deals the pieces out of the middle. */
  open(puzzle: Puzzle, photo: HTMLCanvasElement, fresh: boolean) {
    this.close()
    this.puzzle = puzzle; this.photo = photo
    this.cut = cutUp(puzzle.seed, puzzle.level, puzzle.aspect)
    this.measure()
    this.view = this.fit()
    this.slice()
    this.ended = !puzzle.loose.length
    this.fade = this.ended ? 1 : -1
    if (this.ended) this.view = this.show()
    this.stack()
    if (fresh && !calmly.matches) {
      const n = puzzle.loose.length, gap = 0.75 / n
      puzzle.loose.forEach((i, k) => {
        const p = puzzle.pieces[i]!, to = this.lying(i), spin = ((i * 7919) % 100) / 50 - 1
        const from = { x: p.x * 0.12, y: p.y * 0.12, a: p.a + spin * (puzzle.mode === 'hard' ? 2 : 0.5), z: 1.7, f: to.f }
        this.moves.set(i, { from, to, t: -0.15 - k * gap, dur: 0.42, hop: 0, land: k % Math.ceil(n / 28) ? undefined : () => this.sound?.thud(heft(puzzle.level), 0.35) })
      })
    }
    this.touch()
  }
  close() {
    this.hand = null; this.moves.clear(); this.glows.clear(); this.glide = null; this.chosen = -1; this.fade = -1; this.ended = false
    this.pieces?.drop(); this.pieces = null; this.puzzle = null
    this.touch()
  }
  /** Cuts the photo up, no sharper than the closest zoom needs. */
  private slice() {
    const sharp = this.fit().scale * this.most * this.dpr
    if (this.pieces && (sharp < this.pieces.sharp * 1.25 || this.pieces.sharp >= this.photo.width / this.cut.w - 0.01)) return
    this.pieces?.drop()
    this.pieces = new Pieces(this.cut, this.photo, sharp)
  }

  // ---- The view

  private measure() {
    const c = this.el.getBoundingClientRect(), a = this.area.getBoundingClientRect()
    this.box = { x: a.left - c.left, y: a.top - c.top, w: Math.max(1, a.width), h: Math.max(1, a.height) }
  }
  /** The shape of the space for the table, width over height. */
  get shape() { this.measure(); return this.box.w / this.box.h }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.el
    if (!w || !h) return
    this.dpr = Math.min(3, devicePixelRatio || 1)
    const zoom = this.puzzle ? this.view.scale / this.fit().scale : 1
    if (this.el.width !== Math.round(w * this.dpr) || this.el.height !== Math.round(h * this.dpr)) {
      this.el.width = this.still.width = Math.round(w * this.dpr); this.el.height = this.still.height = Math.round(h * this.dpr)
    }
    this.measure()
    if (this.puzzle) {
      this.glide = null
      if (this.ended) this.view = this.show()
      else { this.view.scale = this.fit().scale * Math.max(1, zoom); this.slice(); this.hem() }
    }
    this.touch()
    this.frame(performance.now()) // now, or the resized canvas is blank for a moment
  }
  private fit(): View {
    const z = this.puzzle!
    return { scale: Math.min(this.box.w / z.w, this.box.h / z.h), x: 0, y: 0 }
  }
  /** The finished picture, as large as fits. */
  private show(): View { return { scale: Math.min((this.box.w * 0.94) / this.cut.w, (this.box.h * 0.96) / this.cut.h), x: 0, y: 0 } }
  /** How far you can zoom in: until a piece is a comfortable size to hold. */
  private get most() { return clamp(105 / this.fit().scale, 1.6, 4.5) }
  get zoomed() { return !!this.puzzle && this.view.scale > this.fit().scale * 1.02 }
  /** Keeps the table in view. */
  private hem() {
    const z = this.puzzle!, v = this.view, mx = Math.max(0, z.w / 2 - this.box.w / 2 / v.scale), my = Math.max(0, z.h / 2 - this.box.h / 2 / v.scale)
    v.x = clamp(v.x, -mx, mx); v.y = clamp(v.y, -my, my)
  }
  private at(px: number, py: number) {
    const { view: v, box: b } = this
    return { x: v.x + (px - b.x - b.w / 2) / v.scale, y: v.y + (py - b.y - b.h / 2) / v.scale }
  }
  pan(dx: number, dy: number) {
    if (!this.puzzle || this.ended) return
    this.glide = null; this.view.x -= dx / this.view.scale; this.view.y -= dy / this.view.scale
    this.hem(); this.touch()
  }
  zoom(by: number, px = this.box.x + this.box.w / 2, py = this.box.y + this.box.h / 2) {
    if (!this.puzzle || this.ended) return
    this.glide = null
    const was = this.at(px, py), fit = this.fit().scale
    this.view.scale = clamp(this.view.scale * by, fit, fit * this.most)
    const now = this.at(px, py)
    this.view.x += was.x - now.x; this.view.y += was.y - now.y
    this.hem(); this.touch()
  }
  whole() { if (this.puzzle && !this.ended) this.go(this.fit(), 0.3) }
  private go(to: View, dur: number) {
    if (calmly.matches) { this.view = to; this.touch() } else this.glide = { from: { ...this.view }, to, t: 0, dur }
    this.wake()
  }

  // ---- What a finger, a mouse or a key can do

  get holding() { return this.hand !== null }
  get turns() { return this.puzzle?.mode === 'hard' }

  /** Takes hold of the piece at a point, if there is one. Small pieces can be taken from `radius` pixels away, but big ones don't need it. */
  grab(px: number, py: number, radius: number) {
    const z = this.puzzle
    if (!z || !this.pieces || this.ended || this.hand) return false
    const p = this.at(px, py), i = pick(z, this.pieces.points, p.x, p.y, Math.max(4, radius - this.view.scale / 2) / this.view.scale)
    if (i < 0) return false
    this.take(i, p.x, p.y, false)
    this.carry(px, py)
    return true
  }
  private take(i: number, x: number, y: number, keys: boolean) {
    const z = this.puzzle!, p = z.pieces[i]!
    this.settle(i)
    this.hand = { i, hold: new Hand(p, x, y, heft(z.level), calmly.matches), x, y, keys }
    this.chosen = keys ? i : -1
    lift(z.loose, i)
    this.sound?.lift(heft(z.level)); this.haptics.play(FEEL.lift)
    this.touch()
  }
  carry(px: number, py: number) { if (this.hand) { this.hand.x = px; this.hand.y = py; this.wake() } }
  twist(by: number) { if (this.hand && this.turns) { this.hand.hold.a += by; this.wake() } }
  /** Turns out it was a pinch, not a grab. */
  putBack() {
    const h = this.hand
    if (!h) return
    this.hand = null
    this.stack()
    this.move(h.i, this.look(h), 0.12, 0)
  }
  /** A tap: turns the piece over, or a quarter round. */
  tap() {
    const h = this.hand, z = this.puzzle
    if (!h || !z) return
    this.hand = null
    this.turn(h.i, this.look(h))
  }
  private turn(i: number, from: Look) {
    const z = this.puzzle!, p = z.pieces[i]!, weight = heft(z.level)
    this.stack()
    if (!p.up || this.turns) this.haptics.play(FEEL.turn)
    if (!p.up) {
      p.up = true
      this.move(i, from, mix(0.22, 0.3, weight), 0.7, () => this.sound?.slap(weight))
      this.hooks.say('Picture side up')
    } else if (this.turns) {
      const a = quarter(p.a)
      p.a = a
      const to = this.lying(i)
      to.a = from.a + wrap(a - from.a) // the short way round
      this.move(i, from, mix(0.17, 0.24, weight), 0.3, () => this.sound?.thud(weight, 0.35), to)
      // Turning it might be all that was missing.
      if (clicks(z, this.cut, i, this.view.scale)) { this.clickIn(i, from); return }
    } else this.move(i, from, 0.1, 0, () => this.sound?.thud(weight, 0.2))
    this.hooks.changed()
  }
  /** Lets go. `still` puts it straight down. */
  drop(still = false) {
    const h = this.hand, z = this.puzzle
    if (!h || !z) return
    this.hand = null
    const p = z.pieces[h.i]!, from = this.look(h), weight = heft(z.level), under = h.hold.under, slide = still ? { x: 0, y: 0 } : h.hold.slide(this.view.scale)
    // Where you let go counts, and so does where it slides to.
    Object.assign(p, keepOn(z, under.x, under.y), { a: wrap(h.hold.a) })
    if (clicks(z, this.cut, h.i, this.view.scale)) { this.clickIn(h.i, from); return }
    Object.assign(p, keepOn(z, p.x + slide.x, p.y + slide.y))
    if (clicks(z, this.cut, h.i, this.view.scale)) { this.clickIn(h.i, from); return }
    this.stack()
    const to = this.lying(h.i), speed = Math.hypot(slide.x, slide.y)
    to.a = from.a + wrap(p.a - from.a)
    this.move(h.i, from, 0.13 + speed * 0.34, 0, undefined, to, mix(0.07, 0.1, weight), () => this.sound?.thud(weight, 0.55 + speed * 0.9))
    this.hooks.changed()
  }
  private clickIn(i: number, from: Look) {
    const z = this.puzzle!, weight = heft(z.level)
    place(z, this.cut, i)
    this.haptics.play(FEEL.click) // now, not when it lands: an iPhone can't vibrate once the finger has gone
    const to = { ...this.lying(i), z: 0 }
    to.a = from.a - wrap(from.a)
    this.move(i, from, 0.11, 0, () => {
      this.sound?.click(weight)
      this.glows.set(i, 1)
      if (!z.loose.length) this.finish()
    }, to)
    if (this.chosen === i) this.chosen = -1
    this.hooks.say(`${z.pieces.length - z.loose.length} of ${z.pieces.length} in place`)
    this.hooks.placed(); this.hooks.changed()
  }
  private finish() {
    this.ended = true
    this.haptics.play(FEEL.finish)
    this.fade = -0.35
    this.wake()
  }

  /** Moves the keyboard's choice on, in reading order. False at either end, to let the browser move on. */
  choose(step: number) {
    const z = this.puzzle
    if (!z || this.ended) return false
    if (this.hand) return true
    const row = (i: number) => Math.round(z.pieces[i]!.y), order = [...z.loose].sort((a, b) => row(a) - row(b) || z.pieces[a]!.x - z.pieces[b]!.x)
    const at = order.indexOf(this.chosen), next = at < 0 ? (step > 0 ? 0 : order.length - 1) : at + step
    this.chosen = order[next] ?? -1
    this.touch()
    if (this.chosen < 0) return false
    const p = z.pieces[this.chosen]!
    this.hooks.say(`Piece ${next + 1} of ${order.length}, ${p.up ? 'picture side up' : 'face down'}${p.up && this.turns && Math.abs(wrap(p.a)) > 0.02 ? ', turned' : ''}`)
    this.follow(p.x, p.y)
    return true
  }
  /** Enter: turns the chosen piece over, picks it up or puts it down. */
  act() {
    const z = this.puzzle
    if (this.hand?.keys) { const { i } = this.hand; this.drop(true); if (z!.loose.includes(i)) { this.chosen = i; this.hooks.say('Put down') } return }
    if (!z || this.hand || this.chosen < 0) return
    const i = this.chosen, p = z.pieces[i]!
    if (!p.up) { lift(z.loose, i); this.turn(i, this.lying(i)); return }
    this.take(i, p.x, p.y, true)
    this.hooks.say('Picked up')
  }
  /** R: a quarter turn, held or not. */
  rotate() {
    const z = this.puzzle
    if (!z || !this.turns) return
    if (this.hand) { this.hand.hold.a = quarter(this.hand.hold.a); this.wake() } else if (this.chosen >= 0 && z.pieces[this.chosen]!.up) { lift(z.loose, this.chosen); this.turn(this.chosen, this.lying(this.chosen)) }
  }
  /** The arrows: move the piece in hand, or else the table. */
  nudge(dx: number, dy: number, far: boolean) {
    const h = this.hand, z = this.puzzle
    if (!z) return
    if (!h?.keys) { if (!h) this.pan(-dx * 60, -dy * 60); return }
    const by = far ? 1 : 0.1
    Object.assign(h, keepOn(z, h.x + dx * by, h.y + dy * by))
    this.follow(h.x, h.y)
    this.wake()
  }
  /** Brings a place on the table into view, if you are zoomed in. */
  private follow(x: number, y: number) {
    const v = this.view, mx = Math.max(0, this.box.w / 2 / v.scale - 1), my = Math.max(0, this.box.h / 2 / v.scale - 1)
    const was = { ...v }, to = { scale: v.scale, x: clamp(v.x, x - mx, x + mx), y: clamp(v.y, y - my, y + my) }
    this.view = to; this.hem()
    const end = { ...this.view }
    this.view = was
    if (Math.hypot(end.x - was.x, end.y - was.y) > 0.01) this.go(end, 0.2)
  }

  // ---- Moving and drawing

  /** How a piece looks lying on the table. Pieces on top of others sit higher. */
  private lying(i: number): Look {
    const p = this.puzzle!.pieces[i]!
    return { x: p.x, y: p.y, a: p.a, z: (this.heights[i] ?? 0) * 0.09, f: p.up ? 1 : -1 }
  }
  private look(h: { i: number; hold: Hand }): Look { return { ...h.hold.look, f: this.puzzle!.pieces[h.i]!.up ? 1 : -1 } }
  private move(i: number, from: Look, dur: number, hop: number, done?: () => void, to = this.lying(i), fall?: number, land?: () => void) {
    if (calmly.matches) dur = fall = 0.001
    this.moves.set(i, { from, to, t: 0, dur, hop, done, fall, land })
    this.touch()
  }
  /** Ends a move early, so a piece can be picked up again. */
  private settle(i: number) { const m = this.moves.get(i); if (m) { this.moves.delete(i); m.land?.(); m.done?.() } }
  private touch() { this.stale = true; this.wake() }
  private wake() { if (!this.running) { this.last = performance.now(); this.running = requestAnimationFrame((t) => this.tick(t)) } }
  private tick(now: number) {
    this.running = 0
    if (this.frame(now)) this.running = requestAnimationFrame((t) => this.tick(t))
  }

  /** Moves everything on and draws it. True while there is more to come. */
  private frame(now: number) {
    const dt = clamp((now - this.last) / 1000, 0, 0.05), { hand: h, puzzle: z } = this
    this.last = now
    if (this.glide) {
      const m = this.glide, t = Math.min(1, (m.t += dt / m.dur)), e = t * t * (3 - 2 * t)
      this.view = { scale: m.from.scale * (m.to.scale / m.from.scale) ** e, x: mix(m.from.x, m.to.x, e), y: mix(m.from.y, m.to.y, e) }
      if (t === 1) this.glide = null
      this.stale = true
    }
    if (h) {
      if (h.keys) h.hold.step(dt, h.x, h.y)
      else {
        // Near the edge of the screen, the table scrolls under the piece.
        const b = this.box, rim = Math.min(56, b.w * 0.12), push = (v: number, from: number, to: number) => (clamp((v - to + rim) / rim, 0, 1) - clamp((from + rim - v) / rim, 0, 1)) * dt * 420
        const dx = push(h.x, b.x, b.x + b.w), dy = push(h.y, b.y, b.y + b.h)
        if ((dx || dy) && this.zoomed) { const { x, y } = this.view; this.view.x += dx / this.view.scale; this.view.y += dy / this.view.scale; this.hem(); if (x !== this.view.x || y !== this.view.y) this.stale = true }
        const to = this.at(h.x, h.y)
        h.hold.step(dt, to.x, to.y)
      }
    }
    const landed: (() => void)[] = []
    for (const [i, m] of this.moves) {
      const was = m.t
      m.t += dt
      const fall = m.fall ?? m.dur
      if (m.land && was < fall && m.t >= fall) { landed.push(m.land); m.land = undefined }
      if (m.t >= m.dur) { this.moves.delete(i); this.stale = true; if (m.done) landed.push(m.done) }
    }
    for (const run of landed) run()
    for (const [i, glow] of this.glows) { if (glow <= 0) this.glows.delete(i); else this.glows.set(i, glow - dt * 3.2) }
    if (this.fade > -1 && this.fade < 1 && this.ended) {
      const was = this.fade
      this.fade = Math.min(1, this.fade + dt * (calmly.matches ? 10 : 1.1))
      if (was < 0 && this.fade >= 0) { this.sound?.chime(); this.hooks.finished(); this.measure(); this.go(this.show(), 0.9) }
      this.stale = true
    }
    if (this.stale) { this.stale = false; this.paint() }

    const { g } = this
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.drawImage(this.still, 0, 0)
    if (z && this.pieces) {
      this.lens(g)
      for (const i of [...this.moves.keys()].filter((k) => !z.loose.includes(k)).concat(z.loose.filter((k) => this.moves.has(k)))) {
        const m = this.moves.get(i)!
        if (m.t < 0) continue
        const t = clamp(m.t / m.dur, 0, 1), e = out(t), d = clamp(m.t / (m.fall ?? m.dur), 0, 1), turning = m.from.f !== m.to.f
        this.pieces.draw(g, i, {
          x: mix(m.from.x, m.to.x, e), y: mix(m.from.y, m.to.y, e), a: mix(m.from.a, m.to.a, e),
          z: Math.max(0, mix(m.from.z, m.to.z, d * d) + m.hop * Math.sin(Math.PI * t)), f: turning ? -Math.cos(Math.PI * (t * t * (3 - 2 * t))) : m.to.f,
        })
      }
      for (const [i, glow] of this.glows) {
        const to = home(this.cut, i)
        g.save(); g.translate(to.x, to.y); g.globalAlpha = Math.max(0, glow) * 0.4; g.fillStyle = '#fff3d6'; g.fill(this.pieces.paths[i]!); g.restore()
      }
      if (this.hand) this.pieces.draw(g, this.hand.i, this.look(this.hand))
      if (this.chosen >= 0 && !this.moves.has(this.chosen)) {
        const p = this.hand ? this.look(this.hand) : this.lying(this.chosen)
        g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(p.f, 1); g.lineJoin = 'round'
        for (const [width, colour] of [[7, '#2a1524'], [3.5, '#ffd36b']] as const) { g.lineWidth = width / this.view.scale; g.strokeStyle = colour; g.stroke(this.pieces.paths[this.chosen]!) }
        g.restore()
      }
    }
    this.onFrame()
    return this.stale || !!this.hand || !!this.glide || this.moves.size > 0 || this.glows.size > 0 || (this.ended && this.fade < 1)
  }
  /** From table units to the canvas's own pixels. */
  private lens(g: CanvasRenderingContext2D) {
    const { view: v, box: b, dpr } = this, s = v.scale * dpr
    g.setTransform(s, 0, 0, s, (b.x + b.w / 2) * dpr - v.x * s, (b.y + b.h / 2) * dpr - v.y * s)
  }
  /** Draws everything that is lying still. */
  private paint() {
    const g = this.still.getContext('2d', { alpha: false })!, { width: W, height: H } = this.still, { view: v, box: b, dpr, puzzle: z } = this
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1
    // The felt moves with the table. Zoomed in, its weave grows less than the pieces do, so it stays crisp.
    const zoom = z ? Math.max(1, v.scale / this.fit().scale) ** 0.5 : 1, s = (dpr / 2) * zoom
    this.felt.setTransform(new DOMMatrix([s, 0, 0, s, (b.x + b.w / 2) * dpr - v.x * v.scale * dpr, (b.y + b.h / 2) * dpr - v.y * v.scale * dpr]))
    g.fillStyle = this.felt; g.fillRect(0, 0, W, H)
    const glow = g.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.hypot(W, H) * 0.6)
    glow.addColorStop(0, 'rgb(20 6 18 / 0)'); glow.addColorStop(0.45, 'rgb(20 6 18 / 0.02)'); glow.addColorStop(1, 'rgb(20 6 18 / 0.44)')
    g.fillStyle = glow; g.fillRect(0, 0, W, H)
    if (!z || !this.pieces) return
    const { cut } = this, x = -cut.w / 2, y = -cut.h / 2, px = 1 / v.scale
    this.lens(g); g.imageSmoothingQuality = 'high'
    // The board: the outline of the finished puzzle, stitched into the felt.
    g.fillStyle = 'rgb(24 8 20 / 0.24)'; g.fillRect(x, y, cut.w, cut.h)
    if (this.fade < 0) {
      g.lineWidth = 2.2 * px; g.strokeStyle = 'rgb(255 226 190 / 0.62)'; g.setLineDash([9 * px, 6 * px]); g.lineCap = 'round'
      const o = 2.6 * px
      g.beginPath(); g.roundRect(x - o, y - o, cut.w + o * 2, cut.h + o * 2, 4 * px); g.stroke(); g.setLineDash([])
    }
    const loose = new Set(z.loose), c0 = this.at(0, 0), c1 = this.at(W / dpr, H / dpr)
    const seen = (p: { x: number; y: number }) => p.x > c0.x - 1.4 && p.x < c1.x + 1.4 && p.y > c0.y - 1.4 && p.y < c1.y + 1.4
    if (this.fade > 0) {
      g.save(); g.shadowColor = 'rgb(20 6 18 / 0.6)'; g.shadowBlur = 26 * dpr * this.fade; g.shadowOffsetY = 10 * dpr * this.fade
      g.fillStyle = '#20101c'; g.fillRect(x, y, cut.w, cut.h); g.restore()
    }
    if (this.fade < 1) z.pieces.forEach((p, i) => { if (!loose.has(i) && !this.moves.has(i) && seen(p)) this.pieces!.flat(g, i, p.x, p.y) })
    if (this.fade > 0) { g.globalAlpha = this.fade; g.drawImage(this.photo, x, y, cut.w, cut.h); g.globalAlpha = 1 }
    this.stack()
    for (const i of z.loose) if (i !== this.hand?.i && !this.moves.has(i) && seen(z.pieces[i]!)) this.pieces.draw(g, i, this.lying(i))
  }
  /** Works out how high each piece lies on the others, up to three deep. */
  private stack() {
    const z = this.puzzle!, below: number[] = []
    for (const i of z.loose) {
      const p = z.pieces[i]!
      this.heights[i] = below.reduce((h, j) => { const q = z.pieces[j]!; return Math.abs(p.x - q.x) < 0.85 && Math.abs(p.y - q.y) < 0.85 ? Math.min(3, Math.max(h, (this.heights[j] ?? 0) + 1)) : h }, 0)
      if (i !== this.hand?.i) below.push(i)
    }
  }

  /** A small picture of the board so far, for the shelf. */
  picture() {
    const z = this.puzzle, { pieces, cut } = this
    if (!z || !pieces) return ''
    const k = 300 / Math.max(cut.w, cut.h), c = canvas(cut.w * k, cut.h * k), g = c.getContext('2d')!
    g.fillStyle = '#46293e'; g.fillRect(0, 0, c.width, c.height)
    g.setTransform(k, 0, 0, k, c.width / 2, c.height / 2); g.imageSmoothingQuality = 'high'
    if (!z.loose.length) g.drawImage(this.photo, -cut.w / 2, -cut.h / 2, cut.w, cut.h)
    else { const loose = new Set(z.loose); z.pieces.forEach((p, i) => { if (!loose.has(i)) pieces.flat(g, i, p.x, p.y) }) }
    return c.toDataURL('image/jpeg', 0.72)
  }
}
