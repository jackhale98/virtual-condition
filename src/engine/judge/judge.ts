import { requirePlayable } from '../model/lookup'
import type { FeatureState, Part, Problem } from '../model/types'
import { checkDrawing } from '../rules/check'
import type { RuleHit } from '../rules/types'
import { makeBatch } from './batch'
import { EPSILON } from './conform'
import { clearestReject, inspector, meaningOf } from './inspect'
import { prepareCheck, type WorstCase } from './requirements'

export type Outcome = 'sent-back' | 'jams' | 'wasteful' | 'solved'

export type Verdict = {
  outcome: Outcome
  /** Problems with the drawing itself. Empty unless it was sent back. */
  rules: RuleHit[]
  /** Smallest margin over all requirements, in mm. Negative means a legal part fails. */
  margin?: number
  /** Legal parts with that margin, for the stage to replay. */
  worst?: WorstCase
  /** Working parts accepted, as a share of those the reference answer accepts. */
  score?: number
  /** When wasteful: a part that works and that the reference answer accepts, but this drawing rejects. */
  rejected?: FeatureState
}

/** The two methods gave different answers, so one of them is wrong. Never resolve this by picking one. */
export class JudgeDisagreement extends Error {
  constructor(closedForm: number, search: number) {
    super(`Closed form gives a margin of ${closedForm} mm but the search found ${search} mm`)
    this.name = 'JudgeDisagreement'
  }
}

/** Rounding only, in mm. Do not widen this to make a disagreement go away. */
const AGREEMENT = 1e-5

export function requireAgreement(closedForm: number, search: number): void {
  if (!(Math.abs(closedForm - search) <= AGREEMENT)) throw new JudgeDisagreement(closedForm, search)
}

/** Prepares a puzzle once, then judges as many drawings of the player's part as needed. */
export function createJudge(problem: Problem): (drawing: Part) => Verdict {
  const { player, reference, requirements, solvedAt } = problem
  const fixed = problem.parts.filter((p) => p.id !== player.part)
  for (const part of [...fixed, reference]) {
    const hits = checkDrawing(part)
    if (hits.length) throw new Error(`${part.id} breaks ${hits.map((h) => h.rule).join(', ')}`)
  }

  const able = { anyOrder: requirements.every((r) => r.type === 'lines-up') }

  const checksFor = (drawing: Part) => {
    const parts = new Map([...fixed, drawing].map((p) => [p.id, p]))
    return requirements.map((r) => prepareCheck(r, parts))
  }

  // Whether a simulated part works depends on the parts it meets, never on the player's drawing.
  const referenceChecks = checksFor(reference)
  const working = makeBatch(problem.batch, requirePlayable(reference, player.feature)).filter((state) =>
    referenceChecks.every((check) => check.works(state)))
  const accepts = (drawing: Part) => inspector(drawing, player.feature)
  const good = working.filter(accepts(reference))
  if (good.length === 0) throw new Error('The reference answer accepts no part in the batch')

  // The distance between two holes depends on nothing but what the frames come to, and it is slow to search for.
  const known = requirements.every((r) => r.type === 'center-distance') ? new Map<string, Verdict>() : undefined

  return (drawing) => {
    const rules = checkDrawing(drawing, able)
    if (rules.length) return { outcome: 'sent-back', rules }
    if (!known) return judge(drawing)
    const meaning = meaningOf(drawing, player.feature)
    const verdict = known.get(meaning) ?? judge(drawing)
    if (known.size > 5000) known.clear()
    known.set(meaning, verdict)
    return verdict
  }

  function judge(drawing: Part): Verdict {
    let margin = Infinity
    let worst: WorstCase | undefined
    for (const check of checksFor(drawing)) {
      const closed = check.closedForm()
      const found = check.search()
      requireAgreement(closed, found.margin)
      if (closed < margin) [margin, worst] = [closed, found]
    }
    if (!worst) throw new Error('The puzzle has no requirements')

    const passes = accepts(drawing)
    const score = working.filter(passes).length / good.length
    const outcome = margin < -EPSILON ? 'jams' : score < solvedAt ? 'wasteful' : 'solved'
    const rejected = outcome === 'wasteful' ? clearestReject(drawing, player.feature, good.filter((state) => !passes(state))) : undefined
    return { outcome, rules: [], margin, worst, score, ...(rejected && { rejected }) }
  }
}
