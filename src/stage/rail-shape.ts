import type { CylinderState } from '../engine'
import type { RailBody } from '../parts/rails'

/** A bore as it is drawn: its radius, and how far its middle is above the axis of the rail at the end where the drill went in, and at the other end. */
export type Drilled = { radius: number; up: readonly [number, number] }

/**
 * The outside of a rail is drawn as it is, and everything about its bore larger than it is, measured from the smallest
 * bore on the axis. All of that is made larger alike, so the bore gets past the circle that it has to stay in exactly
 * when the wall is too thin.
 */
export function railShape(body: RailBody, limit: number, /** The furthest off that a bore is ever shown. */ most: number) {
  const { outside, bore } = body
  const least = bore.size.min / 2
  const factor = Math.max(1, Math.floor((outside.size.min / 2 - 0.6 - least) / ((bore.size.max - bore.size.min) / 2 + most)))
  const radius = (size: number) => least + (factor * (size - bore.size.min)) / 2
  const length = (real: number) => factor * real
  return {
    body, factor, radius, length, most,
    /** The circle around the axis that the bore has to stay in, on the rail with the smallest outside. */
    keep: least + factor * (outside.size.min / 2 - limit - least),
    /**
     * A drill goes in where it should and drifts from there. So a bore that is off is shown on the axis at the first end,
     * and off by all of it at the other, straight toward the outlets, where a rail can be seen to split.
     */
    drilled: (size: number, off: number): Drilled => ({ radius: radius(size), up: [0, length(off)] }),
  }
}
export type RailShape = ReturnType<typeof railShape>

/** How far off a bore is at the worse of its two ends. */
export const offOf = ({ ends }: CylinderState): number => Math.max(...ends.map((e) => Math.hypot(...e)))
/** A bore of this size that has drifted this far. It is just as far off as one that is off all the way along, and leaves the same wall. */
export const drifted = (size: number, off: number): CylinderState => ({ size, ends: [[0, 0], [0, off]] })
