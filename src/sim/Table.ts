import { home, inside, polygon, random } from './Cut.ts'
import type { Cut, Level } from './Cut.ts'

export const MODES = ['easy', 'medium', 'hard'] as const
export type Mode = (typeof MODES)[number]

export interface Piece {
  /** Its centre, in pieces from the middle of the board. */
  x: number
  y: number
  /** Clockwise from upright, in radians. */
  a: number
  /** Whether the picture shows. */
  up: boolean
}
export interface Puzzle {
  level: Level
  mode: Mode
  seed: number
  aspect: number
  /** The table, with the board in the middle. */
  w: number
  h: number
  pieces: Piece[]
  /** The pieces still to place, from the bottom of the pile to the top. */
  loose: number[]
}

const QUARTER = Math.PI / 2
/** How far apart the pieces are dealt when they may overlap, and how much of each must show. */
const PITCH = 0.9, SHOWS = 1 / 3
/** The least share of pieces that touch another in Medium and Hard. */
const MESSY = 0.5

/** A point on the table, seen from a piece lying there. */
export function local(p: Piece, x: number, y: number) {
  const c = Math.cos(p.a), s = Math.sin(p.a), dx = x - p.x, dy = y - p.y
  return { x: (dx * c + dy * s) * (p.up ? 1 : -1), y: dy * c - dx * s }
}
/** How far a piece reaches from its centre: left, top, right, bottom. */
function reach(points: number[], p: Pick<Piece, 'a' | 'up'>) {
  const c = Math.cos(p.a), s = Math.sin(p.a), out = { l: 0, t: 0, r: 0, b: 0 }
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i]! * (p.up ? 1 : -1), y = points[i + 1]!, tx = x * c - y * s, ty = x * s + y * c
    out.l = Math.min(out.l, tx); out.r = Math.max(out.r, tx); out.t = Math.min(out.t, ty); out.b = Math.max(out.b, ty)
  }
  return out
}

/** Points spread over a piece, to measure how much of it shows. */
function samples(points: number[]) {
  const out: number[] = []
  for (let x = -0.95; x < 1; x += 0.1) for (let y = -0.95; y < 1; y += 0.1) if (inside(points, x, y)) out.push(x, y)
  return out
}
/** Measures the pile: how much of a piece the ones above leave showing, from 0 to 1. */
export function pile(cut: Cut, pieces: Piece[], loose: number[]) {
  const points = cut.outlines.map((o) => polygon(o, 3)), spots = points.map(samples)
  const covers = (above: number, below: number) => {
    const p = pieces[below]!, over = pieces[above]!, c = Math.cos(p.a), s = Math.sin(p.a), hit = new Set<number>()
    if (Math.hypot(p.x - over.x, p.y - over.y) > 2) return hit
    spots[below]!.forEach((sx, i, all) => {
      if (i % 2) return
      const x = p.up ? sx : -sx, y = all[i + 1]!, q = local(over, p.x + x * c - y * s, p.y + x * s + y * c)
      if (inside(points[above]!, q.x, q.y)) hit.add(i)
    })
    return hit
  }
  return {
    covers,
    shows(i: number) {
      const hidden = new Set<number>()
      for (const j of loose.slice(loose.indexOf(i) + 1)) for (const k of covers(j, i)) hidden.add(k)
      return 1 - hidden.size / (spots[i]!.length / 2)
    },
    touches: (i: number) => loose.some((j) => j !== i && (covers(j, i).size > 0 || covers(i, j).size > 0)),
  }
}

interface Region { x: number; y: number; w: number; h: number }
/** The table around the board, split into four, whichever way round suits more pieces. */
function regions(cut: Cut, w: number, h: number): Region[][] {
  const sx = (w - cut.w) / 2, sy = (h - cut.h) / 2
  return [
    [{ x: -w / 2, y: -h / 2, w, h: sy }, { x: -w / 2, y: cut.h / 2, w, h: sy }, { x: -w / 2, y: -cut.h / 2, w: sx, h: cut.h }, { x: cut.w / 2, y: -cut.h / 2, w: sx, h: cut.h }],
    [{ x: -w / 2, y: -h / 2, w: sx, h }, { x: cut.w / 2, y: -h / 2, w: sx, h }, { x: -cut.w / 2, y: -h / 2, w: cut.w, h: sy }, { x: -cut.w / 2, y: cut.h / 2, w: cut.w, h: sy }],
  ]
}

/** Deals a new puzzle onto a table the shape of the screen. `aspect` is the photo's and `shape` the screen's, width over height. */
export function deal(cut: Cut, level: Level, mode: Mode, seed: number, aspect: number, shape: number): Puzzle {
  const rnd = random(seed ^ 0x5bd1e995), n = cut.outlines.length, easy = mode === 'easy', points = cut.outlines.map((o) => polygon(o))
  const shuffled = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j]!, list[i]!] }
    return list
  }
  const down = new Set(easy ? [] : shuffled([...Array(n).keys()]).slice(0, Math.round(n / 3)))
  const pieces: Piece[] = points.map((_, i) => ({ x: 0, y: 0, a: mode === 'hard' ? (rnd() * 2 - 1) * Math.PI : 0, up: !down.has(i) }))
  const reaches = pieces.map((p, i) => reach(points[i]!, p))
  const size = Math.max(...reaches.map((r) => Math.max(r.r - r.l, r.b - r.t))), pitch = easy ? size + 0.02 : PITCH

  // Grow the table until every piece has a place on it.
  let w = 0, h = 0, places: { at: Region; x: number; y: number; cw: number; ch: number }[] = []
  const count = (length: number) => (length < size ? 0 : Math.floor((length - size) / pitch + 1e-9) + 1)
  for (h = Math.max(cut.h, cut.w / shape) + 0.3; places.length < n; h *= 1.01) {
    w = h * shape
    for (const split of regions(cut, w, h)) {
      const found = split.flatMap((at) => {
        const cols = count(at.w), rows = count(at.h)
        if (!cols || !rows) return []
        // Easy shares the space out in cells. The others go from edge to edge, however close that is.
        const cw = easy ? at.w / cols : cols > 1 ? (at.w - size) / (cols - 1) : 0, ch = easy ? at.h / rows : rows > 1 ? (at.h - size) / (rows - 1) : 0
        const x0 = easy ? at.x + cw / 2 : at.x + (cols > 1 ? size / 2 : at.w / 2), y0 = easy ? at.y + ch / 2 : at.y + (rows > 1 ? size / 2 : at.h / 2)
        return Array.from({ length: cols * rows }, (_, k) => ({ at, x: x0 + (k % cols) * cw, y: y0 + Math.floor(k / cols) * ch, cw, ch }))
      })
      if (found.length > places.length) places = found
    }
    if (places.length >= n) break
    places = []
  }
  places = shuffled(places).slice(0, n)
  // A little more table than they need, so none of them touches the edge of the screen.
  h += 0.24; w = h * shape

  /** Puts a piece in its place, `loosely` from 0, dead centre, to 1. It never leaves its part of the table. */
  const put = (i: number, loosely: number, x = places[i]!.x, y = places[i]!.y) => {
    const { at, cw, ch } = places[i]!, r = reaches[i]!, p = pieces[i]!
    if (easy) {
      p.x = x + (rnd() - 0.5) * (cw - (r.r - r.l)) - (r.l + r.r) / 2; p.y = y + (rnd() - 0.5) * (ch - (r.b - r.t)) - (r.t + r.b) / 2
      return
    }
    const keep = (v: number, from: number, to: number) => (from > to ? (from + to) / 2 : Math.min(to, Math.max(from, v)))
    p.x = keep(x + (rnd() * 2 - 1) * 0.35 * loosely, at.x - r.l, at.x + at.w - r.r)
    p.y = keep(y + (rnd() * 2 - 1) * 0.35 * loosely, at.y - r.t, at.y + at.h - r.b)
  }
  const loose = shuffled([...Array(n).keys()])
  for (const i of loose) put(i, 1)
  if (!easy) {
    const { shows, touches, covers } = pile(cut, pieces, loose)
    const near = (i: number, far: number) => loose.filter((j) => j !== i && Math.hypot(pieces[i]!.x - pieces[j]!.x, pieces[i]!.y - pieces[j]!.y) < far)
    // With few pieces and plenty of table, slide some together until it looks like a pile.
    let messy = loose.filter(touches).length
    for (let tries = 0; messy < n * MESSY && tries < n * 6; tries++) {
      const i = loose[tries % n]!, p = pieces[i]!, was = { ...p }
      if (touches(i)) continue
      const [j] = near(i, 4).filter((k) => places[k]!.at === places[i]!.at).sort((a, b) => Math.hypot(pieces[a]!.x - p.x, pieces[a]!.y - p.y) - Math.hypot(pieces[b]!.x - p.x, pieces[b]!.y - p.y))
      if (j === undefined) continue
      const q = pieces[j]!, far = Math.hypot(q.x - p.x, q.y - p.y), go = Math.max(0, far - 0.8) / far
      put(i, 0.2, p.x + (q.x - p.x) * go, p.y + (q.y - p.y) * go)
      if ([i, ...near(i, 2)].some((k) => shows(k) < SHOWS)) Object.assign(p, was)
      else messy = loose.filter(touches).length
    }
    // Nothing may be buried. Straighten the pieces on top of any that is, more each time round.
    for (let round = 1; round <= 12; round++) {
      const buried = loose.filter((i) => shows(i) < SHOWS)
      if (!buried.length) break
      for (const i of buried) for (const j of near(i, 2)) if (covers(j, i).size) put(j, 1 - round / 12)
    }
    // Last resort: bring it to the top.
    for (let k = 0; k < n; k++) { const i = loose.find((j) => shows(j) < SHOWS); if (i === undefined) break; lift(loose, i) }
  }
  return { level, mode, seed, aspect, w, h, pieces, loose }
}

/** Brings a piece to the top of the pile. */
export function lift(loose: number[], i: number) {
  const at = loose.indexOf(i)
  if (at >= 0) loose.push(...loose.splice(at, 1))
}

/** The top piece at a point, or else the nearest within `slack`. */
export function pick(z: Puzzle, points: number[][], x: number, y: number, slack: number) {
  let near = -1, least = slack
  for (let k = z.loose.length - 1; k >= 0; k--) {
    const i = z.loose[k]!, q = local(z.pieces[i]!, x, y)
    if (Math.hypot(q.x, q.y) > 1.2 + slack) continue
    if (inside(points[i]!, q.x, q.y)) return i
    const far = Math.max(0, Math.hypot(q.x, q.y) - 0.5)
    if (far < least) { least = far; near = i }
  }
  return near
}

/** An angle between half a turn left and half a turn right. */
export const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
/** The next quarter clockwise. A crooked piece is squared up on the way. */
export const quarter = (a: number) => wrap((Math.floor(a / QUARTER + 1e-6) + 1) * QUARTER)

/** Whether a piece is close enough to click in. `px` is how many pixels wide a piece is on the screen. */
export function clicks(z: Puzzle, cut: Cut, i: number, px: number) {
  const p = z.pieces[i]!, to = home(cut, i)
  return p.up && Math.abs(wrap(p.a)) <= Math.PI / 18 && Math.hypot(p.x - to.x, p.y - to.y) <= Math.min(1 / 3, Math.max(0.12, 6 / px))
}
/** Locks a piece into the picture. */
export function place(z: Puzzle, cut: Cut, i: number) {
  Object.assign(z.pieces[i]!, home(cut, i), { a: 0, up: true })
  z.loose.splice(z.loose.indexOf(i), 1)
}
/** Keeps a piece on the table. */
export function keepOn(z: Puzzle, x: number, y: number) {
  const mx = z.w / 2 - 0.4, my = z.h / 2 - 0.4
  return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) }
}
