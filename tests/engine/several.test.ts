import { describe, expect, it } from 'vitest'
import { type BatchSpec, checkDrawing, type Control, createJudge, createTrial, findLoose, type Part, type Problem, releaseEach } from '../../src/engine'
import { circularRunout, totalRunout } from '../../src/parts/callouts'
import { steppedShaft } from '../../src/parts/shafts'

/** A seal touches one ring of the neck, and the whole length of the drum runs close to something. */
const shaft = (...controls: Control[]): Part => steppedShaft({
  id: 'shaft', profile: 0.3, journals: { size: { min: 39.98, max: 40 }, long: 40, runout: 0.01 },
  steps: [{ id: 'neck', size: { min: 44.84, max: 45 }, long: 30 }, { across: 50, long: 150 }, { id: 'drum', size: { min: 59.9, max: 60 }, long: 110 }],
  controls,
})
const neck = (value: number) => circularRunout('neck', value, 'A-B')
const drum = (value: number) => totalRunout('drum', value, 'A-B')
const turned = (seed: number, size: { min: number; max: number }, taperSpread: number): BatchSpec => ({ kind: 'turned', seed, count: 600, size, eccentricSpread: 0.007, taperSpread })

const problem: Problem = {
  parts: [shaft()], player: { part: 'shaft', features: ['neck', 'drum'] },
  requirements: [
    { type: 'max-fim', part: 'shaft', feature: 'neck', over: 'any-one-section', limit: 0.05 },
    { type: 'max-fim', part: 'shaft', feature: 'drum', over: 'whole-surface', limit: 0.08 },
  ],
  batch: { neck: turned(1, { min: 44.86, max: 44.98 }, 0.06), drum: turned(2, { min: 59.92, max: 59.98 }, 0.01) },
  reference: shaft(neck(0.05), drum(0.08)), solvedAt: 0.95,
}
const judge = createJudge(problem)

describe('a part with several features that are the player\'s', () => {
  it('is solved when each of them has what it needs, and says how each one did', () => {
    const verdict = judge(shaft(neck(0.05), drum(0.08)))
    expect(verdict.outcome).toBe('solved')
    expect(verdict.score).toBe(1)
    expect(verdict.needs?.map((n) => [n.feature, Number(n.margin.toFixed(6))])).toEqual([['neck', 0], ['drum', 0]])
  })

  it('fails when only one of them does, whichever that is', () => {
    const one = judge(shaft(neck(0.07), drum(0.08)))
    expect(one.outcome).toBe('jams')
    expect(one.margin).toBeCloseTo(-0.02, 6)
    expect(one.needs?.map((n) => n.margin < -1e-6)).toEqual([true, false])
    // Every ring of the drum runs true enough, but its size limits still let it taper by 0.05.
    const other = judge(shaft(neck(0.05), circularRunout('drum', 0.08, 'A-B')))
    expect(other.margin).toBeCloseTo(-0.05, 6)
    expect(other.needs?.map((n) => n.margin < -1e-6)).toEqual([false, true])
    expect(other.worst).toBe(other.needs?.[1]?.worst)
  })

  it('is wasteful when one of them asks for more than it needs, and shows a whole part that it turned down', () => {
    const drawing = shaft(totalRunout('neck', 0.05, 'A-B'), drum(0.08))
    const { outcome, margin, score, rejected, rejectedPart } = judge(drawing)
    expect(outcome).toBe('wasteful')
    expect(margin).toBeCloseTo(0, 6)
    expect(score).toBeLessThan(0.9)
    expect(rejectedPart?.feature).toBe('neck')
    expect(Object.keys(rejectedPart?.made ?? {})).toEqual(['neck', 'drum'])
    expect(rejected).toBe(rejectedPart?.made.neck)
  })

  it('is sent back while one of them has nothing on it', () => {
    expect(findLoose(shaft(neck(0.05))).map((l) => l.feature)).toEqual(['drum'])
    expect(judge(shaft(neck(0.05))).rules.map((r) => r.rule)).toContain('uncontrolled')
    expect(judge(shaft(drum(0.08))).outcome).toBe('sent-back')
    expect(checkDrawing(shaft(neck(0.05), drum(0.08)))).toEqual([])
  })

  it('checks each of them against its own frames, and then all of them have to work at once', () => {
    const drawing = shaft(neck(0.07), circularRunout('drum', 0.02, 'A-B'), totalRunout('drum', 0.08, 'A-B'))
    const steps = releaseEach(drawing, judge(drawing))
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'indicate', 'indicate', 'indicate', 'turn-each'])
    expect(steps.flatMap((s) => (s.kind === 'indicate' ? [[s.feature, s.over, s.allowed]] : []))).toEqual([['neck', 'any-one-section', 0.07], ['drum', 'any-one-section', 0.02], ['drum', 'whole-surface', 0.08]])
    // The drum wobbles by 0.02 and tapers by 0.05, so it moves less than its own total runout would let it.
    const last = steps.at(-1)
    if (last?.kind !== 'turn-each') throw new Error('Expected all of them to turn')
    expect(last.needs.map((n) => [n.feature, Number(n.movement.toFixed(4)), n.limit])).toEqual([['neck', 0.07, 0.05], ['drum', 0.07, 0.08]])
    const scrapped = shaft(totalRunout('neck', 0.05, 'A-B'), drum(0.08))
    const scrap = releaseEach(scrapped, judge(scrapped)).at(-1)
    expect(scrap?.kind === 'scrap' && Object.keys(scrap.made ?? {})).toEqual(['neck', 'drum'])
  })

  it('needs a batch for each of them, all of the same number of parts', () => {
    const { neck: first, drum: second } = problem.batch
    if (!first || !second) throw new Error('Expected two batches')
    expect(() => createJudge({ ...problem, batch: { neck: first } })).toThrow('There is no batch for drum')
    expect(() => createJudge({ ...problem, batch: { neck: first, drum: { ...second, count: 500 } } })).toThrow('as many')
  })

  it('needs every requirement to be about one of them', () => {
    expect(() => createJudge({ ...problem, player: { part: 'shaft', features: ['neck'] } })).toThrow('drum')
    expect(() => createJudge({ ...problem, requirements: problem.requirements.slice(0, 1) })).toThrow('Nothing depends on drum')
    expect(() => createTrial(problem)).toThrow('one feature')
  })
})

describe('a shaft with steps', () => {
  it('is fully defined by its frames, its sizes and the general profile for the rest', () => {
    const part = shaft(neck(0.05), drum(0.08))
    expect(findLoose(part)).toEqual([])
    // Without the model there is nothing that says how long each step is.
    const { looks: _looks, ...bare } = part
    expect(findLoose(bare).map((l) => l.detail)).toContain('Nothing says how long it is.')
  })
})
