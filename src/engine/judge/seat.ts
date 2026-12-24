import type { Axis, Reseated, Sides } from '../model/sides'
import type { Vec2 } from '../model/types'
import { createRandom } from './random'

/**
 * How the sides of a real plate are off, in mm over a whole side. `long` is how far the long side leans
 * through the thickness. `end` is how far the end does, and `turn` how far it is off along its own length.
 * The sides themselves are taken as flat.
 */
export type Skew = { long: number; end: number; turn: number }

/** Where a plate lies: small turns about x, y and z, and then a shift. */
export type Pose = { turn: readonly [number, number, number]; shift: readonly [number, number, number] }

/** The order a plate seats in: its face, then its long side, then its end. */
const SEATED: readonly Axis[] = ['z', 'y', 'x']

/**
 * How a plate with these errors lies when it is pushed against its supports in this order. Each turn is
 * stopped by two of the three faces, and the one that comes first decides it.
 */
export function poseFor({ long, end, thickness }: Sides, skew: Skew, order: readonly Axis[]): Pose {
  const [lean, tip, turn] = [skew.long / thickness, skew.end / thickness, skew.turn / end.length]
  const first = (a: Axis, b: Axis) => order.indexOf(a) < order.indexOf(b)
  const [u, v, w] = [first('z', 'y') ? 0 : lean, first('z', 'x') ? 0 : -tip, first('y', 'x') ? 0 : turn]
  // A flat side touches with one of its corners, so its lowest corner says how far the plate moves.
  const lowest = (a: number, along: number, b: number, across: number) => Math.min(0, a * along) + Math.min(0, b * across)
  return {
    turn: [u, v, w],
    shift: [
      0 - lowest(tip + v, thickness, turn - w, end.length),
      0 - lowest(lean - u, thickness, w, long.length),
      0 - lowest(u, end.length, -v, long.length),
    ],
  }
}

/** The errors that can be the worst. How far off a hole is bends only where one of them is zero, so the worst is always at one of these. */
export const cornerSkews = ({ long, end }: Sides): Skew[] => [-long.within, 0, long.within].flatMap((lean) =>
  ([[0, 0], [end.within, 0], [-end.within, 0], [0, end.within], [0, -end.within]] as const).map(([tip, turn]): Skew => ({ long: lean, end: tip, turn })))

/** Where the ends of an axis are when the plate seats, for one that is measured to be exactly at true position. This is the formula. */
export function shiftBy({ sides, order, center: [x, y] }: Reseated, skew: Skew): readonly [Vec2, Vec2] {
  const [measured, seated] = [poseFor(sides, skew, order), poseFor(sides, skew, SEATED)]
  const at = ({ turn: [u, v, w], shift }: Pose, z: number): Vec2 => [shift[0] + v * z - w * y, shift[1] + w * x - u * z]
  const end = (z: number): Vec2 => {
    const [a, b] = [at(measured, z), at(seated, z)]
    return [b[0] - a[0], b[1] - a[1]]
  }
  return [end(0), end(sides.thickness)]
}

/** The most that the way it is measured can add to how far off a hole is where the plate seats. */
export const skewMost = (seat: Reseated): number =>
  Math.max(...cornerSkews(seat.sides).flatMap((skew) => shiftBy(seat, skew).map((end) => Math.hypot(...end))))

type Vec3 = readonly [number, number, number]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const less = (a: Vec3, b: Vec3, by: number): Vec3 => [a[0] - by * b[0], a[1] - by * b[1], a[2] - by * b[2]]

/** A real plate: which way each of its three faces looks, and where their corners are. */
function plate({ long, end, thickness }: Sides, skew: Skew) {
  const [w, h, t] = [long.length, end.length, thickness]
  const corners = (first: number, second: number, at: (a: number, b: number) => Vec3) =>
    [0, first].flatMap((a) => [0, second].map((b) => at(a, b)))
  return {
    faces: { z: [0, 0, 1], y: [0, 1, -skew.long / t], x: [1, -skew.turn / h, -skew.end / t] } satisfies Record<Axis, Vec3>,
    corners: {
      z: corners(w, h, (x, y) => [x, y, 0]),
      y: corners(w, t, (x, z) => [x, (skew.long / t) * z, z]),
      x: corners(h, t, (y, z) => [(skew.end / t) * z + (skew.turn / h) * y, y, z]),
    } satisfies Record<Axis, Vec3[]>,
  }
}

/** Three square directions, the first along the first face, the next as near to the second as that leaves it, and so on. */
function squareOff(faces: Record<Axis, Vec3>, order: readonly Axis[]): Record<Axis, Vec3> {
  const done: Vec3[] = []
  const axes = order.map((axis) => {
    const rest = done.reduce((left, by) => less(left, by, dot(left, by)), faces[axis])
    const unit = less([0, 0, 0], rest, -1 / Math.hypot(...rest))
    done.push(unit)
    return [axis, unit] as const
  })
  return Object.fromEntries(axes) as Record<Axis, Vec3>
}

/** What inspection does with the plate: pushes it against three square supports in order, and measures from those. */
function measure({ faces, corners }: ReturnType<typeof plate>, order: readonly Axis[]) {
  const axes = squareOff(faces, order)
  const from = (axis: Axis) => Math.min(...corners[axis].map((corner) => dot(axes[axis], corner)))
  const [x0, y0, z0] = [from('x'), from('y'), from('z')]
  return {
    seen: (p: Vec3): Vec3 => [dot(axes.x, p) - x0, dot(axes.y, p) - y0, dot(axes.z, p) - z0],
    /** The place on the plate that is measured as this. */
    back: ([x, y, z]: Vec3): Vec3 => less(less(less([0, 0, 0], axes.x, -(x + x0)), axes.y, -(y + y0)), axes.z, -(z + z0)),
    width: (axis: Axis) => {
      const all = corners[axis].map((corner) => dot(axes[axis], corner))
      return Math.max(...all) - Math.min(...all)
    },
  }
}

/**
 * The search works on a plate with errors this much smaller, and scales the result back. What the errors do
 * to each other then vanishes, which every tolerance calculation leaves out as well.
 */
const SMALL = 1e-6
const scaled = ({ long, end, turn }: Skew, by: number): Skew => ({ long: long * by, end: end * by, turn: turn * by })

/** Where the ends of an axis are when the plate seats, for one that is measured to be exactly at true position. */
export function skewShift({ sides, order, center: [x, y] }: Reseated, skew: Skew, scale = SMALL): readonly [Vec2, Vec2] {
  const real = plate(sides, scaled(skew, scale))
  const [measured, seated] = [measure(real, order), measure(real, SEATED)]
  const end = (z: number): Vec2 => {
    const [seenX, seenY] = seated.seen(measured.back([x, y, z]))
    return [(seenX - x) / scale, (seenY - y) / scale]
  }
  return [end(0), end(sides.thickness)]
}

/** Do the frames on the two sides accept them? */
function accepted(sides: Sides, skew: Skew): boolean {
  const { width } = measure(plate(sides, scaled(skew, SMALL)), SEATED)
  return width('y') <= sides.long.within * SMALL && width('x') <= sides.end.within * SMALL
}

export type SkewSearch = { starts?: 'corners' | 'random'; count?: number; seed?: number }
export type WorstSkew = { skew: Skew; ends: readonly [Vec2, Vec2]; shift: number }

/** As far as the frames let the sides go in these directions. It asks the frames what they accept, and knows nothing of the formula. */
function furthest(sides: Sides, lean: number, angle: number | undefined): Skew {
  const push = (at: (by: number) => Skew) => {
    let [low, high] = [0, 1]
    while (accepted(sides, at(high))) high *= 2
    for (let i = 0; i < 45; i++) {
      const middle = (low + high) / 2
      if (accepted(sides, at(middle))) low = middle
      else high = middle
    }
    return low
  }
  const long = lean === 0 ? 0 : lean * push((by) => ({ long: by, end: 0, turn: 0 }))
  if (angle === undefined) return { long, end: 0, turn: 0 }
  const off = push((by) => ({ long: 0, end: by * Math.cos(angle), turn: by * Math.sin(angle) }))
  return { long, end: off * Math.cos(angle), turn: off * Math.sin(angle) }
}

const WAYS = [undefined, ...Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4)]
/** Sides as far off as their frames let them be, every way that is worth a look, found by asking those frames. */
export const furthestSkews = (sides: Sides): Skew[] => [0, 1, -1].flatMap((lean) => WAYS.map((way) => furthest(sides, lean, way)))

/** The errors of the sides that move the hole the most. */
export function searchSkew(seat: Reseated, { starts = 'corners', count = 6, seed = 1 }: SkewSearch = {}): WorstSkew {
  const { sides } = seat
  const look = (skew: Skew): WorstSkew => {
    const ends = skewShift(seat, skew)
    return { skew, ends, shift: Math.max(...ends.map((e) => Math.hypot(...e))) }
  }
  const better = (a: WorstSkew, b: WorstSkew) => (b.shift > a.shift + 1e-9 ? b : a)

  if (starts === 'corners') return furthestSkews(sides).map(look).reduce(better)
  const random = createRandom(seed)
  return Array.from({ length: count }, () => {
    let [lean, angle] = [2 * random() - 1, 2 * Math.PI * random()]
    let best = look(furthest(sides, lean, angle))
    for (let step = 0.5; step > 1e-4; step /= 2) {
      for (let moved = true; moved;) {
        moved = false
        for (const [a, b] of [[step, 0], [-step, 0], [0, step], [0, -step]] as const) {
          const next = [Math.max(-1, Math.min(1, lean + a)), angle + b] as const
          const found = look(furthest(sides, ...next))
          if (found.shift > best.shift + 1e-9) [best, lean, angle, moved] = [found, ...next, true]
        }
      }
    }
    return best
  }).reduce(better)
}
