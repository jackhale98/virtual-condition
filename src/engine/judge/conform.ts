import { zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../model/types'
import { bestFit, EPSILON, type Fit, fits } from './fit'

export { EPSILON }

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

export type CheckedControl = {
  characteristic: 'position' | 'perpendicularity'
  segment: Segment
  /** Position only: whether the datums hold the zones in place. If not, the zones settle on the pattern as well as they can. */
  fixed?: boolean
}

/** Would inspection accept this manufactured pattern? */
export function conforms(
  feature: CylinderPattern,
  controls: readonly CheckedControl[],
  states: readonly CylinderState[],
): boolean {
  const { min, max } = feature.size
  if (states.some((s) => s.size < min - EPSILON || s.size > max + EPSILON)) return false

  return controls.every(({ characteristic, segment, fixed }) => {
    if (characteristic === 'perpendicularity') {
      // The axis lies in a cylinder square to the face, free to sit anywhere.
      return states.every(({ size, ends: [a, b] }) =>
        Math.hypot(a[0] - b[0], a[1] - b[1]) <= zoneDiameter(feature, segment, size) + EPSILON)
    }
    if (fixed) return states.every(({ size, ends }) => ends.every(([x, y]) => Math.hypot(x, y) <= zoneDiameter(feature, segment, size) / 2 + EPSILON))
    // The zones are fixed to each other but, with only a flat face as datum, slide and turn as a group.
    const { points, offsets } = axisEnds(feature.centers, states)
    return fits(points, offsets, perEnd(states, (s) => zoneDiameter(feature, segment, s.size) / 2))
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
  return fits(points, offsets, perEnd(states, (s) => (s.size - pinDiameter) / 2))
}

/** The movement that lines up holes over pins as well as possible. `value` is the overlap left on radius. */
export function lineUp(centers: readonly Vec2[], holes: readonly CylinderState[], pins: readonly CylinderState[]): Fit {
  const { points, offsets } = axisEnds(centers, holes.map(({ size, ends: [a, b] }, i) => {
    const [pa, pb] = (pins[i] as CylinderState).ends
    return { size, ends: [[a[0] - pa[0], a[1] - pa[1]], [b[0] - pb[0], b[1] - pb[1]]] }
  }))
  return bestFit(points, offsets, holes.flatMap((h, i) => {
    const clearance = (h.size - (pins[i] as CylinderState).size) / 2
    return [clearance, clearance]
  }))
}

/** How far the worst axis lies outside its zone, on radius, once the zones have settled on the pattern as well as they can. */
export function outsideZone(feature: CylinderPattern, segment: Segment, states: readonly CylinderState[]): number {
  const { points, offsets } = axisEnds(feature.centers, states)
  return Math.max(0, bestFit(points, offsets, perEnd(states, (s) => zoneDiameter(feature, segment, s.size) / 2)).value)
}
