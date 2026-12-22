export const LEVELS = [
  { pieces: 6, name: 'Tea Break' },
  { pieces: 20, name: 'Rainy Afternoon' },
  { pieces: 200, name: 'Cancel Your Plans' },
] as const
export type Level = (typeof LEVELS)[number]['pieces']

/** An outline: a start point, then cubic curves of two handles and an end point. */
export type Path = number[]
export interface Cut {
  cols: number
  rows: number
  /** The usual size of a piece. Its area is 1, so every other distance in the game is in pieces. */
  pw: number
  ph: number
  /** The whole picture, centred on 0, 0. */
  w: number
  h: number
  /** Each piece's outline around its own centre, clockwise from the top left. */
  outlines: Path[]
}

/** Mulberry32: the same seed always gives the same numbers, from 0 up to 1. */
export function random(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The part of a photo to use: all of it, unless it is longer than 2:1. */
export function trim(width: number, height: number) {
  const w = Math.min(width, height * 2), h = Math.min(height, width * 2)
  return { x: (width - w) / 2, y: (height - h) / 2, w, h }
}

/** Exactly 200 pieces would be stretched in most photos, so that level takes whichever 190–210 are squarest. */
export function gridFor(level: Level, aspect: number) {
  if (level !== 200) {
    const [long, short] = level === 6 ? [3, 2] : [5, 4]
    return aspect >= 1 ? { cols: long, rows: short } : { cols: short, rows: long }
  }
  let best = { cols: 14, rows: 14 }, least = Infinity
  for (let cols = 9; cols <= 21; cols++) {
    for (let rows = 9; rows <= 21; rows++) {
      const n = cols * rows, stretch = Math.abs(Math.log((aspect * rows) / cols)) + Math.abs(n - 200) * 1e-6
      if (n >= 190 && n <= 210 && stretch < least) { least = stretch; best = { cols, rows } }
    }
  }
  return best
}

/** One edge with a tab on it, from a to b. `s` is the short side of a piece, which sets the size of the tab. */
function edge(ax: number, ay: number, bx: number, by: number, s: number, rnd: () => number): Path {
  const length = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / length, dy = (by - ay) / length
  const side = rnd() < 0.5 ? 1 : -1, off = (most: number) => (rnd() * 2 - 1) * most
  const t = 0.1 + off(0.01), start = off(0.035), end = off(0.035), slide = off(0.06), rise = off(0.015), lean = off(0.035)
  /** `along` counts from the start, the end or the middle of the edge, in short sides. */
  const at = (from: number, along: number, out: number) => {
    const x = from * length + along * s, y = out * s * side
    return [ax + dx * x - dy * y, ay + dy * x + dx * y]
  }
  return [
    ax, ay,
    ...at(0, 0.2, start), ...at(0.5, slide + lean, rise - t), ...at(0.5, slide - t, t + rise),
    ...at(0.5, slide - 2 * t - lean, 3 * t + rise), ...at(0.5, slide + 2 * t - lean, 3 * t + rise), ...at(0.5, slide + t, t + rise),
    ...at(0.5, slide + lean, rise - t), ...at(1, -0.2, end), bx, by,
  ]
}
const straight = (ax: number, ay: number, bx: number, by: number): Path => [ax, ay, ax, ay, bx, by, bx, by]
/** The same edge from the other end, for the piece on the other side. */
function back(path: Path): Path {
  const out: Path = []
  for (let i = path.length - 2; i >= 0; i -= 2) out.push(path[i]!, path[i + 1]!)
  return out
}

/** The whole cut, from a seed. Neighbours share one edge, so they always fit. */
export function cut(seed: number, level: Level, aspect: number): Cut {
  const { cols, rows } = gridFor(level, aspect), rnd = random(seed)
  const ratio = (aspect * rows) / cols, pw = Math.sqrt(ratio), ph = 1 / pw, w = pw * cols, h = ph * rows, s = Math.min(pw, ph)
  const X = (c: number) => c * pw - w / 2, Y = (r: number) => r * ph - h / 2
  const across: Path[][] = [], down: Path[][] = []
  for (let r = 0; r <= rows; r++) {
    across.push(Array.from({ length: cols }, (_, c) => {
      const ends = [X(c), Y(r), X(c + 1), Y(r)] as const
      return r === 0 || r === rows ? straight(...ends) : edge(...ends, s, rnd)
    }))
  }
  for (let r = 0; r < rows; r++) {
    down.push(Array.from({ length: cols + 1 }, (_, c) => {
      const ends = [X(c), Y(r), X(c), Y(r + 1)] as const
      return c === 0 || c === cols ? straight(...ends) : edge(...ends, s, rnd)
    }))
  }
  const outlines: Path[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sides = [across[r]![c]!, down[r]![c + 1]!, back(across[r + 1]![c]!), back(down[r]![c]!)]
      const path = [...sides[0]!, ...sides.slice(1).flatMap((side) => side.slice(2))]
      const cx = X(c + 0.5), cy = Y(r + 0.5)
      outlines.push(path.map((v, i) => v - (i % 2 ? cy : cx)))
    }
  }
  return { cols, rows, pw, ph, w, h, outlines }
}

/** Where a piece belongs. */
export function home(cut: Cut, i: number) {
  return { x: ((i % cut.cols) + 0.5) * cut.pw - cut.w / 2, y: (Math.floor(i / cut.cols) + 0.5) * cut.ph - cut.h / 2 }
}

/** The outline as points, for hit tests: x, y, x, y… */
export function polygon(path: Path, steps = 5) {
  const out = [path[0]!, path[1]!]
  for (let i = 2; i < path.length; i += 6) {
    const x0 = path[i - 2]!, y0 = path[i - 1]!, [x1, y1, x2, y2, x3, y3] = path.slice(i, i + 6) as [number, number, number, number, number, number]
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t
      out.push(a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3)
    }
  }
  return out
}
export function inside(points: number[], x: number, y: number) {
  let hit = false
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const yi = points[i + 1]!, yj = points[j + 1]!
    if (yi > y !== yj > y && x < ((points[j]! - points[i]!) * (y - yi)) / (yj - yi) + points[i]!) hit = !hit
  }
  return hit
}
