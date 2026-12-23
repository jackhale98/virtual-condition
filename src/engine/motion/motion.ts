import { featureBounds } from '../bounds/bounds'
import { controlsOn, findFeature, firstSegment } from '../model/lookup'
import type { FeatureState, FimLimit, Part, StepLimit, Vec2 } from '../model/types'
import type { Verdict } from '../judge/judge'
import type { WorstStep } from '../judge/edge'
import { runoutFrames } from '../judge/inspect'
import { indicatorMovement, type WorstFim } from '../judge/turned'
import type { WorstPair } from '../judge/worst'
import { type Freedom, stoppedBy } from '../rules/audit'

const ALL: readonly Freedom[] = ['x', 'y', 'z', 'u', 'v', 'w']

export type SeatingStep = {
  /** The datum as written in a frame, such as A or A-B. */
  datum: string
  /** Movements this datum stops that no earlier one did. */
  stops: Freedom[]
  /** Movements still free afterwards, out of six. */
  left: number
}

/** The order the part meets its supports, and what each one takes away. */
export function seatingSteps(part: Part): SeatingStep[] {
  const stopped = new Set<Freedom>()
  return part.seating.map((datum) => {
    const stops = [...stoppedBy(part, datum.split('-'))].filter((f) => !stopped.has(f))
    stops.forEach((f) => stopped.add(f))
    return { datum, stops, left: ALL.length - stopped.size }
  })
}

type Contact = WorstPair['contacts'][number]

export type ReleaseStep =
  /** The part settles on a flat datum feature. */
  | { kind: 'seat'; datum: string; left: number }
  /** Fixed pins at the player's own virtual condition pass through. */
  | { kind: 'gauge'; diameter: number; left: number }
  /** The worst legal parts go together. */
  | { kind: 'assemble' }
  /** The worst legal parts meet. `overlap` is on diameter. */
  | { kind: 'clash'; overlap: number }
  /** A cut through the place that decides the margin. */
  | { kind: 'section'; margin: number; contacts: Contact[] }
  /** The worst legal edges, side by side. `step` is how far the part stands proud, or sits back when negative. */
  | ({ kind: 'step' | 'step-section' } & StepResult)
  /** An indicator checks the surface against one frame on the player's drawing. */
  | ({ kind: 'indicate' } & IndicatorReading)
  /** The worst legal surface turns against what touches it. */
  | ({ kind: 'turn' | 'turn-section' } & TurnResult)
  /** A part that works, but that this drawing rejects. */
  | { kind: 'scrap'; state: FeatureState }

export type StepResult = { step: number; allowed: StepLimit; margin: number }
/** How far the indicator moved, against the value in the frame. */
export type IndicatorReading = { over: FimLimit['over']; reading: number; allowed: number }
/** `movement` is how far the surface moves in and out in one turn. */
export type TurnResult = FimLimit & { movement: number; margin: number }

/** What the stage plays after release. Empty when the drawing is sent back, because no part gets made. */
export function releaseSteps(drawing: Part, featureId: string, verdict: Verdict): ReleaseStep[] {
  const { outcome, margin, worst, rejected } = verdict
  if (outcome === 'sent-back' || margin === undefined || !worst) return []
  const scrap: ReleaseStep[] = rejected ? [{ kind: 'scrap', state: rejected }] : []
  switch (worst.type) {
    case 'assembles': return [...fitSteps(drawing, featureId, outcome === 'jams', margin, worst), ...scrap]
    case 'max-step': return [...seatingSteps(drawing).map(({ datum, left }): ReleaseStep => ({ kind: 'seat', datum, left })), ...edgeSteps(worst, margin), ...scrap]
    case 'max-fim': return [...seatingSteps(drawing).map(({ datum, left }): ReleaseStep => ({ kind: 'seat', datum, left })), ...turnSteps(drawing, featureId, worst, margin), ...scrap]
  }
}

function turnSteps(drawing: Part, featureId: string, { sections, over, limit }: WorstFim, margin: number): ReleaseStep[] {
  const checks = runoutFrames(drawing, featureId).map(({ kind, value }): ReleaseStep => {
    const by = kind === 'circular' ? 'any-one-section' : 'whole-surface'
    return { kind: 'indicate', over: by, reading: indicatorMovement(sections, by), allowed: value }
  })
  const result: TurnResult = { over, limit, movement: indicatorMovement(sections, over), margin }
  return [...checks, { kind: 'turn', ...result }, { kind: 'turn-section', ...result }]
}

function edgeSteps({ part, against, allowed }: WorstStep, margin: number): ReleaseStep[] {
  const left = (step: number) => Math.min(allowed.proud - step, allowed.recessed + step)
  const step = part.map((d, i) => d - (against[i] as number)).reduce((a, b) => (left(b) < left(a) ? b : a))
  return [{ kind: 'step', step, allowed, margin }, { kind: 'step-section', step, allowed, margin }]
}

function fitSteps(drawing: Part, featureId: string, jams: boolean, margin: number, worst: WorstPair): ReleaseStep[] {
  const steps: ReleaseStep[] = []
  const [first, ...rest] = seatingSteps(drawing)
  if (first) steps.push({ kind: 'seat', datum: first.datum, left: first.left })

  // Only a tolerance at MMC keeps one boundary that a fixed gauge can stand in for.
  const pattern = findFeature(drawing, featureId)
  const position = controlsOn(drawing, featureId).find((c) => c.characteristic === 'position')
  if (pattern?.kind === 'cylinders' && position && firstSegment(position).modifier === 'M') {
    const { inner, outer } = featureBounds(pattern, firstSegment(position))
    const boundary = pattern.material === 'internal' ? inner : outer
    steps.push({ kind: 'gauge', diameter: boundary.diameter, left: rest.at(-1)?.left ?? first?.left ?? ALL.length })
  }

  steps.push(jams ? { kind: 'clash', overlap: -margin } : { kind: 'assemble' })
  steps.push({ kind: 'section', margin, contacts: worst.contacts })
  return steps
}

export type SectionLine = { through: Vec2; direction: Vec2; members: number[] }

/** Where to cut a pattern so that the contact, and any other member on the same line, can be seen. */
export function sectionLine(centers: readonly Vec2[], contacts: readonly Contact[]): SectionLine {
  const contact = contacts[0]
  const through = contact && centers[contact.index]
  if (!through) throw new Error('A section needs a contact to cut through')
  const [dx, dy] = contact.direction
  const members = centers.flatMap(([x, y], i) =>
    Math.abs((x - through[0]) * dy - (y - through[1]) * dx) < 1 ? [i] : [])
  return { through, direction: contact.direction, members }
}
