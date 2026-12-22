import { polygon } from '../sim/Cut.ts'
import type { Cut } from '../sim/Cut.ts'

/** How a piece looks right now. */
export interface Look {
  x: number
  y: number
  a: number
  /** How far it is lifted: 0 on the table, 1 in your hand. */
  z: number
  /** Which way it faces: 1 up, -1 down, and in between while it turns over. */
  f: number
}

const CARD = '#b5a28c', CORE = '#7d6957', SHADOW = '#1c0d18', BLUR = 0.42
export function canvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(width)); c.height = Math.max(1, Math.round(height))
  return c
}
/** A tile of fine specks, for the backs of the pieces and the felt. */
export function grain(size: number, colour: string, specks: number, strength: number, length: number) {
  const c = canvas(size, size), g = c.getContext('2d')!
  g.fillStyle = colour; g.fillRect(0, 0, size, size)
  g.lineCap = 'round'
  for (let i = 0; i < specks; i++) {
    const x = Math.random() * size, y = Math.random() * size, a = Math.random() * Math.PI, dx = Math.cos(a) * length, dy = Math.sin(a) * length
    // Dark specks count for more than light ones on a dark colour, so the average stays the colour asked for.
    const light = Math.random() < 0.5
    g.strokeStyle = `rgb(${light ? '255 225 240' : '0 0 0'} / ${Math.random() * strength * (light ? 0.75 : 1.5)})`
    g.lineWidth = 0.6 + Math.random() * 0.9
    // Again on the far side, so the tile has no seam.
    for (const ox of [0, x < length ? size : x > size - length ? -size : 0]) for (const oy of [0, y < length ? size : y > size - length ? -size : 0]) {
      g.beginPath(); g.moveTo(x + ox - dx / 2, y + oy - dy / 2); g.quadraticCurveTo(x + ox + dy * 0.2, y + oy - dx * 0.2, x + ox + dx / 2, y + oy + dy / 2); g.stroke()
    }
  }
  return c
}

/** The photo, cut up. The card's edge, its shine and its shadow are drawn apart from the picture, so the light stays put when a piece turns. */
export class Pieces {
  readonly paths: Path2D[]
  /** The outlines as points, for finding the piece under a finger. */
  readonly points: number[][]
  /** Pixels to a piece in the cut pictures. */
  readonly sharp: number
  private faces: HTMLCanvasElement[]
  private shadows: { near: HTMLCanvasElement; far: HTMLCanvasElement }[]
  private boxes: { x: number; y: number; w: number; h: number }[]
  private back: CanvasPattern

  constructor(cut: Cut, photo: HTMLCanvasElement, sharp: number) {
    this.sharp = sharp = Math.min(sharp, photo.width / cut.w)
    this.points = cut.outlines.map((o) => polygon(o))
    this.paths = cut.outlines.map((o) => {
      const p = new Path2D()
      p.moveTo(o[0]!, o[1]!)
      for (let i = 2; i < o.length; i += 6) p.bezierCurveTo(o[i]!, o[i + 1]!, o[i + 2]!, o[i + 3]!, o[i + 4]!, o[i + 5]!)
      p.closePath()
      return p
    })
    this.boxes = this.points.map((p) => {
      const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2), x = Math.min(...xs) - 0.02, y = Math.min(...ys) - 0.02
      return { x, y, w: Math.max(...xs) + 0.02 - x, h: Math.max(...ys) + 0.02 - y }
    })
    const scale = photo.width / cut.w
    this.faces = this.paths.map((path, i) => {
      const b = this.boxes[i]!, c = canvas(b.w * sharp, b.h * sharp), g = c.getContext('2d')!
      const cx = ((i % cut.cols) + 0.5) * cut.pw, cy = (Math.floor(i / cut.cols) + 0.5) * cut.ph
      g.setTransform(sharp, 0, 0, sharp, -b.x * sharp, -b.y * sharp)
      g.save(); g.clip(path); g.imageSmoothingQuality = 'high'
      // Only the part of the photo that exists: Safari draws nothing if asked for more.
      const x0 = Math.max(0, cx + b.x), y0 = Math.max(0, cy + b.y), x1 = Math.min(cut.w, cx + b.x + b.w), y1 = Math.min(cut.h, cy + b.y + b.h)
      g.drawImage(photo, x0 * scale, y0 * scale, (x1 - x0) * scale, (y1 - y0) * scale, x0 - cx, y0 - cy, x1 - x0, y1 - y0)
      g.strokeStyle = 'rgb(20 8 16 / 0.34)'; g.lineWidth = 0.028; g.stroke(path)
      g.restore()
      return c
    })
    const res = Math.min(56, sharp)
    this.shadows = this.paths.map((path, i) => {
      const b = this.boxes[i]!, blurred = (blur: number) => {
        const c = canvas((b.w + BLUR * 2) * res, (b.h + BLUR * 2) * res), g = c.getContext('2d')!
        // Only the shadow: the piece itself is drawn out of sight.
        g.shadowColor = SHADOW; g.shadowBlur = blur * res * 2; g.shadowOffsetX = c.width * 2
        g.setTransform(res, 0, 0, res, (BLUR - b.x) * res - c.width * 2, (BLUR - b.y) * res)
        g.fill(path)
        return c
      }
      return { near: blurred(0.045), far: blurred(0.16) }
    })
    this.back = this.faces[0]!.getContext('2d')!.createPattern(grain(256, CARD, 5200, 0.1, 2.2), 'repeat')!
    this.back.setTransform(new DOMMatrix().scale(1 / 210))
  }

  /** Draws a loose piece. `g` is already in table units. */
  draw(g: CanvasRenderingContext2D, i: number, { x, y, a, z, f }: Look) {
    const path = this.paths[i]!, b = this.boxes[i]!, shadow = this.shadows[i]!, k = 1 + 0.06 * z, lens = g.getTransform(), s = lens.a
    // On edge, you see the thickness of the card.
    const fx = (Math.abs(f) < 0.07 ? 0.07 * (f < 0 ? -1 : 1) : f) * k * s, c = Math.cos(a), n = Math.sin(a), ky = k * s
    const at = (dx: number, dy: number) => g.setTransform(c * fx, n * fx, -n * ky, c * ky, lens.e + (x + dx) * s, lens.f + (y + dy) * s)
    const cast = (sheet: HTMLCanvasElement, dx: number, dy: number, alpha: number) => {
      at(dx, dy); g.globalAlpha = alpha; g.drawImage(sheet, b.x - BLUR, b.y - BLUR, b.w + BLUR * 2, b.h + BLUR * 2)
    }
    // Resting pieces only need the near shadow, which matters when there are 200 of them.
    const far = Math.max(0, Math.min(1, (z - 0.28) * 2))
    if (far < 1) cast(shadow.near, 0.025 + 0.1 * z, 0.04 + 0.16 * z, 0.62 * (1 - far))
    if (far > 0) cast(shadow.far, 0.03 + 0.15 * z, 0.05 + 0.24 * z, 0.74 * far)
    g.globalAlpha = 1; g.fillStyle = CORE
    for (const d of s > 90 ? [1, 0.5] : [0.8]) { at(0.018 * d, 0.034 * d); g.fill(path) }
    at(-0.009, -0.014); g.fillStyle = f < 0 ? '#d9cbb8' : '#fff4e6'; g.globalAlpha = 0.75; g.fill(path); g.globalAlpha = 1
    at(0, 0)
    if (f > 0) g.drawImage(this.faces[i]!, b.x, b.y, b.w, b.h)
    else { g.fillStyle = this.back; g.fill(path); g.strokeStyle = 'rgb(50 32 24 / 0.35)'; g.lineWidth = 0.022; g.stroke(path) }
    g.setTransform(lens)
  }
  /** Draws a piece that is in place: flat, with only the cut showing. */
  flat(g: CanvasRenderingContext2D, i: number, x: number, y: number) {
    const b = this.boxes[i]!
    g.drawImage(this.faces[i]!, x + b.x, y + b.y, b.w, b.h)
  }
  /** Safari keeps the memory of a canvas until it is told not to. */
  drop() { for (const c of [...this.faces, ...this.shadows.flatMap((s) => [s.near, s.far])]) c.width = c.height = 0 }
}
