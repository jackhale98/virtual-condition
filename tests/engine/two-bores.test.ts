import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, createJudge, distanceClosedForm, type Gears, findLoose, inspect, searchDistance, EPSILON } from '../../src/engine'
import type { CylinderState, DatumReference, Part, Problem } from '../../src/engine'
import { prepareCheck } from '../../src/engine/judge/requirements'
import { frame, gearHousing } from '../../src/engine/rules/examples'

const rules = (part: Part) => checkDrawing(part).map((h) => h.rule)
const to = (value: number, letters: string, more: { modifier?: 'M' | 'L'; boundary?: 'M' } = {}) => frame('position', {
  value, datums: [...letters].map((letter): DatumReference => ({ letter, ...(letter === 'D' && more.boundary && { boundary: more.boundary }) })), ...(more.modifier && { modifier: more.modifier }),
})
const need = { type: 'center-distance' as const, part: 'gear housing', from: 'first', to: 'tested', limit: 0.05 }
const check = (part: Part) => prepareCheck(need, new Map([[part.id, part]]))
const margin = (value: number, letters: string) => check(gearHousing([to(value, letters)])).closedForm()

describe('two bores that carry a pair of gears', () => {
  it('cannot be close enough together while each is measured from the edges', () => {
    // The first bore may be 0.1 off by itself, which is already more than the gears allow.
    expect(margin(0.08, 'ABC')).toBeCloseTo(0.05 - 0.1 - 0.04, 9)
    expect(margin(0.001, 'ABC')).toBeLessThan(0)
  })

  it('are held by a frame that measures the second from the first', () => {
    // What is left of 0.05 once the first bore has leaned by its own 0.02, half of it at either face.
    expect(margin(0.08, 'ADB')).toBeCloseTo(0, 9)
    expect(margin(0.08, 'ADC')).toBeCloseTo(0, 9)
    expect(margin(0.1, 'ADB')).toBeCloseTo(-0.01, 9)
  })

  it('may be a little looser when the first bore comes before the face', () => {
    // The second then leans along with the first, so the lean costs nothing.
    for (const letters of ['DAB', 'DAC', 'DBA']) expect(margin(0.1, letters)).toBeCloseTo(0, 9)
  })

  it('takes the lean of the first from its position when nothing holds it squarer', () => {
    const { controls, ...rest } = gearHousing([to(0.08, 'ADB')])
    const leaning = { ...rest, controls: controls.filter((c) => c.id !== 'perpendicularity-first') }
    expect(check(leaning).closedForm()).toBeCloseTo(0.05 - 0.04 - 0.1, 9)
    expect(check(leaning).search().margin).toBeCloseTo(0.05 - 0.04 - 0.1, 5)
  })

  it('gives a part that inspection accepts and that is as bad as the formula says', () => {
    for (const letters of ['ABC', 'ADB', 'ADC', 'DAB', 'DCA']) {
      const part = gearHousing([to(0.12, letters)])
      const worst = check(part).search()
      if (worst.type !== 'center-distance') throw new Error('Expected a distance')
      const { state, from, distance, end } = worst
      expect(inspect(part, 'tested', { kind: 'cylinders', cylinders: [state], others: { first: from } })).toBe(true)
      const [a, b] = [from.ends[end], state.ends[end]]
      expect(distance).toBeCloseTo(Math.hypot(32 + b[0] - a[0], 24 + b[1] - a[1]), 9)
      expect(Math.abs(distance - 40)).toBeCloseTo(0.05 - worst.margin, 9)
      // Too close and too far are just as bad. Bores that are both measured from the edges are shown too close, so that
      // the gears bind, and one that follows the other is shown too far from it, so that they rattle.
      const way = letters === 'ABC' ? -1 : 1
      expect(Math.sign(distance - 40)).toBe(way)
      // A hair further and the drawing rejects it.
      const further: CylinderState = { ...state, ends: [0, 1].map((k) => { const [x, y] = state.ends[k as 0 | 1]; return [x + way * 0.8e-4, y + way * 0.6e-4] as const }) as unknown as CylinderState['ends'] }
      expect(inspect(part, 'tested', { kind: 'cylinders', cylinders: [further], others: { first: from } })).toBe(false)
    }
  })

  it('formula and search agree, whatever the frames say', async () => {
    const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)
    const modifier = fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined)
    const size = fc.tuple(mm(20, 24), mm(0, 0.3)).map(([min, more]) => ({ min, max: min + more }))
    const framed = fc.record({ size, value: mm(0, 0.4), modifier })
    await fc.assert(fc.property(framed, framed, fc.option(mm(0, 0.1), { nil: undefined }), fc.constantFrom<Gears['measured'][]>('apart', 'square', 'along'), mm(0.02, 0.3), (first, second, lean, measured, limit) => {
      const bore = ({ size: limits, value, modifier: m }: typeof first, center: readonly [number, number]) => ({
        feature: { kind: 'cylinders' as const, id: 'bore', material: 'internal' as const, centers: [center], size: limits, statedCount: 1, squareTo: 'face' },
        frames: [{ characteristic: 'position' as const, fixed: true, segment: { value, diameter: true, datums: [], ...(m && { modifier: m }) } }],
      })
      const from = bore(first, [30, 28])
      const pair: Gears = {
        from: { ...from, frames: [...from.frames, ...(lean === undefined ? [] : [{ characteristic: 'perpendicularity' as const, segment: { value: lean, diameter: true, datums: [] } }])] },
        to: bore(second, [62, 52]), measured,
      }
      expect(searchDistance(pair, limit).margin).toBeCloseTo(distanceClosedForm(pair, limit), 5)
    }), { numRuns: 60 })
  })
})

describe('a frame that names a bore as its datum', () => {
  it('needs something to stop the part turning about that bore', () => {
    expect(rules(gearHousing([to(0.08, 'AD')]))).toEqual(['uncontrolled'])
    expect(findLoose(gearHousing([to(0.08, 'AD')]))[0]?.detail).toBe('It could still turn.')
    expect(rules(gearHousing([to(0.08, 'AB')]))).toEqual(['uncontrolled'])
    expect(rules(gearHousing([to(0.08, 'D')]))).toEqual(['uncontrolled'])
    for (const letters of ['ABC', 'ADB', 'ADC', 'DAB', 'DBA']) expect(rules(gearHousing([to(0.08, letters)]))).toEqual([])
  })

  it('is sent back where the game cannot say yet what it does', () => {
    // The side would place it one way and the bore the other.
    for (const letters of ['ABD', 'ACD', 'BDA', 'ACB']) expect(rules(gearHousing([to(0.08, letters)]))).toEqual(['judged-yet'])
    expect(rules(gearHousing([to(0.08, 'ADB', { boundary: 'M' })]))).toEqual(['judged-yet'])
  })
})

describe('the score for the second bore', () => {
  const problem: Problem = {
    parts: [], player: { part: 'gear housing', features: ['tested'] }, requirements: [need], solvedAt: 0.95,
    batch: { tested: {
      kind: 'cylinders', seed: 5, count: 1500, size: { min: 26, max: 26.02 }, locationSpread: 0.015, tiltSpread: 0.002,
      after: { feature: 'first', size: { min: 26, max: 26.02 }, locationSpread: 0.03, tiltSpread: 0.003 },
    } },
    reference: gearHousing([to(0.08, 'ADB')]),
  }
  const judge = createJudge(problem)
  const outcome = (value: number, letters: string) => judge(gearHousing([to(value, letters)]))

  it('is full for the reference, and for the frame that lets the second lean with the first', () => {
    expect(outcome(0.08, 'ADB')).toMatchObject({ outcome: 'solved', score: 1 })
    expect(outcome(0.1, 'DAB').outcome).toBe('solved')
    expect(outcome(0.1, 'ADB').outcome).toBe('jams')
    expect(outcome(0.08, 'ABC').outcome).toBe('jams')
    expect(outcome(0.03, 'ADB').outcome).toBe('wasteful')
  })

  it('remembers a verdict only for drawings that mean the same', () => {
    // The third datum only stops a movement that is stopped already. A fresh judge has nothing to remember.
    const drawings = ['DAB', 'DBA', 'DAC', 'ADB', 'ADC', 'ABC'].flatMap((letters) => [0.03, 0.08, 0.1].flatMap((value) => [undefined, 'M' as const].map((modifier) => gearHousing([to(value, letters, modifier && { modifier })]))))
    for (const drawing of drawings) judge(drawing)
    for (const drawing of drawings) expect(judge(drawing)).toEqual(createJudge(problem)(drawing))
    expect(outcome(0.1, 'DAB').margin).not.toBeCloseTo(outcome(0.1, 'ADB').margin ?? 0, 4)
  })

  it('leaves out housings whose first bore is wrong already', () => {
    const at = (x: number): CylinderState => ({ size: 26.01, ends: [[x, 0], [x, 0]] })
    const part = gearHousing([to(0.08, 'ADB')])
    expect(inspect(part, 'tested', { kind: 'cylinders', cylinders: [at(0.09)], others: { first: at(0.09) } })).toBe(true)
    expect(inspect(part, 'tested', { kind: 'cylinders', cylinders: [at(0.11)], others: { first: at(0.11) } })).toBe(false)
  })

  it('shows a rejected housing whose two bores both moved', () => {
    const { rejected } = outcome(0.03, 'ADB')
    if (rejected?.kind !== 'cylinders') throw new Error('Expected a rejected part')
    expect(rejected.others?.first).toBeDefined()
    expect(EPSILON).toBeLessThan(1e-5)
  })
})
