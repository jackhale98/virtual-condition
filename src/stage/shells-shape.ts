import type { EdgeState, Half, SizeLimits, Vec2 } from '../engine'
import { acrossBarrel, type HalfBody, halfCircle } from '../parts/halves'
import { offsetAt } from './edge-shape'
import { offsetOutline } from './outlines'

/*
 * Two halves of a housing around something round, with every error drawn larger. Everything here is measured from the
 * axis of the groove: sideways toward the top of the housing, and up out of the open face of the half that lies on its back.
 */

/** Where the middle of the groove really is at one end of it, in mm on the stage: sideways, and up. */
export type Off = Vec2
/** A groove as drawn: how far each station is outside its true profile, in real mm, and where its middle is at both ends. */
export type Groove = { offsets: EdgeState; at?: readonly [Off, Off] | undefined }
export type ShellsShape = ReturnType<typeof shellsShape>

const FACTORS = [20, 10, 5, 2, 1]
/** The least that is left of the wall around the groove, and of the groove's own radius. */
const [WALL, LEAST] = [1.6, 0.66]

/** `outside` and `inside` are the furthest that anything in the picture is from the true profile. */
export function shellsShape(body: HalfBody, motor: SizeLimits | undefined, { outside, inside }: { outside: number; inside: number }) {
  const { half: { barrel }, cradle, high } = body
  /** What is not drawn larger, so that the picture shows how much everything differs from it. */
  const base = motor ? motor.max / 2 : cradle.radius
  const most = Math.min(barrel.wide / 2, high) - WALL - base
  const factor = FACTORS.find((k) => k * (cradle.radius + inside - base) <= most && k * (outside + base - cradle.radius) <= base * (1 - LEAST)) ?? 1
  const drawn = (radius: number) => base + factor * (radius - base)
  const last = cradle.stations - 1

  /** The radius of the groove as drawn, from its rim at the top of the housing, 0, to its other rim, 1. */
  const radiusAt = (offsets: EdgeState) => (share: number) => drawn(cradle.radius - offsetAt(offsets, share * last))
  /** The groove's surface at one end, always starting and ending in the open face. */
  const arc = (radius: (share: number) => number, at: Off | undefined): Vec2[] => {
    const plain = halfCircle(radius)
    if (!at) return plain
    const moved = plain.map(([s, z]): Vec2 => [s + at[0], Math.min(0, z + at[1])])
    const [first, end] = [moved[0] as Vec2, moved.at(-1) as Vec2]
    return [[first[0], 0], ...moved, [end[0], 0]]
  }
  const arcs = ({ offsets, at }: Groove): [Vec2[], Vec2[]] => [arc(radiusAt(offsets), at?.[0]), arc(radiusAt(offsets), at?.[1])]
  /** The same distance off the true profile all the way around. */
  const even = (offset: number): EdgeState => Array.from({ length: cradle.stations }, () => offset)

  return {
    body, factor, base, drawn, arcs, even,
    /** The metal around the groove, cut across. */
    across: (surface: readonly Vec2[], grown = 0): Vec2[] => acrossBarrel(barrel.wide + 2 * grown, high, surface),
    /** The band that the groove has to stay in, at both ends of it. */
    zone: (limits: { outside: number; inside: number }, at?: Groove['at']): [Vec2[], Vec2[]] => {
      const [near, far] = [halfCircle(() => drawn(cradle.radius - limits.outside)), halfCircle(() => drawn(cradle.radius + limits.inside))]
      return [0, 1].map((end) => { const [s, z] = at?.[end] ?? [0, 0]; return [...far, ...[...near].reverse()].map(([a, b]): Vec2 => [a + s, b + z]) }) as [Vec2[], Vec2[]]
    },
  }
}

/** How high the middle of something round comes to rest in a groove. Below 0 it has gone past halfway in. */
export function restsAt(surface: readonly Vec2[], radius: number): number {
  return Math.max(-radius, ...surface.flatMap(([s, z]) => (Math.abs(s) < radius ? [z + Math.sqrt(radius ** 2 - s ** 2)] : [])))
}

/** How two halves close around something of this radius, as drawn: how far apart they stay, and where its middle is. The other half is turned over. */
export function closed(lower: readonly Vec2[], upper: readonly Vec2[], radius: number): { open: number; rests: number } {
  const [below, above] = [restsAt(lower, radius), restsAt(upper, radius)]
  return { open: Math.max(0, below + above), rests: below }
}

/** The same half with all of its outside this much further out, or in when that is negative. */
export function grown({ barrel, grip }: Half, by: number): Half {
  const corners = grip.map(([x, y]): Vec2 => [x, y])
  const moved = offsetOutline(corners, by)
  return {
    barrel: { from: barrel.from - by, to: barrel.to + by, wide: barrel.wide + 2 * by, round: Math.max(0, barrel.round + by) },
    grip: moved.map(([x, y], i) => {
      const [[ax, ay], [bx, by_], [cx, cy]] = [corners.at(i - 1), corners[i], corners[(i + 1) % corners.length]] as [Vec2, Vec2, Vec2]
      // A corner that points outward gets rounder as the part grows, and one that points inward gets sharper.
      const outward = (bx - ax) * (cy - by_) - (by_ - ay) * (cx - bx) > 0
      const radius = grip[i]?.[2] ?? 0
      return [x, y, radius === 0 ? 0 : Math.max(0.5, radius + (outward ? by : -by))] as const
    }),
  }
}
