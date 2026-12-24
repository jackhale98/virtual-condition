import { featureBounds, zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Vec2 } from '../model/types'
import { type CheckedControl, conforms } from './conform'

/** One hole whose place is measured from datums that stop it moving. */
export type LocatedBore = { feature: CylinderPattern; frames: readonly CheckedControl[] }
/** `offset` is how far one end of the axis is from true position. */
export type WorstOffset = { margin: number; state: CylinderState; offset: number; limit: number }
/** `wall` is the thinnest place between the bore and the outside surface that it is measured from. */
export type WorstWall = { margin: number; state: CylinderState; outer: number; wall: number; limit: number }

function positionOf({ feature, frames }: LocatedBore) {
  const position = frames.find((f) => f.characteristic === 'position')
  if (feature.centers.length !== 1 || !position?.fixed) throw new Error('This needs one hole that its datums hold in place')
  return position.segment
}

/** Perpendicularity limits the lean, never how far the whole axis is off, so it does not enter here. */
export function offsetClosedForm(bore: LocatedBore, limit: number): number {
  const segment = positionOf(bore)
  const { min, max } = bore.feature.size
  return limit - Math.max(...[min, max].map((size) => zoneDiameter(bore.feature, segment, size))) / 2
}

export function wallClosedForm(bore: LocatedBore & { outer: CylinderPattern }, limit: number): number {
  return (bore.outer.size.min - featureBounds(bore.feature, positionOf(bore)).outer.diameter) / 2 - limit
}

const [SIZES, WAYS] = [5, 12]

/** For several sizes and directions, how far inspection lets the axis go. It knows nothing of the formulas above. */
function furthest({ feature, frames }: LocatedBore): { state: CylinderState; offset: number }[] {
  const { min, max } = feature.size
  return Array.from({ length: SIZES }, (_, i) => (i === SIZES - 1 ? max : min + ((max - min) * i) / (SIZES - 1))).flatMap((size) =>
    Array.from({ length: WAYS }, (_, w) => {
      const angle = Math.PI / 4 + (w / WAYS) * 2 * Math.PI
      const at = (offset: number): CylinderState => {
        const end: Vec2 = [offset * Math.cos(angle), offset * Math.sin(angle)]
        return { size, ends: [end, end] }
      }
      let [low, high] = [0, 1]
      while (conforms(feature, frames, [at(high)])) high *= 2
      for (let i = 0; i < 40; i++) {
        const middle = (low + high) / 2
        if (conforms(feature, frames, [at(middle)])) low = middle
        else high = middle
      }
      return { state: at(low), offset: low }
    }))
}

const least = <T extends { margin: number }>(all: readonly T[]): T => all.reduce((a, b) => (b.margin < a.margin - 1e-9 ? b : a))

export function searchOffset(bore: LocatedBore, limit: number): WorstOffset {
  positionOf(bore)
  return least(furthest(bore).map(({ state, offset }) => ({ margin: limit - offset, state, offset, limit })))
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
