import { requirePlayable } from '../model/lookup'
import type { FeatureState, Features, Made, Part, Problem, Requirement } from '../model/types'
import { checkDrawing } from '../rules/check'
import type { RuleHit } from '../rules/types'
import { makeBatch } from './batch'
import { EPSILON } from './conform'
import { clearestReject, inspector, meaningOf } from './inspect'
import { type Check, prepareCheck, type WorstCase } from './requirements'

export type Outcome = 'sent-back' | 'jams' | 'wasteful' | 'solved'

/** How one thing that must hold comes out, and the feature it is about. */
export type Need = { feature: string; margin: number; worst: WorstCase }

export type Verdict = {
  outcome: Outcome
  /** Problems with the drawing itself. Empty unless it was sent back. */
  rules: RuleHit[]
  /** Smallest margin over all requirements, in mm. Negative means a legal part fails. */
  margin?: number
  /** Legal parts with that margin, for the stage to replay. */
  worst?: WorstCase
  /** Every requirement by itself, in the order of the puzzle. `worst` is that of the one with the smallest margin. */
  needs?: readonly Need[]
  /** Working parts accepted, as a share of those the reference answer accepts. */
  score?: number
  /** When wasteful: a part that works and that the reference answer accepts, but this drawing rejects. This is what it is rejected for. */
  rejected?: FeatureState
  /** Which feature that is, and all of the same part. */
  rejectedPart?: { feature: string; made: Made }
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
  const { features } = player
  const fixed = problem.parts.filter((p) => p.id !== player.part)
  for (const part of [...fixed, reference]) {
    const hits = checkDrawing(part)
    if (hits.length) throw new Error(`${part.id} breaks ${hits.map((h) => h.rule).join(', ')}`)
  }

  const able = { anyOrder: requirements.every((r) => r.type === 'lines-up') }

  const about = requirements.map((r) => featureOf(r, player))
  const idle = features.find((f) => !about.includes(f))
  if (idle !== undefined) throw new Error(`Nothing depends on ${idle}, so there is no reason to control it`)
  const checksFor = (drawing: Part): { feature: string; check: Check }[] => {
    const parts = new Map([...fixed, drawing].map((p) => [p.id, p]))
    return requirements.map((r, i) => ({ feature: about[i] as string, check: prepareCheck(r, parts) }))
  }

  // Whether a simulated part works depends on the parts it meets, never on the player's drawing.
  const referenceChecks = checksFor(reference)
  const working = makeParts(problem).filter((made) => referenceChecks.every(({ feature, check }) => check.works(made[feature] as FeatureState)))
  const accepts = (drawing: Part) => {
    const inspectors = features.map((f) => [f, inspector(drawing, f)] as const)
    return (made: Made) => inspectors.every(([f, passes]) => passes(made[f] as FeatureState))
  }
  const good = working.filter(accepts(reference))
  if (good.length === 0) throw new Error('The reference answer accepts no part in the batch')

  // The distance between two holes depends on nothing but what the frames come to, and it is slow to search for.
  const known = features.length === 1 && requirements.every((r) => r.type === 'center-distance') ? new Map<string, Verdict>() : undefined

  return (drawing) => {
    const rules = checkDrawing(drawing, able)
    if (rules.length) return { outcome: 'sent-back', rules }
    if (!known) return judge(drawing)
    const meaning = meaningOf(drawing, features[0])
    const verdict = known.get(meaning) ?? judge(drawing)
    if (known.size > 5000) known.clear()
    known.set(meaning, verdict)
    return verdict
  }

  function judge(drawing: Part): Verdict {
    const needs = checksFor(drawing).map(({ feature, check }): Need => {
      const [margin, worst] = [check.closedForm(), check.search()]
      requireAgreement(margin, worst.margin)
      return { feature, margin, worst }
    })
    const [first, ...others] = needs
    if (!first) throw new Error('The puzzle has no requirements')
    const { margin, worst } = others.reduce((least, need) => (need.margin < least.margin ? need : least), first)

    const passes = accepts(drawing)
    const score = working.filter(passes).length / good.length
    const outcome = margin < -EPSILON ? 'jams' : score < solvedAt ? 'wasteful' : 'solved'
    const rejectedPart = outcome === 'wasteful' ? clearestPart(drawing, features, good.filter((made) => !passes(made))) : undefined
    const rejected = rejectedPart?.made[rejectedPart.feature]
    return { outcome, rules: [], margin, worst, needs, score, ...(rejectedPart && rejected && { rejected, rejectedPart }) }
  }
}

/** The feature that a requirement is about. With several that are the player's, it has to name one of them. */
function featureOf(requirement: Requirement, { part, features }: Problem['player']): string {
  const named = 'feature' in requirement && requirement.part === part ? requirement.feature : undefined
  if (named === undefined && features.length === 1) return features[0]
  if (named === undefined || !features.includes(named)) throw new Error(`"${requirement.type}" is about ${named ?? 'no feature'}, and it has to be about ${features.join(' or ')}`)
  return named
}

/** The simulated parts, with every feature that is the player's. */
function makeParts({ batch, player: { features }, reference }: Problem): Made[] {
  const states = features.map((f) => {
    const spec = batch[f]
    if (!spec) throw new Error(`There is no batch for ${f}`)
    return [f, makeBatch(spec, requirePlayable(reference, f))] as const
  })
  const count = states[0]?.[1].length ?? 0
  if (states.some(([, of]) => of.length !== count)) throw new Error(`Every feature needs as many simulated parts as the first, which has ${count}`)
  return Array.from({ length: count }, (_, i) => Object.fromEntries(states.map(([f, of]) => [f, of[i] as FeatureState])))
}

/** Of some parts that inspection rejected, the one to show the player, and what it is rejected for: the feature that costs the most of them. */
function clearestPart(drawing: Part, features: Features, parts: readonly Made[]): Verdict['rejectedPart'] {
  const [most] = features.map((feature) => {
    const passes = inspector(drawing, feature)
    return { feature, lost: parts.filter((made) => !passes(made[feature] as FeatureState)) }
  }).sort((a, b) => b.lost.length - a.lost.length)
  const clearest = most && clearestReject(drawing, most.feature, most.lost.map((made) => made[most.feature] as FeatureState))
  const made = clearest && most.lost.find((m) => m[most.feature] === clearest)
  return made && { feature: most.feature, made }
}
