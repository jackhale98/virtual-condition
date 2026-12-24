import { featureBounds, lmcSize, mmcSize, zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../model/types'
import { lineUp } from './conform'
import { pushed, requireMatch, type SearchOptions, searchPushes, settle, type WorstPair } from './worst'

export type Plate = { feature: CylinderPattern; frame: Segment }

/**
 * Loose bolts through matching holes in two plates that lie face to face. The bolts stand square to the
 * plates, because their heads seat on one of them.
 */
export type BoltedPair = { first: Plate; second: Plate; bolt: number }

/**
 * Here a margin is on the bolt: how much thicker every bolt could be and still pass through the worst
 * legal plates. `holes` are those of the first plate, `under` those of the second, and `pins` the bolts.
 */
export type WorstBolts = WorstPair & { under: CylinderState[] }

function requireBolts({ first, second }: BoltedPair): void {
  requireMatch(first.feature, second.feature)
  if (first.feature.centers.length < 2) throw new Error('Two plates on a single bolt can always slide into line. That is not judged yet.')
}

/**
 * A hole pushed one way over a hole pushed the other leaves an opening midway between the two boundaries.
 * This is the floating fastener formula: with equal holes and equal zones, the tolerance on each plate is
 * the whole clearance between hole and bolt. No opening is wider than the smaller hole.
 */
export function boltsClosedForm(pair: BoltedPair): number {
  requireBolts(pair)
  const { first, second, bolt } = pair
  const [a, b] = [first, second].map(({ feature, frame }) => featureBounds(feature, frame).inner.diameter) as [number, number]
  return Math.min((a + b) / 2, first.feature.size.min, second.feature.size.min) - bolt
}

export function searchBolts(pair: BoltedPair, options: SearchOptions = {}): WorstBolts {
  requireBolts(pair)
  const { first, second, bolt } = pair
  const { centers } = first.feature
  const sizes = ({ feature, frame }: Plate) => [mmcSize(feature), lmcSize(feature)].map((size) => ({ size, push: zoneDiameter(feature, frame, size) / 2, room: (size - bolt) / 2 }))
  const choices = sizes(second).flatMap((under) => sizes(first).map((over) => ({ under, over, push: under.push + over.push, clearance: under.room + over.room })))
  const { angles, at } = searchPushes(centers, choices, options)
  const { value, movement, contacts } = settle(centers, angles, at)

  const holes = pushed(angles, at.over.size, -at.over.push)
  const under = pushed(angles, at.under.size, at.under.push)
  const pins = standBolts(centers, holes, under, bolt, movement)
  // A bolt also has to enter each hole by itself.
  const smallest = Math.min(first.feature.size.min, second.feature.size.min) - bolt
  return { margin: Math.min(-value, smallest), holes, under, pins, movement, contacts }
}

/** Where loose bolts end up between two plates: each stays inside its lower hole and leans toward the upper one, sharing the play. */
export function standBolts(centers: readonly Vec2[], holes: readonly CylinderState[], under: readonly CylinderState[], bolt: number, movement: WorstPair['movement']): CylinderState[] {
  const middle = ({ ends: [a, b] }: CylinderState): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return under.map((lower, i): CylinderState => {
    const upper = holes[i] as CylinderState
    const [[ux, uy], [hx, hy], [cx, cy]] = [middle(lower), middle(upper), centers[i] as Vec2]
    const [dx, dy] = [hx + movement.x - movement.rotation * cy - ux, hy + movement.y + movement.rotation * cx - uy]
    const apart = Math.hypot(dx, dy)
    const [own, other] = [lower, upper].map((h) => Math.max(0, h.size - bolt) / 2) as [number, number]
    const share = own + other > 0 ? own / (own + other) : 0
    const by = apart > 0 ? Math.min(own, share * apart) / apart : 0
    const end: Vec2 = [ux + by * dx, uy + by * dy]
    return { size: bolt, ends: [end, end] }
  })
}

/** Lines one plate up over another so that every bolt has as much room as possible. */
export function lineUpPlates(centers: readonly Vec2[], holes: readonly CylinderState[], under: readonly CylinderState[], bolt: number): WorstPair['movement'] {
  // A bolt with play in the lower hole passes wherever a thinner fixed pin would.
  const { x, y, rotation } = lineUp(centers, holes, under.map(({ size, ends }) => ({ size: 2 * bolt - size, ends })))
  return { x, y, rotation }
}

/**
 * The fixed pins that a plate must pass over to work with every legal plate on the other side: a smaller
 * opening in the other plate has to be made up by a larger one in this.
 */
export const boltGauge = (other: Plate, bolt: number): number => 2 * bolt - featureBounds(other.feature, other.frame).inner.diameter
