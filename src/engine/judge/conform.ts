import { zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../model/types'
import { bestFit } from './fit'

/** Exactly zero clearance counts as a fit. This only absorbs rounding in the arithmetic, in mm. */
export const EPSILON = 1e-6

/** Both ends of every axis, listed as separate points, so tilt is checked as well as location. */
function axisEnds(centers: readonly Vec2[], states: readonly CylinderState[]) {
  const points: Vec2[] = []
  const offsets: Vec2[] = []
  states.forEach((state, i) => {
    for (const end of state.ends) {
      points.push(centers[i] as Vec2)
      offsets.push(end)
    }
  })
  return { points, offsets }
}

const perEnd = (states: readonly CylinderState[], f: (s: CylinderState) => number) =>
  states.flatMap((s) => [f(s), f(s)])

export type CheckedControl = { characteristic: 'position' | 'perpendicularity'; segment: Segment }

/** Would inspection accept this manufactured pattern? Datum references are to the flat seating face. */
export function conforms(
  feature: CylinderPattern,
  controls: readonly CheckedControl[],
  states: readonly CylinderState[],
): boolean {
  const { min, max } = feature.size
  if (states.some((s) => s.size < min - EPSILON || s.size > max + EPSILON)) return false

  return controls.every(({ characteristic, segment }) => {
    if (characteristic === 'perpendicularity') {
      // The axis lies in a cylinder square to the face, free to sit anywhere.
      return states.every(({ size, ends: [a, b] }) =>
        Math.hypot(a[0] - b[0], a[1] - b[1]) <= zoneDiameter(feature, segment, size) + EPSILON)
    }
    // The zones are fixed to each other but, with only a flat face as datum, slide and turn as a group.
    const { points, offsets } = axisEnds(feature.centers, states)
    const radii = perEnd(states, (s) => zoneDiameter(feature, segment, s.size) / 2)
    return bestFit(points, offsets, radii).value <= EPSILON
  })
}

/**
 * Does the pattern pass over perfect pins of this diameter, seated on the face?
 *
 * With the pins at the mating part's virtual condition this is exactly the test for assembling with
 * every legal mating part: if the gauge does not pass, some legal mating part jams.
 */
export function passesGauge(centers: readonly Vec2[], states: readonly CylinderState[], pinDiameter: number): boolean {
  const { points, offsets } = axisEnds(centers, states)
  return bestFit(points, offsets, perEnd(states, (s) => (s.size - pinDiameter) / 2)).value <= EPSILON
}
