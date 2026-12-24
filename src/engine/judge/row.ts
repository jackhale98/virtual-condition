import { featureBounds } from '../bounds/bounds'
import type { CylinderState, Vec2 } from '../model/types'
import type { Reseated } from '../model/sides'
import { type LocatedBore, positionOf, pushed } from './bore'
import { cornerSkews, furthestSkews, shiftBy, type Skew, skewShift } from './seat'

/**
 * Three of the same part in a row, with one straight pin through the same hole in each. `seat` is how the
 * drawing measures that hole. Where the parts are used, each of them lies on its face, against its long
 * side and then against its end, and those places are in line.
 *
 * It is enough to look at two parts and a pin that stands square to them. Take the two worst ones that
 * there are, put the same part at both ends of the row and the other one between them. If a pin that leans
 * goes through, then so does one halfway between where it is at the two ends, and that one stands square.
 * No third part can make it worse: a place that is good for the first and the second, and one that is good
 * for the third and the second, are the two ends of a pin that goes through all three.
 */
export type Row = { bore: LocatedBore; seat: Reseated; pin: number }

/** One part as it was made: its hole as the drawing measures it, how its sides are off, and where the ends of the hole are where the part is used. */
export type Mounted = { state: CylinderState; skew: Skew; ends: readonly [Vec2, Vec2] }
/** `fits` is the largest pin that still goes through. The first part stands at both ends of the row, and the second between them. */
export type WorstRow = { margin: number; pin: number; fits: number; brackets: readonly [Mounted, Mounted] }

type Circle = { center: Vec2; radius: number }
const apart = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The smallest circle around some points. Two of them are across it, or three of them are on it. */
export function enclosing(points: readonly Vec2[]): Circle {
  const [first] = points
  if (!first) throw new Error('No circle goes around nothing')
  const holds = ({ center, radius }: Circle) => points.every((p) => apart(p, center) <= radius + 1e-12 + 1e-9 * radius)
  const pairs = points.flatMap((a, i) => points.slice(i + 1).map((b): Circle => ({ center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], radius: apart(a, b) / 2 })))
  const threes = points.flatMap((a, i) => points.slice(i + 1).flatMap((b, j) => points.slice(i + j + 2).flatMap((c): Circle[] => {
    const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]]
    const d = 2 * (bx * cy - by * cx)
    if (Math.abs(d) < 1e-15) return []
    const [x, y] = [(cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d]
    return [{ center: [a[0] + x, a[1] + y], radius: Math.hypot(x, y) }]
  })))
  return [{ center: first, radius: 0 }, ...pairs, ...threes].filter(holds).reduce((a, b) => (b.radius < a.radius ? b : a))
}

/**
 * What the zone leaves open for a pin, less whatever the way the part is measured adds. The points that
 * decide are pushed straight out by half a zone each, so the two simply add up. How far a hole is moved
 * bends only at the corners, and the circle around some points is largest at a corner too.
 */
export function rowClosedForm({ bore, seat, pin }: Row): number {
  const ends = cornerSkews(seat.sides).map((skew) => shiftBy(seat, skew))
  const most = Math.max(...ends.flatMap((a, i) => ends.slice(i).map((b) => enclosing([...a, ...b]).radius)))
  return featureBounds(bore.feature, positionOf(bore)).inner.diameter - 2 * most - pin
}

const GOLD = (Math.sqrt(5) - 1) / 2
type Hole = { at: Vec2; radius: number }
/** The largest straight pin that goes through all of these, and where. The room only ever falls off to all sides of the best place, so closing in on it finds it. */
function largestPin(holes: readonly Hole[]): { radius: number; at: Vec2 } {
  const room = (x: number, y: number) => Math.min(...holes.map((h) => h.radius - Math.hypot(x - h.at[0], y - h.at[1])))
  const best = (f: (v: number) => number, low: number, high: number): number => {
    let [a, b] = [low, high]
    let [p, q] = [b - GOLD * (b - a), a + GOLD * (b - a)]
    let [fp, fq] = [f(p), f(q)]
    for (let i = 0; i < 46; i++) {
      if (fp < fq) {
        ;[a, p, fp] = [p, q, fq]
        q = a + GOLD * (b - a)
        fq = f(q)
      } else {
        ;[b, q, fq] = [q, p, fp]
        p = b - GOLD * (b - a)
        fp = f(p)
      }
    }
    return (a + b) / 2
  }
  const [x0, x1, y0, y1] = ([0, 1] as const).flatMap((k) => { const all = holes.map((h) => h.at[k]); return [Math.min(...all) - 1e-3, Math.max(...all) + 1e-3] }) as [number, number, number, number]
  const across = (x: number) => best((y) => room(x, y), y0, y1)
  const x = best((v) => room(v, across(v)), x0, x1)
  const y = across(x)
  return { radius: room(x, y), at: [x, y] }
}

const SIZES = 5

/** It puts real parts against their supports, lets inspection say how far each hole may go, and tries pins. It knows nothing of the formula. */
export function searchRow({ bore, seat, pin }: Row): WorstRow {
  positionOf(bore)
  const { size: { min, max } } = bore.feature
  // The ones that are off the most come first, so that those are shown where several are just as bad.
  const all = furthestSkews(seat.sides).map((skew) => ({ skew, moved: skewShift(seat, skew) })).sort((a, b) => far(b.skew) - far(a.skew))
  const { of, middle } = worstPair(all)

  /** Away from the pin, or where all the holes are in one place, the two parts away from each other. */
  const ways = of.map(({ moved }, i) => moved.map(([x, y]) => (Math.hypot(x - middle[0], y - middle[1]) < 1e-7 ? Math.PI / 4 + i * Math.PI : Math.atan2(y - middle[1], x - middle[0]))))
  return Array.from({ length: SIZES }, (_, i) => (i === SIZES - 1 ? max : min + ((max - min) * i) / (SIZES - 1))).map((size): WorstRow => {
    const brackets = of.map(({ skew, moved }, k): Mounted => {
      const state: CylinderState = { size, ends: (ways[k] as number[]).map((way) => pushed(bore, size, way)) as [Vec2, Vec2] }
      return { state, skew, ends: ([0, 1] as const).map((e): Vec2 => [state.ends[e][0] + moved[e][0], state.ends[e][1] + moved[e][1]]) as [Vec2, Vec2] }
    }) as [Mounted, Mounted]
    const fits = 2 * largestPin(brackets.flatMap((b) => b.ends.map((at) => ({ at, radius: size / 2 })))).radius
    return { margin: fits - pin, pin, fits, brackets }
  }).reduce((a, b) => (b.margin < a.margin - 1e-9 ? b : a))
}

type Moved = { skew: Skew; moved: readonly [Vec2, Vec2] }
/** The two parts that leave a pin the least room, if every hole were measured to be where it belongs. */
function worstPair(all: readonly Moved[]): { of: readonly [Moved, Moved]; middle: Vec2 } {
  const [first] = all
  if (!first) throw new Error('There are no parts to look at')
  const same = (a: Moved, b: Moved) => a.moved.every((p, i) => apart(p, b.moved[i as 0 | 1]) < 1e-9)
  const different = all.filter((a, i) => all.findIndex((b) => same(a, b)) === i)
  // Where the sides change nothing, the two shown are still off, and opposite ways, so that everyone can see that they do not.
  if (different.length === 1) return { of: [first, all.find((a) => a.skew.long * first.skew.long < 0) ?? first], middle: first.moved[0] }
  const pairs = different.flatMap((a, i) => different.slice(i).map((b) => {
    const points = [...a.moved, ...b.moved]
    return { of: [a, b] as const, points, wide: Math.max(...points.flatMap((p) => points.map((q) => apart(p, q)))) }
  }))
  // The circle around some points is at least as wide as the two that are furthest apart, and at most 2/√3 times that.
  const least = Math.max(...pairs.map((p) => p.wide))
  return pairs.filter((p) => (2 / Math.sqrt(3)) * p.wide > least - 1e-9)
    .map(({ of, points }) => ({ of, ...largestPin(points.map((at) => ({ at, radius: 0 }))) }))
    .map(({ of, at, radius }) => ({ of, middle: at, radius })).reduce((a, b) => (b.radius < a.radius - 1e-9 ? b : a))
}

const far = ({ long, end, turn }: Skew) => Math.abs(long) + Math.abs(end) + 0.5 * Math.abs(turn)
