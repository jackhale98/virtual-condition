import { mmcSize, zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../model/types'
import { bestFit, EPSILON, type Fit, fits } from './fit'

export { EPSILON }

/** Where the axis of a thread is, `z` above the face that the screws stand on. The thread ends `depth` below it. */
export function threadAxis({ ends: [face, end] }: CylinderState, depth: number, z: number): Vec2 {
  const at = (k: 0 | 1) => face[k] + ((face[k] - end[k]) * z) / depth
  return [at(0), at(1)]
}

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

type Ends = readonly [Vec2, Vec2]
const isEach = (from: Ends | readonly Ends[]): from is readonly Ends[] => Array.isArray(from[0]?.[0])

export type CheckedControl = {
  characteristic: 'position' | 'perpendicularity' | 'straightness'
  /** Straightness only: whether the frame points at the surface, and not at the size dimension. */
  surface?: boolean
  segment: Segment
  /** Position only: whether the datums hold the zones in place. If not, the zones settle on the pattern as well as they can. */
  fixed?: boolean
  /** Position from another hole only: where that puts the middle of the zone, at either face. For a pattern there is one of these for each member. */
  from?: Ends | readonly Ends[]
  /** Position on a thread only: how high its projected zone stands, and how deep the thread goes. The axis is then checked above the face. */
  project?: { height: number; depth: number }
}

/**
 * How far the axis of a feature of this actual size may bend. By Rule #1 it has to fit inside a perfect
 * one at its MMC size, so it may only bend by what it is away from that. Straightness on the size
 * dimension replaces that limit. Straightness on the surface comes on top of it.
 */
export function bendAllowed(feature: CylinderPattern, controls: readonly CheckedControl[], actualSize: number): number {
  const straight = controls.filter((c) => c.characteristic === 'straightness')
  const axis = straight.find((c) => !c.surface)
  const most = axis ? zoneDiameter(feature, axis.segment, actualSize) : Math.abs(mmcSize(feature) - actualSize)
  return Math.min(most, ...straight.filter((c) => c.surface).map((c) => c.segment.value))
}

/** How far the axis of one hole is outside the zone that its datums hold in place, at the end where that is most. Below zero it is inside, and without such a zone there is nothing to miss. */
export function axisMiss(feature: CylinderPattern, controls: readonly CheckedControl[], state: CylinderState | undefined): number {
  if (!state) return -Infinity
  return Math.max(-Infinity, ...controls.flatMap(({ characteristic, segment, fixed, project, from }) => {
    if (characteristic !== 'position' || !fixed || project) return []
    const middle = from && (isEach(from) ? from[0] : from)
    return state.ends.map(([x, y], k) => Math.hypot(x - (middle?.[k]?.[0] ?? 0), y - (middle?.[k]?.[1] ?? 0)) - zoneDiameter(feature, segment, state.size) / 2)
  }))
}

/** Would inspection accept this manufactured pattern? `slack` is only there for rounding. */
export function conforms(
  feature: CylinderPattern,
  controls: readonly CheckedControl[],
  states: readonly CylinderState[],
  slack = EPSILON,
): boolean {
  const { min, max } = feature.size
  if (states.some((s) => s.size < min - slack || s.size > max + slack)) return false

  if (states.some((s) => (s.bow ?? 0) > bendAllowed(feature, controls, s.size) + slack)) return false

  return controls.every(({ characteristic, segment, fixed, project, from }) => {
    if (characteristic === 'straightness') return true
    if (characteristic === 'perpendicularity') {
      // The axis lies in a cylinder square to the face, free to sit anywhere.
      return states.every(({ size, ends: [a, b], bow = 0 }) => {
        const [lean, zone] = [Math.hypot(a[0] - b[0], a[1] - b[1]), zoneDiameter(feature, segment, size)]
        // At MMC the surface may never cross the virtual condition, so a bend uses up some of the lean.
        return lean + (segment.modifier === 'M' ? bow : 0) <= zone + slack
      })
    }
    const inZone = project ? states.map((s): CylinderState => ({ ...s, ends: [threadAxis(s, project.depth, project.height), s.ends[0]] })) : states
    if (fixed) return inZone.every(({ size, ends }, i) => {
      const middle = from && (isEach(from) ? from[i] : from)
      return ends.every(([x, y], k) => Math.hypot(x - (middle?.[k]?.[0] ?? 0), y - (middle?.[k]?.[1] ?? 0)) <= zoneDiameter(feature, segment, size) / 2 + slack)
    })
    // The zones are fixed to each other but, with only a flat face as datum, slide and turn as a group.
    const { points, offsets } = axisEnds(feature.centers, inZone)
    return fits(points, offsets, perEnd(inZone, (s) => zoneDiameter(feature, segment, s.size) / 2))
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
