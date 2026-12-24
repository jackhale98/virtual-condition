import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, offsetClosedForm, poseFor, searchOffset, searchSkew, sidesOf, skewMost, skewShift } from '../../src/engine'
import type { Axis, Part, Reseated, Sides, Vec2 } from '../../src/engine'
import { prepareCheck } from '../../src/engine/judge/requirements'
import { frame as example, housing, locatedFrom } from '../../src/engine/rules/examples'

const rules = (part: Part) => checkDrawing(part).map((h) => h.rule)
const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)

const ORDERS: Axis[][] = [['z', 'y', 'x'], ['z', 'x', 'y'], ['y', 'z', 'x'], ['y', 'x', 'z'], ['x', 'z', 'y'], ['x', 'y', 'z']]
const square: Axis[] = ['z', 'y', 'x']
/** A bracket 100 long and 60 wide, with its bore 70 from the end and 35 from the long side. */
const bracket: Sides = { long: { length: 100, within: 0.05 }, end: { length: 60, within: 0.1 }, thickness: 14 }
const center: Vec2 = [70, 35]
const seat = (order: Axis[], sides = bracket): Reseated => ({ sides, order, center })

describe('a part measured in another order than it seats', () => {
  it('adds nothing when the order is the same', () => {
    expect(skewMost(seat(square))).toBeCloseTo(0, 12)
    expect(searchSkew(seat(square)).shift).toBeCloseTo(0, 9)
  })

  it('turns by the whole error of the end when the end comes before the long side', () => {
    // 0.1 over the 60 of the end turns the part, and the bore is 78.3 from the corner it turns about.
    expect(skewMost(seat(['z', 'x', 'y']))).toBeCloseTo((0.1 / 60) * Math.hypot(70, 35), 9)
  })

  it('leans by the whole error of the long side when that comes before the face', () => {
    expect(skewMost(seat(['y', 'z', 'x']))).toBeCloseTo(0.05, 9)
  })

  it('shows sides that their own frames accept', () => {
    for (const order of ORDERS) {
      const { skew } = searchSkew(seat(order))
      expect(Math.abs(skew.long)).toBeLessThanOrEqual(0.05 + 1e-9)
      expect(Math.abs(skew.end) + Math.abs(skew.turn)).toBeLessThanOrEqual(0.1 + 1e-9)
    }
  })

  const cases = fc.record({
    order: fc.constantFrom(...ORDERS), w: mm(40, 160), h: mm(30, 120), thickness: mm(5, 30), long: mm(0.01, 0.4), end: mm(0.01, 0.4), x: mm(0.1, 0.9), y: mm(0.1, 0.9),
  }).map(({ order, w, h, thickness, long, end, x, y }): Reseated => ({
    order, center: [x * w, y * h], sides: { long: { length: w, within: long }, end: { length: h, within: end }, thickness },
  }))

  it('search and formula agree', async () => {
    await fc.assert(fc.property(cases, (c) => { expect(Math.abs(searchSkew(c).shift - skewMost(c))).toBeLessThan(1e-6) }), { numRuns: 300, seed: 21 })
  })

  it('a search with no help from the corners of the zones reaches the formula and never passes it', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const [closed, found] = [skewMost(c), searchSkew(c, { starts: 'random', count: 12, seed: 4 }).shift]
      expect(found).toBeLessThan(closed + 1e-6)
      expect(found).toBeGreaterThan(closed - 0.002)
    }), { numRuns: 60, seed: 22 })
  }, 60_000)

  it.each(ORDERS)('leaves out only what the errors do to each other, a few thousandths at most: %s, %s, %s', (...order) => {
    // The most is where a thin side comes first, because its lean then turns the whole part.
    const { skew, shift } = searchSkew(seat(order))
    const real = Math.max(...skewShift(seat(order), skew, 1).map((p) => Math.hypot(...p)))
    expect(Math.abs(real - shift)).toBeLessThan(0.005)
  })

  it('tells the 3D view how the same part lies in either order', () => {
    const skew = { long: 0, end: 0, turn: 0.1 }
    // Against the long side first the end is out of square. Against the end first the whole part has turned.
    expect(poseFor(bracket, skew, square)).toEqual({ turn: [0, 0, 0], shift: [0, 0, 0] })
    const turned = poseFor(bracket, skew, ['z', 'x', 'y'])
    expect(turned.turn[2]).toBeCloseTo(0.1 / 60, 9)
    expect(turned.shift[0]).toBeCloseTo(0, 9)
    // Leaning the other way, it stands on the far end of its long side.
    expect(poseFor(bracket, { ...skew, turn: -0.1 }, ['z', 'x', 'y']).shift[1]).toBeCloseTo((0.1 / 60) * 100, 9)
  })
})

describe('the order of the datums on a drawing', () => {
  const ways = [['A', 'B', 'C'], ['A', 'C', 'B'], ['B', 'A', 'C'], ['B', 'C', 'A'], ['C', 'A', 'B'], ['C', 'B', 'A']]
  const to = (...letters: string[]) => example('position', { value: 0.1, datums: letters.map((letter) => ({ letter })) })
  const need = { type: 'max-offset' as const, part: 'housing', feature: 'tested', limit: 0.05 }

  // The judge can work them out. The game sends them back for as long as the bench cannot show what happens.
  it.each(ways.slice(1))('is not open to the player yet for %s, %s, %s', (...letters) => { expect(rules(housing([locatedFrom(...letters)]))).toEqual(['judged-yet']) })

  it('only works when it is the order the part seats in', () => {
    const [right, ...wrong] = ways.map((letters) => prepareCheck(need, new Map([['housing', housing([to(...letters)])]])))
    expect(right?.closedForm()).toBeCloseTo(0, 9)
    for (const check of wrong) {
      const margin = check.closedForm()
      expect(margin).toBeLessThan(-0.01)
      const worst = check.search()
      expect(worst.margin).toBeCloseTo(margin, 5)
      if (worst.type !== 'max-offset' || !worst.reseated) throw new Error('The worst part should say how it seats')
      const { ends } = worst.reseated
      // The drawing accepts it where it measures it, and it is too far off where it is used.
      expect(Math.max(...worst.state.ends.map((e) => Math.hypot(...e)))).toBeCloseTo(0.05, 5)
      expect(Math.max(...ends.map((e) => Math.hypot(...e)))).toBeCloseTo(0.05 - margin, 5)
    }
  })

  it('still needs all three', () => {
    expect(rules(housing([locatedFrom('C', 'A')]))).toEqual(['uncontrolled'])
    expect(rules(housing([locatedFrom('B', 'A')]))).toEqual(['uncontrolled'])
  })

  it('is not judged where nothing says how long the sides are, or how square', () => {
    const part = housing([locatedFrom('A', 'C', 'B')])
    const short = { ...part, features: part.features.map((f) => (f.kind === 'plane' ? { kind: f.kind, id: f.id, normal: f.normal } : f)) }
    expect(sidesOf(part)).toEqual({ long: { length: 100, within: 0.1 }, end: { length: 80, within: 0.1 }, thickness: 14.2 })
    expect(sidesOf(short)).toBeUndefined()
    expect(rules(short)).toEqual(['judged-yet'])
    const loose = { ...part, controls: part.controls.map((c) => (c.target.feature === 'end-stop' ? { ...c, segments: c.segments.map((s) => ({ ...s, datums: [{ letter: 'A' }] })) } : c)) }
    expect(sidesOf(loose)).toBeUndefined()
    expect(rules(loose)).toEqual(['uncontrolled'])
  })

  it('formula and search agree on a whole drawing at every modifier', async () => {
    await fc.assert(fc.property(fc.constantFrom(...ORDERS), mm(0.01, 0.4), fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined), mm(0.05, 0.4), (order, value, modifier, limit) => {
      const feature = { kind: 'cylinders' as const, id: 'bore', material: 'internal' as const, centers: [center], size: { min: 22, max: 22.05 }, statedCount: 1, squareTo: 'face' }
      const segment = { value, diameter: true, datums: [], ...(modifier && { modifier }) }
      const bore = { feature, frames: [{ characteristic: 'position' as const, segment, fixed: true }], reseated: seat(order) }
      expect(Math.abs(searchOffset(bore, limit).margin - offsetClosedForm(bore, limit))).toBeLessThan(1e-6)
    }), { numRuns: 60, seed: 24 })
  })

  it('keeps refusing a frame the game cannot measure', () => {
    expect(rules(housing([example('position', { datums: [{ letter: 'A' }, { letter: 'C', boundary: 'M' }, { letter: 'B' }] })]))).not.toEqual([])
  })
})
