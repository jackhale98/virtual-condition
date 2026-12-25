import { requirePlayable } from '../model/lookup'
import type { FeatureState, Made, Owned, Part, Problem, Requirement } from '../model/types'
import { checkDrawing } from '../rules/check'
import type { RuleHit } from '../rules/types'
import { makeBatch } from './batch'
import { EPSILON } from './conform'
import { clearestReject, inspector, meaningOf } from './inspect'
import type { MadeParts } from './chain'
import { type Check, prepareCheck, type WorstCase } from './requirements'

export type Outcome = 'sent-back' | 'jams' | 'wasteful' | 'solved'

/** How one thing that must hold comes out, and the feature it is about, or the first one of those that share it. */
export type Need = { feature: string; margin: number; worst: WorstCase }

export type Verdict = {
  outcome: Outcome
  /** Problems with the drawing itself. Empty unless it was sent back. */
  rules: RuleHit[]
  /** Smallest margin over all requirements, in mm. Negative means a legal part fails. */
  margin?: number
  /** Legal parts with that margin, for the stage to replay. */
  worst?: WorstCase
  /**
   * Every requirement by itself, in the order of the puzzle. `worst` is that of the one with the smallest margin. Where they
   * are the steps of an assembly, there is nothing after the first one that fails, and `worst` is that one's.
   */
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

/** One feature that is the player's, and the part it is on: the first of the player's parts is number 0. */
type Own = { part: string; feature: string; nth: number }

/**
 * Prepares a puzzle once, then judges as many drawings as needed. Where the player has several parts, it takes a drawing
 * of each of them at once.
 */
export function createJudge(problem: Problem): (drawing: Part, ...others: Part[]) => Verdict {
  const { player, also = [], reference, requirements, solvedAt, inOrder = false } = problem
  const parts: readonly Owned[] = [player, ...also]
  const own = parts.flatMap(({ part, features }, nth) => features.map((feature): Own => ({ part, feature, nth })))
  const twice = own.find((o, i) => own.findIndex((other) => other.feature === o.feature) !== i)
  if (twice) throw new Error(`Two of the player's features are called ${twice.feature}`)
  const fixed = problem.parts.filter((p) => !parts.some((o) => o.part === p.id))
  const references = [reference, ...also.map((o) => o.reference)]

  const able = { anyOrder: requirements.every((r) => r.type === 'lines-up'), anySide: requirements.every((r) => r.type === 'leaves-room') }
  for (const part of [...fixed, ...references]) {
    const hits = checkDrawing(part)
    if (hits.length) throw new Error(`${part.id} breaks ${hits.map((h) => h.rule).join(', ')}`)
  }

  const about = requirements.map((r) => featuresOf(r, own))
  const idle = own.find(({ feature }) => !about.some((of) => of.includes(feature)))
  if (idle) throw new Error(`Nothing depends on ${idle.feature}, so there is no reason to control it`)
  const checksFor = (drawings: readonly Part[]): { feature: string; check: Check }[] => {
    const all = new Map([...fixed, ...drawings].map((p) => [p.id, p]))
    return requirements.map((r, i) => ({ feature: about[i]?.[0] as string, check: prepareCheck(r, all) }))
  }

  // Whether a simulated part works depends on the parts it meets, never on the player's drawing.
  const referenceChecks = checksFor(references)
  const works = (made: MadeParts) => referenceChecks.every(({ feature, check }) => (check.together ? check.together(made) : made[feature]?.every(check.works)))
  const working = makeParts(problem, own, references).filter(works)
  const accepts = (drawings: readonly Part[]) => {
    const inspectors = own.map(({ feature, nth }) => [feature, inspector(drawings[nth] as Part, feature)] as const)
    return (made: MadeParts) => inspectors.every(([f, passes]) => made[f]?.every(passes))
  }
  const good = working.filter(accepts(references))
  if (good.length === 0) throw new Error('The reference answer accepts no part in the batch')

  // The distance between two holes and the gap around a wheel depend on nothing but what the frames come to, and they are slow to search for.
  const known = requirements.every((r) => (r.type === 'center-distance' && own.length === 1) || r.type === 'keeps-gap') ? new Map<string, Verdict>() : undefined

  return (drawing, ...others) => {
    const drawings = [drawing, ...others]
    const missing = parts.find((_, nth) => !drawings[nth])
    if (missing) throw new Error(`There is no drawing of the ${missing.part}`)
    const rules = drawings.flatMap((d) => checkDrawing(d, able))
    if (rules.length) return { outcome: 'sent-back', rules }
    if (!known) return judge(drawings)
    const meaning = own.map(({ feature, nth }) => meaningOf(drawings[nth] as Part, feature)).join()
    const verdict = known.get(meaning) ?? judge(drawings)
    if (known.size > 5000) known.clear()
    known.set(meaning, verdict)
    return verdict
  }

  function judge(drawings: readonly Part[]): Verdict {
    const needs: Need[] = []
    for (const { feature, check } of checksFor(drawings)) {
      const [margin, worst] = [check.closedForm(), check.search()]
      requireAgreement(margin, worst.margin)
      needs.push({ feature, margin, worst })
      // An assembly gets no further than the first step that fails.
      if (inOrder && margin < -EPSILON) break
    }
    const [first, ...others] = needs
    if (!first) throw new Error('The puzzle has no requirements')
    const stopped = inOrder ? needs.find((n) => n.margin < -EPSILON) : undefined
    const { margin, worst } = stopped ?? others.reduce((least, need) => (need.margin < least.margin ? need : least), first)

    const passes = accepts(drawings)
    const score = working.filter(passes).length / good.length
    const outcome = margin < -EPSILON ? 'jams' : score < solvedAt ? 'wasteful' : 'solved'
    const rejectedPart = outcome === 'wasteful' ? clearestPart(drawings, own, good.filter((made) => !passes(made))) : undefined
    const rejected = rejectedPart?.made[rejectedPart.feature]
    return { outcome, rules: [], margin, worst, needs, score, ...(rejectedPart && rejected && { rejected, rejectedPart }) }
  }
}

/** The player's features that a requirement is about. With several that are the player's, it has to name one of them, unless it is about a row of parts. */
function featuresOf(requirement: Requirement, own: readonly Own[]): readonly string[] {
  if (requirement.type === 'leaves-room') {
    const found = own.filter((o) => requirement.links.some((l) => l.part === o.part && ('across' in l ? [l.across] : [l.from, l.to]).includes(o.feature)))
    if (!found.length) throw new Error('"leaves-room" is about none of the parts that are the player\'s')
    return found.map((o) => o.feature)
  }
  if (requirement.type === 'keeps-gap') {
    const about = [requirement.turns, ...requirement.through.flatMap(({ part, from, to }) => [{ part, feature: from }, { part, feature: to }])]
    const found = own.filter((o) => about.some((a) => a.part === o.part && a.feature === o.feature))
    if (!found.length) throw new Error('"keeps-gap" is about none of the parts that are the player\'s')
    return found.map((o) => o.feature)
  }
  const named = 'feature' in requirement && own.some((o) => o.part === requirement.part) ? requirement : undefined
  const [first] = own
  if (!named && own.length === 1 && first) return [first.feature]
  if (!named || !own.some((o) => o.part === named.part && o.feature === named.feature)) throw new Error(`"${requirement.type}" is about ${named?.feature ?? 'no feature'}, and it has to be about ${own.map((o) => o.feature).join(' or ')}`)
  return [named.feature]
}

/** How many of a part the thing takes that has to work. */
const timesOf = (part: string, requirements: readonly Requirement[]): number =>
  Math.max(1, ...requirements.flatMap((r) => (r.type === 'leaves-room' ? r.links.flatMap((l) => (l.part === part ? [l.times] : [])) : [])))

/** The simulated parts, with every feature that is the player's. Where it takes several of one part, there are as many of that. */
function makeParts({ batch, requirements }: Problem, own: readonly Own[], references: readonly Part[]): MadeParts[] {
  const states = own.map(({ part, feature, nth }) => {
    const spec = batch[feature]
    if (!spec) throw new Error(`There is no batch for ${feature}`)
    const times = timesOf(part, requirements)
    return { feature, count: spec.count, times, all: makeBatch({ ...spec, count: spec.count * times }, requirePlayable(references[nth] as Part, feature)) }
  })
  const count = states[0]?.count ?? 0
  if (states.some((s) => s.count !== count)) throw new Error(`Every feature needs as many simulated parts as the first, which has ${count}`)
  return Array.from({ length: count }, (_, i) => Object.fromEntries(states.map(({ feature, times, all }) => [feature, all.slice(i * times, (i + 1) * times)])))
}

/** Of some parts that inspection rejected, the one to show the player, and what it is rejected for: the feature that costs the most of them. */
function clearestPart(drawings: readonly Part[], own: readonly Own[], parts: readonly MadeParts[]): Verdict['rejectedPart'] {
  const [most] = own.map(({ feature, nth }) => {
    const drawing = drawings[nth] as Part
    const passes = inspector(drawing, feature)
    return { feature, drawing, lost: parts.filter((made) => !made[feature]?.every(passes)), bad: parts.flatMap((made) => made[feature]?.filter((s) => !passes(s)) ?? []) }
  }).sort((a, b) => b.lost.length - a.lost.length)
  const clearest = most && clearestReject(most.drawing, most.feature, most.bad)
  const set = clearest && most.lost.find((m) => m[most.feature]?.includes(clearest))
  return set && { feature: most.feature, made: Object.fromEntries(Object.entries(set).map(([f, states]): [string, FeatureState] => [f, f === most.feature ? clearest : states[0] as FeatureState])) }
}
