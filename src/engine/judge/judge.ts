import { featureBounds } from '../bounds/bounds'
import { controlsOn, firstSegment, positionSegment, requireCylinders } from '../model/lookup'
import type { CylinderPattern, CylinderState, Part, Problem, Requirement, Vec2 } from '../model/types'
import { checkDrawing } from '../rules/check'
import type { RuleHit } from '../rules/types'
import { type CheckedControl, conforms, EPSILON, passesGauge } from './conform'
import { bell, createRandom } from './random'
import { closedFormMargin, type Pair, searchWorstPair, type WorstPair } from './worst'

export type Outcome = 'sent-back' | 'jams' | 'wasteful' | 'solved'

export type Verdict = {
  outcome: Outcome
  /** Problems with the drawing itself. Empty unless it was sent back. */
  rules: RuleHit[]
  /** Smallest margin over all requirements, in mm on diameter. Negative means a legal part fails. */
  margin?: number
  /** The legal parts with that margin, for the stage to replay. */
  worst?: WorstPair
  /** Working parts accepted, as a share of those the reference answer accepts. */
  score?: number
}

/** The two methods gave different answers, so one of them is wrong. Never resolve this by picking one. */
export class JudgeDisagreement extends Error {
  constructor(closedForm: number, search: number) {
    super(`Closed form gives a margin of ${closedForm} mm but the search found ${search} mm`)
    this.name = 'JudgeDisagreement'
  }
}

const AGREEMENT = 1e-5

function cylindersOf(part: Part): CylinderPattern {
  const found = part.features.filter((f) => f.kind === 'cylinders')
  if (found.length !== 1 || !found[0]) throw new Error(`Expected one cylinder pattern on ${part.id}`)
  return found[0]
}

function pairFor(requirement: Requirement, parts: ReadonlyMap<string, Part>): Pair {
  const [a, b] = requirement.parts.map((id) => {
    const part = parts.get(id)
    if (!part) throw new Error(`No part called "${id}"`)
    const feature = cylindersOf(part)
    return { feature, frame: positionSegment(part, feature.id) }
  }) as [Side, Side]
  const [pin, hole] = a.feature.material === 'external' ? [a, b] : [b, a]
  if (pin.feature.material !== 'external' || hole.feature.material !== 'internal') {
    throw new Error('An assembly needs pins on one part and holes on the other')
  }
  return { pin: pin.feature, pinFrame: pin.frame, hole: hole.feature, holeFrame: hole.frame }
}
type Side = { feature: CylinderPattern; frame: Pair['pinFrame'] }

function checkedControls(part: Part, featureId: string): CheckedControl[] {
  return controlsOn(part, featureId).map((control) => {
    const { characteristic } = control
    if (characteristic !== 'position' && characteristic !== 'perpendicularity') {
      throw new Error(`${characteristic} is not judged yet`)
    }
    return { characteristic, segment: firstSegment(control) }
  })
}

/** Simulated parts. Holes in one part share a size, as they would from one drill. */
function makeBatch({ seed, count, size, locationSpread, tiltSpread }: Problem['batch'], centers: readonly Vec2[]) {
  const random = createRandom(seed)
  return Array.from({ length: count }, (): CylinderState[] => {
    const actual = size.min + (size.max - size.min) * random()
    return centers.map(() => {
      const [x, y] = [bell(random) * locationSpread, bell(random) * locationSpread]
      const [tx, ty] = [bell(random) * tiltSpread, bell(random) * tiltSpread]
      return { size: actual, ends: [[x + tx, y + ty], [x - tx, y - ty]] }
    })
  })
}

/** Prepares a puzzle once, then judges as many drawings of the player's part as needed. */
export function createJudge(problem: Problem): (drawing: Part) => Verdict {
  const { player, requirements, solvedAt } = problem
  const fixed = problem.parts.filter((p) => p.id !== player.part)
  for (const part of fixed) {
    const hits = checkDrawing(part)
    if (hits.length) throw new Error(`Fixed part ${part.id} breaks ${hits.map((h) => h.rule).join(', ')}`)
  }

  const partsWith = (drawing: Part) => new Map([...fixed, drawing].map((p) => [p.id, p]))
  const pairs = (drawing: Part) => requirements.map((r) => pairFor(r, partsWith(drawing)))

  const working = makeBatch(problem.batch, requireCylinders(problem.reference, player.feature).centers).filter((states) =>
    pairs(problem.reference).every(({ pin, pinFrame, hole }) => {
      if (hole !== cylindersOf(problem.reference)) throw new Error('Scoring a part with pins is not supported yet')
      return passesGauge(hole.centers, states, featureBounds(pin, pinFrame).outer.diameter)
    }))
  const accepted = (drawing: Part) => {
    const feature = requireCylinders(drawing, player.feature)
    const controls = checkedControls(drawing, player.feature)
    return working.filter((states) => conforms(feature, controls, states)).length
  }
  const referenceAccepts = accepted(problem.reference)
  if (referenceAccepts === 0) throw new Error('The reference answer accepts no part in the batch')

  return (drawing) => {
    const rules = checkDrawing(drawing)
    if (rules.length) return { outcome: 'sent-back', rules }

    let worst: WorstPair | undefined
    for (const pair of pairs(drawing)) {
      const closed = closedFormMargin(pair)
      const found = searchWorstPair(pair)
      if (Math.abs(closed - found.margin) > AGREEMENT) throw new JudgeDisagreement(closed, found.margin)
      if (!worst || found.margin < worst.margin) worst = found
    }
    if (!worst) throw new Error('The puzzle has no requirements')

    const score = accepted(drawing) / referenceAccepts
    const outcome = worst.margin < -EPSILON ? 'jams' : score < solvedAt ? 'wasteful' : 'solved'
    return { outcome, rules, margin: worst.margin, worst, score }
  }
}
