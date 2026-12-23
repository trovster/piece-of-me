import type { Game } from './Game.ts'

interface Finger { x: number; y: number; fromX: number; fromY: number; at: number }

/** Turns fingers, a mouse and keys into what they mean on the table. */
export class Input {
  private fingers = new Map<number, Finger>()
  private mode: 'none' | 'piece' | 'pan' | 'pinch' = 'none'
  /** The finger holding the piece, or moving the table. */
  private main = -1
  private moved = false
  private twisted = false
  private game: Game
  private el: HTMLElement
  private cloth: HTMLElement

  /** `el` takes the keys. `cloth` is around it and takes the fingers, because the switch for vibration lies on top of `el`. */
  constructor(el: HTMLElement, cloth: HTMLElement, game: Game, mute: () => void, leave: () => void) {
    this.el = el; this.cloth = cloth; this.game = game
    cloth.addEventListener('pointerdown', (e) => this.down(e))
    cloth.addEventListener('pointermove', (e) => this.move(e))
    cloth.addEventListener('pointerup', (e) => this.up(e))
    cloth.addEventListener('pointercancel', (e) => this.up(e, true))
    cloth.addEventListener('contextmenu', (e) => e.preventDefault())
    cloth.addEventListener('wheel', (e) => {
      e.preventDefault()
      const by = e.deltaY * (e.deltaMode ? 20 : 1)
      if (game.holding && game.turns) { this.twisted = true; game.twist(by * 0.0035) } else if (!game.holding) { const p = this.point(e); game.zoom(Math.exp(-by * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y) }
    }, { passive: false })
    for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault())
    addEventListener('blur', () => this.letGo())
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.letGo() })
    el.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]
      if (e.key === 'Tab') { if (!game.choose(e.shiftKey ? -1 : 1)) return } else if (e.key === 'Enter' || e.key === ' ') game.act()
      else if (arrow) game.nudge(...arrow, e.shiftKey)
      else if (e.key === 'r' || e.key === 'R') game.rotate()
      else if (e.key === '+' || e.key === '=') game.zoom(1.25)
      else if (e.key === '-') game.zoom(0.8)
      else if (e.key === '0') game.whole()
      else if (e.key === 'Escape') { if (game.holding) game.drop(true); else leave() } else return
      e.preventDefault()
    })
    addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey) mute() })
  }

  private point(e: MouseEvent) { const r = this.el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  private get pair() { return [...this.fingers.values()].slice(0, 2) as [Finger, Finger] }
  private letGo() { if (this.mode === 'piece') this.game.drop(true); this.mode = 'none'; this.fingers.clear() }

  private down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    this.el.focus({ preventScroll: true })
    const { x, y } = this.point(e), { game } = this
    try { this.cloth.setPointerCapture(e.pointerId) } catch { /* The finger has already gone. */ }
    this.fingers.set(e.pointerId, { x, y, fromX: x, fromY: y, at: e.timeStamp })
    if (this.fingers.size === 1) {
      this.main = e.pointerId; this.moved = this.twisted = false
      this.mode = game.grab(x, y, e.pointerType === 'mouse' ? 0 : 24) ? 'piece' : 'pan'
    } else if (this.fingers.size === 2) {
      const first = this.fingers.get(this.main)
      // Two fingers landing together are a pinch, even if the first came down on a piece.
      if (this.mode === 'piece' && !this.moved && first && (!game.turns || e.timeStamp - first.at < 250)) { game.putBack(); this.mode = 'pinch' } else if (this.mode === 'pan') this.mode = 'pinch'
    }
  }
  private move(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId)
    if (!f) return
    const { game } = this, { x, y } = this.point(e), was = this.fingers.size > 1 ? this.pair.map((p) => ({ x: p.x, y: p.y })) : []
    const dx = x - f.x, dy = y - f.y
    f.x = x; f.y = y
    if (this.mode === 'piece') {
      if (e.pointerId === this.main) {
        if (Math.hypot(x - f.fromX, y - f.fromY) > (e.pointerType === 'mouse' ? 4 : 9)) this.moved = true
        game.carry(x, y)
      }
      if (was.length && game.turns) {
        const [a, b] = this.pair, [c, d] = was as [{ x: number; y: number }, { x: number; y: number }]
        const by = Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(d.y - c.y, d.x - c.x)
        this.twisted = true
        game.twist(by - Math.PI * 2 * Math.round(by / (Math.PI * 2)))
      }
    } else if (this.mode === 'pan') game.pan(dx, dy)
    else if (this.mode === 'pinch' && was.length) {
      const [a, b] = this.pair, [c, d] = was as [{ x: number; y: number }, { x: number; y: number }], x1 = (a.x + b.x) / 2, y1 = (a.y + b.y) / 2
      game.pan(x1 - (c.x + d.x) / 2, y1 - (c.y + d.y) / 2)
      game.zoom(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, Math.hypot(d.x - c.x, d.y - c.y)), x1, y1)
    }
  }
  private up(e: PointerEvent, cancelled = false) {
    const f = this.fingers.get(e.pointerId)
    if (!f) return
    this.fingers.delete(e.pointerId)
    if (this.mode === 'piece') {
      if (e.pointerId !== this.main) return
      if (!cancelled && !this.moved && !this.twisted && e.timeStamp - f.at < 400) this.game.tap()
      else this.game.drop(cancelled || !this.moved)
      this.mode = 'none'
    } else if (this.mode === 'pinch' && this.fingers.size === 1) { this.main = [...this.fingers.keys()][0]!; this.mode = 'pan' }
    if (!this.fingers.size) this.mode = 'none'
  }
}
