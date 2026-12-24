import { profileZone } from '../bounds/profile'
import type { EdgeState, Segment, StepLimit } from '../model/types'
import { EPSILON } from './conform'

export type ProfileFrame = Pick<Segment, 'value' | 'unequal'>

/** Would inspection accept this edge? The part is held by all of its seating datums, so the zone is fixed. `slack` is only there for rounding. */
export function inspectEdge(frame: ProfileFrame, offsets: EdgeState, slack = EPSILON): boolean {
  const { outside, inside } = profileZone(frame)
  return offsets.every((d) => d <= outside + slack && d >= -inside - slack)
}

/** Distance left before the step between two edges reaches a limit. Both parts sit on the same stops. */
export function stepMargin(part: EdgeState, against: EdgeState, { proud, recessed }: StepLimit): number {
  return Math.min(...part.map((d, i) => {
    const step = d - (against[i] as number)
    return Math.min(proud - step, recessed + step)
  }))
}

export function stepClosedForm(part: ProfileFrame, against: ProfileFrame, { proud, recessed }: StepLimit): number {
  const [a, b] = [profileZone(part), profileZone(against)]
  return Math.min(proud - (a.outside + b.inside), recessed - (a.inside + b.outside))
}

export type WorstStep = { margin: number; part: EdgeState; against: EdgeState; allowed: StepLimit }

/**
 * Looks for the worst legal pair by asking inspection only. It pushes each edge outward and inward
 * until inspection refuses it, so it does not share the closed form's idea of the zone.
 */
export function searchStep(part: ProfileFrame, against: ProfileFrame, limit: StepLimit, stations = 1): WorstStep {
  const furthest = (frame: ProfileFrame, side: 1 | -1): EdgeState => {
    let good = 0
    let bad = 1
    while (inspectEdge(frame, [side * bad])) bad *= 2
    for (let i = 0; i < 40; i++) {
      const middle = (good + bad) / 2
      if (inspectEdge(frame, [side * middle])) good = middle
      else bad = middle
    }
    return Array.from({ length: stations }, () => side * good)
  }
  const pairs = ([1, -1] as const).map((side) => ({ part: furthest(part, side), against: furthest(against, side === 1 ? -1 : 1) }))
  return pairs
    .map((pair) => ({ ...pair, margin: stepMargin(pair.part, pair.against, limit), allowed: limit }))
    .reduce((a, b) => (b.margin < a.margin ? b : a))
}
