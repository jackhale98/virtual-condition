import { profileZone } from '../bounds/profile'
import type { EdgeState, SizeLimits, Vec2 } from '../model/types'
import { inspectEdge, type ProfileFrame } from './edge'

/**
 * Two of the same part, one of them turned over, that close around something round. Each has a half-round groove for
 * it in the face where they meet, and they are held in line with each other. `holds` is what goes between them, and
 * `play` how much wider than that the space may be, measured straight across.
 */
export type Shells = { radius: number; stations: number; frame: ProfileFrame; holds: SizeLimits; play: number }
export type Halves = readonly [EdgeState, EdgeState]
/**
 * `size` is what lies in them where they are worst: the largest when they don't shut, or the smallest when that rattles.
 * `room` is the largest that would fit, `wide` how far it is across where that is most, and `open` how far apart they stay.
 */
export type WorstShells = { margin: number; why: 'tight' | 'loose'; halves: Halves; size: number; room: number; wide: number; open: number; limit: number }

/** The zones are part of one circle around the true axis, so what is left between them is as wide as its two edges say. */
export function shellsClosedForm({ radius, frame, holds, play }: Shells): number {
  const { outside, inside } = profileZone(frame)
  return Math.min(2 * (radius - outside) - holds.max, play - (2 * (radius + inside) - holds.min))
}

/** Where the surface of both halves is, looking along the groove. Metal toward the middle counts as outside the true profile. */
export function surfaceOf(radius: number, [lower, upper]: Halves, open = 0): Vec2[] {
  const at = (offsets: EdgeState, side: 1 | -1, lift: number) => offsets.map((d, i): Vec2 => {
    const a = (i / (offsets.length - 1)) * Math.PI
    return [(radius - d) * Math.cos(a), side * (radius - d) * Math.sin(a) + lift]
  })
  return [...at(lower, -1, 0), ...at(upper, 1, open)]
}

/** How wide the largest circle is that has none of these points in it. It touches three of them, and they are on all sides of it. */
export function largestInside(points: readonly Vec2[]): number {
  let best = 0
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) for (let k = j + 1; k < points.length; k++) {
    const [a, b, c] = [points[i], points[j], points[k]] as [Vec2, Vec2, Vec2]
    const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]]
    const d = 2 * (bx * cy - by * cx)
    if (Math.abs(d) < 1e-9) continue
    const [x, y] = [(cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d, (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d]
    const radius = Math.hypot(x, y)
    if (radius <= best) continue
    // Its middle has to be between the three, or it could still grow by moving away from them.
    const within = [cross(bx, by, x, y), cross(cx - bx, cy - by, x - bx, y - by), cross(-cx, -cy, x - cx, y - cy)]
    if (Math.min(...within) < -1e-7 && Math.max(...within) > 1e-7) continue
    if (points.every((p) => Math.hypot(p[0] - a[0] - x, p[1] - a[1] - y) >= radius - 1e-9)) best = radius
  }
  return 2 * best
}
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx

/** The largest round thing that fits between two halves which are this far apart. */
export const roomFor = (radius: number, halves: Halves, open = 0): number => largestInside(surfaceOf(radius, halves, open))

/** How far apart the two faces stay with this between them. */
export function openBy(radius: number, halves: Halves, size: number): number {
  if (roomFor(radius, halves) >= size - 1e-9) return 0
  let [low, high] = [0, size]
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (roomFor(radius, halves, middle) >= size) high = middle
    else low = middle
  }
  return high
}

/** How far it is across the space at its widest, measured from one half to the other. */
export const widest = (radius: number, [lower, upper]: Halves): number => Math.max(...lower.map((d, i) => 2 * radius - d - (upper[upper.length - 1 - i] ?? 0)))

/** The furthest that inspection lets a whole groove go one way. It is asked, and not worked out. */
function furthest(frame: ProfileFrame, side: 1 | -1): number {
  let [good, bad] = [0, 1]
  while (inspectEdge(frame, [side * bad])) bad *= 2
  for (let i = 0; i < 40; i++) {
    const middle = (good + bad) / 2
    if (inspectEdge(frame, [side * middle])) good = middle
    else bad = middle
  }
  return side * good
}

/** Puts together halves of several shapes, each as far as inspection lets it go, and tries what has to lie between them. It knows nothing of the formula. */
export function searchShells({ radius, stations, frame, holds, play }: Shells): WorstShells {
  const [high, low] = [furthest(frame, 1), furthest(frame, -1)]
  const shape = (up: (i: number) => boolean): EdgeState => Array.from({ length: stations }, (_, i) => (up(i) ? high : low))
  const shapes = [shape(() => true), shape(() => false), shape((i) => i % 2 === 0), shape((i) => i < stations / 2)]
  return shapes.flatMap((a) => shapes.map((b): WorstShells => {
    const halves: Halves = [a, b]
    const [room, wide] = [roomFor(radius, halves), widest(radius, halves)]
    const [shuts, still] = [room - holds.max, play - (wide - holds.min)]
    const why = shuts <= still ? 'tight' as const : 'loose' as const
    return { margin: Math.min(shuts, still), why, halves, size: why === 'tight' ? holds.max : holds.min, room, wide, open: 0, limit: play }
  })).reduce<WorstShells[]>(([best], next) => [!best || next.margin < best.margin - 1e-9 ? next : best], [])
    .map((worst) => ({ ...worst, open: worst.why === 'tight' ? openBy(radius, worst.halves, holds.max) : 0 }))[0] as WorstShells
}

/** Whether one half leaves it the room it needs and no more than it may have, where that belongs. The other half can be off too. */
export function shellWorks({ radius, holds, play }: Pick<Shells, 'radius' | 'holds' | 'play'>, offsets: EdgeState, slack: number): boolean {
  return offsets.every((d) => 2 * (radius - d) >= holds.max - slack && 2 * (radius - d) <= holds.min + play + slack)
}
