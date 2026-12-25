import { profileZone } from '../bounds/profile'
import type { EdgeEnd, EdgeState, Segment, StepLimit } from '../model/types'
import { EPSILON } from './conform'

export type ProfileFrame = Pick<Segment, 'value' | 'unequal'>

/** Would inspection accept this edge? The part is held by all of its seating datums, so the zone is fixed. `slack` is only there for rounding. */
export function inspectEdge(frame: ProfileFrame, offsets: EdgeState, slack = EPSILON): boolean {
  const { outside, inside } = profileZone(frame)
  return offsets.every((d) => d <= outside + slack && d >= -inside - slack)
}

/** How far the worst place on an edge is outside its zone. Zero or less is inside. */
export function edgeMiss(frame: ProfileFrame, offsets: EdgeState): number {
  const { outside, inside } = profileZone(frame)
  return Math.max(...offsets.map((d) => Math.max(d - outside, -inside - d)))
}

/** The steps between two edges: at every station, or only at the end where they meet. */
export function stepsOf(part: EdgeState, against: EdgeState, at?: EdgeEnd): number[] {
  const steps = part.map((d, i) => d - (against[i] as number))
  return at === undefined ? steps : at === 'start' ? steps.slice(0, 1) : steps.slice(-1)
}

/** Distance left before the step between two edges reaches a limit. Both parts sit on the same stops. */
export function stepMargin(part: EdgeState, against: EdgeState, { proud, recessed }: StepLimit, at?: EdgeEnd): number {
  return Math.min(...stepsOf(part, against, at).map((step) => Math.min(proud - step, recessed + step)))
}

export function stepClosedForm(part: ProfileFrame, against: ProfileFrame, { proud, recessed }: StepLimit): number {
  const [a, b] = [profileZone(part), profileZone(against)]
  return Math.min(proud - (a.outside + b.inside), recessed - (a.inside + b.outside))
}

export type WorstStep = { margin: number; part: EdgeState; against: EdgeState; allowed: StepLimit; at?: EdgeEnd }

/**
 * Looks for the worst legal pair by asking inspection only. It pushes each edge outward and inward
 * until inspection refuses it, so it does not share the closed form's idea of the zone. With `at` they only meet at one
 * end. The part is then that far out there, and back on its true profile at its other end, where the next edge begins.
 */
export function searchStep(part: ProfileFrame, against: ProfileFrame, limit: StepLimit, stations = 1, at?: EdgeEnd): WorstStep {
  const share = (i: number) => (at === undefined || stations < 2 ? 1 : at === 'start' ? 1 - i / (stations - 1) : i / (stations - 1))
  const furthest = (frame: ProfileFrame, side: 1 | -1, shareAt: (i: number) => number): EdgeState => {
    let good = 0
    let bad = 1
    while (inspectEdge(frame, [side * bad])) bad *= 2
    for (let i = 0; i < 40; i++) {
      const middle = (good + bad) / 2
      if (inspectEdge(frame, [side * middle])) good = middle
      else bad = middle
    }
    return Array.from({ length: stations }, (_, i) => side * good * shareAt(i))
  }
  const pairs = ([1, -1] as const).map((side) => ({ part: furthest(part, side, share), against: furthest(against, side === 1 ? -1 : 1, () => 1) }))
  return pairs
    .map((pair) => ({ ...pair, margin: stepMargin(pair.part, pair.against, limit, at), allowed: limit, ...(at !== undefined && { at }) }))
    .reduce((a, b) => (b.margin < a.margin ? b : a))
}
