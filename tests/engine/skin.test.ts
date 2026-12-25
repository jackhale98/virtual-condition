import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, type Control, createJudge, edgeHold, findLoose, inspectEdge, type Part, type Problem, releaseEach, searchStep, stepClosedForm, stepMargin, type Vec2 } from '../../src/engine'
import { clearestReject } from '../../src/engine/judge/inspect'
import { profile } from '../../src/parts/callouts'
import { wingOpening, wingPanel } from '../../src/parts/skins'

/** A panel in the skin of a wing. The air comes from the left, over its front edge first. */
const recipe = { shape: { long: 200, radius: 800, crest: [80, 14] as Vec2, meets: 100, holes: { size: 6, at: [] } }, wide: { min: 149.6, max: 150 }, general: 0.6 }
const shifted = (feature: string, value: number, unequal: number | undefined, ...datums: string[]): Control => {
  const control = profile(feature, value, ...datums)
  return { ...control, segments: control.segments.map((s) => ({ ...s, ...(unequal !== undefined && { unequal }) })) }
}
const panel = (...controls: Control[]): Part => wingPanel({ id: 'panel', ...recipe, controls })
const both = (front: readonly [number, number?], rear: readonly [number, number?], datums = 'ABC') => panel(shifted('front', ...pair(front), ...datums), shifted('rear', ...pair(rear), ...datums))
const pair = ([value, unequal]: readonly [number, number?]) => [value, unequal] as const
const wing = wingOpening({ id: 'wing', ...recipe, gap: 1, around: 60, wide: { min: 150.4, max: 150.8 }, controls: [profile('front', 0.2, 'A', 'B', 'C'), profile('rear', 0.2, 'A', 'B', 'C')] })

const batch = (seed: number, offsetMean: number) => ({ kind: 'edge' as const, seed, count: 800, offsetMean, offsetSpread: 0.25, waviness: 0.03 })
const problem: Problem = {
  parts: [wing, panel()], player: { part: 'panel', features: ['front', 'rear'] },
  requirements: [
    // Where the air runs into a step, it may be half as high as where it drops off one.
    { type: 'max-step', part: 'panel', against: 'wing', feature: 'front', at: 'start', proud: 0.4, recessed: 0.8 },
    { type: 'max-step', part: 'panel', against: 'wing', feature: 'rear', at: 'end', proud: 0.8, recessed: 0.4 },
  ],
  batch: { front: batch(1, -0.15), rear: batch(2, 0.15) },
  reference: both([1, 0.3], [1, 0.7]), solvedAt: 0.95,
}
const judge = createJudge(problem)

describe('a step where two edges meet at one end', () => {
  it('is only about that end', () => {
    const limit = { proud: 0.4, recessed: 0.8 }
    expect(stepMargin([0.3, 0.9, -2], [0, 0, 0], limit, 'start')).toBeCloseTo(0.1, 12)
    expect(stepMargin([-2, 0.9, 0.3], [0, 0, 0], limit, 'end')).toBeCloseTo(0.1, 12)
    expect(stepMargin([0.3, 0.9, -2], [0, 0, 0], limit)).toBeCloseTo(-1.2, 12)
  })

  it('finds a worst edge that fades out toward its other end, and inspection passes all of it', async () => {
    const mm = (min: number, max: number) => fc.integer({ min: min * 1000, max: max * 1000 }).map((v) => v / 1000)
    const frame = fc.tuple(mm(0.01, 1.5), fc.double({ min: 0, max: 1, noNaN: true })).map(([value, share]) => ({ value, unequal: Math.round(value * share * 1000) / 1000 }))
    await fc.assert(fc.property(frame, frame, mm(0, 1), mm(0, 1), fc.constantFrom('start' as const, 'end' as const), (part, against, proud, recessed, at) => {
      const found = searchStep(part, against, { proud, recessed }, 5, at)
      expect(Math.abs(found.margin - stepClosedForm(part, against, { proud, recessed }))).toBeLessThan(1e-5)
      expect(found.part).toHaveLength(5)
      expect(inspectEdge(part, found.part)).toBe(true)
      expect(inspectEdge(against, found.against)).toBe(true)
      expect(found.part.at(at === 'start' ? -1 : 0)).toBeCloseTo(0, 12)
      expect(stepMargin(found.part, found.against, { proud, recessed }, at)).toBeCloseTo(found.margin, 12)
    }), { numRuns: 200, seed: 13 })
  })
})

describe('a stretch that inspection scrapped', () => {
  it('is the one that misses its zone by the most, whichever side that is on', () => {
    const drawing = both([1, 0.3], [1, 0.7])
    const made = (...offsets: number[]) => ({ kind: 'edge' as const, offsets })
    const [hair, low, high] = [made(0.305, 0, 0), made(0, -0.9, 0), made(0.35, 0, 0)]
    expect(clearestReject(drawing, 'front', [hair, low, high])).toBe(low)
    expect(clearestReject(drawing, 'front', [hair, high])).toBe(high)
  })
})

describe('a panel whose skin has two stretches', () => {
  it('is fully defined, and so is the wing around it', () => {
    expect(checkDrawing(wing)).toEqual([])
    expect(checkDrawing(problem.reference)).toEqual([])
    expect(findLoose(panel()).map((l) => l.feature)).toEqual(['front', 'rear'])
  })

  it('lets a panel through that stands up at the front and hangs at the rear, when both zones are even', () => {
    const verdict = judge(both([1], [1]))
    expect(verdict.outcome).toBe('jams')
    expect(verdict.margin).toBeCloseTo(-0.2, 6)
    expect(verdict.needs?.map((n) => [n.feature, Number(n.margin.toFixed(4))])).toEqual([['front', -0.2], ['rear', -0.2]])
    const [front, rear] = (verdict.needs ?? []).map(({ worst }) => (worst.type === 'max-step' ? worst.part : []))
    // One surface: up at the front edge, down at the rear edge, and true where the two stretches meet.
    expect(front?.[0]).toBeCloseTo(0.5, 5)
    expect(rear?.at(-1)).toBeCloseTo(-0.5, 5)
    expect([front?.at(-1), rear?.[0]].map((v) => Number(v?.toFixed(9)) + 0)).toEqual([0, 0])
  })

  it('is solved with the zone moved down at the front and up at the rear, and fails the other way round', () => {
    expect(judge(both([1, 0.3], [1, 0.7]))).toMatchObject({ outcome: 'solved', score: 1 })
    expect(judge(both([1, 0.3], [1, 0.7])).margin).toBeCloseTo(0, 6)
    expect(judge(both([1, 0.7], [1, 0.3])).margin).toBeCloseTo(-0.4, 6)
    // Only one of them moved: the other one still fails.
    expect(judge(both([1, 0.3], [1])).needs?.map((n) => n.margin < -1e-6)).toEqual([false, true])
  })

  it('is wasteful when both are only made narrower', () => {
    const { outcome, margin, rejectedPart, score = 1 } = judge(both([0.6], [0.6]))
    expect(outcome).toBe('wasteful')
    expect(margin).toBeCloseTo(0, 6)
    expect(score).toBeLessThan(0.85)
    expect(Object.keys(rejectedPart?.made ?? {})).toEqual(['front', 'rear'])
  })

  it('may leave out the side, because the skin is the same all along the wing, but not the other two', () => {
    expect(judge(both([1, 0.3], [1, 0.7], 'AB')).outcome).toBe('solved')
    expect(edgeHold(both([1], [1], 'AB'), 'front').free).toEqual([])
    for (const datums of ['', 'A', 'B', 'AC', 'BC', 'BA', 'ACB']) expect(judge(both([1, 0.3], [1, 0.7], datums)).outcome, datums).toBe('sent-back')
  })

  it('is seated, measured, screwed into the wing and flown, and then cut open', () => {
    const drawing = both([1], [1])
    const steps = releaseEach(drawing, judge(drawing))
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'seat', 'seat', 'measure', 'mount', 'work', 'step-each'])
    expect(steps.slice(0, 3)).toMatchObject([{ datum: 'A', left: 3 }, { datum: 'B', left: 1 }, { datum: 'C', left: 0 }])
    const [measured, last] = [steps[3], steps.at(-1)]
    if (measured?.kind !== 'measure' || last?.kind !== 'step-each') throw new Error('Expected both')
    expect(measured.readings.map((r) => [r.feature, Number(r.offset.toFixed(3)), r.outside, r.inside])).toEqual([['front', 0.5, 0.5, 0.5], ['rear', -0.5, 0.5, 0.5]])
    expect(last.needs.map((n) => [n.feature, Number(n.step.toFixed(3)), Number(n.margin.toFixed(3))])).toEqual([['front', 0.6, -0.2], ['rear', -0.6, -0.2]])
    const narrow = both([0.6], [0.6])
    expect(releaseEach(narrow, judge(narrow)).at(-1)?.kind).toBe('scrap')
  })
})
