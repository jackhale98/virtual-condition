import { featureBounds, zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Vec2 } from '../model/types'
import type { Reseated } from '../model/sides'
import { type CheckedControl, conforms } from './conform'
import { searchSkew, type Skew, skewMost } from './seat'

/** One hole whose place is measured from datums that stop it moving. `reseated` is there when that is not in the order the part seats in. */
export type LocatedBore = { feature: CylinderPattern; frames: readonly CheckedControl[]; reseated?: Reseated }
/**
 * `offset` is how far one end of the axis is from true position where the part is used. `state` is what the
 * drawing measures. When that is in another order, `reseated` has the errors of the sides, and where the
 * two ends of the axis then are.
 */
export type WorstOffset = { margin: number; state: CylinderState; offset: number; limit: number; reseated?: { skew: Skew; ends: readonly [Vec2, Vec2] } }
/** `wall` is the thinnest place between the bore and the outside surface that it is measured from. */
export type WorstWall = { margin: number; state: CylinderState; outer: number; wall: number; limit: number }

export function positionOf({ feature, frames }: LocatedBore) {
  const position = frames.find((f) => f.characteristic === 'position')
  if (feature.centers.length !== 1 || !position?.fixed) throw new Error('This needs one hole that its datums hold in place')
  return position.segment
}

/** Perpendicularity limits the lean, never how far the whole axis is off, so it does not enter here. */
export function offsetClosedForm(bore: LocatedBore, limit: number): number {
  const segment = positionOf(bore)
  const { min, max } = bore.feature.size
  return limit - Math.max(...[min, max].map((size) => zoneDiameter(bore.feature, segment, size))) / 2 - (bore.reseated ? skewMost(bore.reseated) : 0)
}

export function wallClosedForm(bore: LocatedBore & { outer: CylinderPattern }, limit: number): number {
  return (bore.outer.size.min - featureBounds(bore.feature, positionOf(bore)).outer.diameter) / 2 - limit
}

const [SIZES, WAYS] = [5, 12]

const ALL_WAYS = Array.from({ length: WAYS }, (_, w) => Math.PI / 4 + (w / WAYS) * 2 * Math.PI)

/** How far inspection lets the whole axis of a hole of this size go this way, from the middle of its zone. It knows nothing of the formulas above. */
export function pushed({ feature, frames }: LocatedBore, size: number, way: number, slack?: number, [x, y]: Vec2 = [0, 0]): Vec2 {
  const at = (offset: number): Vec2 => [x + offset * Math.cos(way), y + offset * Math.sin(way)]
  const passes = (offset: number) => conforms(feature, frames, [{ size, ends: [at(offset), at(offset)] }], slack)
  let [low, high] = [0, 1]
  while (passes(high)) high *= 2
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (passes(middle)) low = middle
    else high = middle
  }
  return at(low)
}

/** The same for several sizes and directions. */
function furthest(bore: LocatedBore, ways: readonly number[] = ALL_WAYS): { state: CylinderState; offset: number }[] {
  const { min, max } = bore.feature.size
  return Array.from({ length: SIZES }, (_, i) => (i === SIZES - 1 ? max : min + ((max - min) * i) / (SIZES - 1))).flatMap((size) =>
    ways.map((way) => {
      const end = pushed(bore, size, way)
      return { state: { size, ends: [end, end] as const }, offset: Math.hypot(...end) }
    }))
}

const least = <T extends { margin: number }>(all: readonly T[]): T => all.reduce((a, b) => (b.margin < a.margin - 1e-9 ? b : a))

export function searchOffset(bore: LocatedBore, limit: number): WorstOffset {
  positionOf(bore)
  if (!bore.reseated) return least(furthest(bore).map(({ state, offset }) => ({ margin: limit - offset, state, offset, limit })))

  // Wherever the sides take the hole, the drawing may already have let it go that way.
  const { skew, ends } = searchSkew(bore.reseated)
  const far = Math.hypot(...ends[0]) > Math.hypot(...ends[1]) + 1e-9 ? ends[0] : ends[1]
  return least(furthest(bore, [Math.atan2(far[1], far[0])]).map(({ state }) => {
    const used = ([0, 1] as const).map((k): Vec2 => [state.ends[k][0] + ends[k][0], state.ends[k][1] + ends[k][1]]) as [Vec2, Vec2]
    const offset = Math.max(...used.map((e) => Math.hypot(...e)))
    return { margin: limit - offset, state, offset, limit, reseated: { skew, ends: used } }
  }))
}

/** The thinnest wall between a manufactured bore and an outside surface of this size about its datum axis. */
export const wallAround = (outer: number, { size, ends }: CylinderState): number =>
  outer / 2 - size / 2 - Math.max(...ends.map(([x, y]) => Math.hypot(x, y)))

export function searchWall(bore: LocatedBore & { outer: CylinderPattern }, limit: number): WorstWall {
  positionOf(bore)
  const { min, max } = bore.outer.size
  return least([min, max].flatMap((outer) => furthest(bore).map(({ state }) => {
    const wall = wallAround(outer, state)
    return { margin: wall - limit, state, outer, wall, limit }
  })))
}
