import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createJudge, inspect, type CylinderPattern, type CylinderState, patternHold, requireFeature, type Vec2 } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { chooseFactor, clearance, crescent, exaggerate, move } from '../../src/stage/exaggerate'
import { axisFrames, bodyLimits, exampleState, type Look } from '../../src/stage/example'
import { offsetOutline } from '../../src/stage/solids'

const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p08-dowel-cover/puzzle.yaml'), 'utf8'))
const judge = createJudge(puzzle.problem)
const centers: readonly Vec2[] = [[40, 40], [-40, 40], [-40, -40], [40, -40]]
const offset = fc.double({ min: -0.2, max: 0.2, noNaN: true })
const end = fc.tuple(offset, offset)
const cylinder = (min: number, max: number) =>
  fc.record({ size: fc.double({ min, max, noNaN: true }), ends: fc.tuple(end, end) }) as fc.Arbitrary<CylinderState>

describe('exaggeration', () => {
  // Hand calculation: a 10.3 hole is 0.3 over the 10.0 dowel it is drawn against, and 0.3 × 20 = 6.
  it('magnifies the difference from the reference size, not the size', () => {
    const { radius } = exaggerate(20, 10)
    expect(radius(10)).toBe(5)
    expect(radius(10.3)).toBeCloseTo(8, 9)
    expect(radius(9.8)).toBeCloseTo(3, 9)
  })

  it('shows contact, clearance and overlap exactly where they really are', async () => {
    await fc.assert(fc.property(cylinder(9.8, 10), cylinder(10.1, 10.5), fc.constantFrom(20, 10, 5, 2, 1), fc.constantFrom(...centers), (pin, hole, k, center) => {
      const { cylinder: show } = exaggerate(k, 10)
      const gaps = [0, 1].map((e) => {
        const [a, b] = [hole.ends[e as 0 | 1], pin.ends[e as 0 | 1]]
        return (hole.size - pin.size) / 2 - Math.hypot(a[0] - b[0], a[1] - b[1])
      })
      expect(clearance(show(center, pin), show(center, hole))).toBeCloseTo(k * Math.min(...gaps), 9)
    }))
  })

  it.each<[string, Answer]>([
    ['solved', { count: 4, position: { value: 0.2, modifier: 'M', datums: [{ letter: 'A' }] } }],
    ['jams at 0.3', { count: 4, position: { value: 0.3, modifier: 'M', datums: [{ letter: 'A' }] } }],
    ['jams at 0.201', { count: 4, position: { value: 0.201, modifier: 'M', datums: [{ letter: 'A' }] } }],
    ['room to spare', { count: 4, position: { value: 0.05, modifier: 'M', datums: [{ letter: 'A' }] } }],
    ['jams at LMC', { count: 4, position: { value: 0.2, modifier: 'L', datums: [{ letter: 'A' }] } }],
  ])('shows the worst pair with the margin the engine found: %s', (_name, answer) => {
    const { worst, margin } = judge(answerToPart(puzzle, answer))
    if (worst?.type !== 'assembles' || margin === undefined) throw new Error('Expected a worst pair')
    const show = exaggerate(20, 10).cylinder
    const holes = move(centers, worst.holes, worst.movement)
    const gaps = centers.map((c, i) => clearance(show(c, worst.pins[i] as CylinderState), show(c, holes[i] as CylinderState)))
    expect(Math.min(...gaps)).toBeCloseTo((20 * margin) / 2, 4)
  })

  it('stays the same over the whole slider, and drops for silly values', () => {
    const size = { min: 10.3, max: 10.5 }
    const factor = (zone: number) => chooseFactor({ reference: 10, size, zone, room: 19 })
    expect([0, 0.2, 0.4, 0.6, 0.8].map(factor)).toEqual([20, 20, 20, 20, 20])
    expect(factor(1.5)).toBe(10)
    expect(factor(100)).toBe(1)
  })
})

describe('crescent', () => {
  const area = (points: Vec2[]) => Math.abs(points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] as Vec2
    return sum + x * ny - nx * y
  }, 0)) / 2

  it('is empty while the pin is inside the hole', () => {
    expect(crescent({ at: [0, 0], radius: 5 }, { at: [1, 0], radius: 6 })).toEqual([])
  })

  it('shows even the smallest overlap, on the side where it is', () => {
    const points = crescent({ at: [0.15, 0], radius: 5 }, { at: [0, 0], radius: 5.1 })
    expect(points.length).toBeGreaterThan(0)
    expect(points.every(([x]) => x > 0)).toBe(true)
  })

  it('covers exactly the part of the pin outside the hole', () => {
    const [r, d] = [5, 2]
    // Two equal circles: the lens they share has a known area.
    const shared = 2 * r * r * Math.acos(d / (2 * r)) - (d / 2) * Math.sqrt(4 * r * r - d * d)
    expect(area(crescent({ at: [0, 0], radius: r }, { at: [d, 0], radius: r }))).toBeCloseTo(Math.PI * r * r - shared, 1)
  })
})

describe('the example part', () => {
  const setup = (answer: Answer) => {
    const part = answerToPart(puzzle, answer)
    const pattern: CylinderPattern = requireFeature(part, 'holes', 'cylinders')
    const frames = axisFrames(part, 'holes')
    const make = (look: Partial<Look>) => exampleState(pattern, frames, patternHold(part, 'holes'), { size: 10.3, reach: 1, lean: 0, phase: 1, loose: 0.35, ...look })
    return { part, make }
  }
  const unit = fc.double({ min: 0, max: 1, noNaN: true })
  const looks = fc.record({ size: fc.double({ min: 10.3, max: 10.5, noNaN: true }), reach: unit, lean: unit, phase: fc.double({ min: 0, max: 50, noNaN: true }) })
  const A = [{ letter: 'A' }]
  const far = (s: CylinderState | undefined) => Math.max(...(s?.ends ?? []).map(([x, y]) => Math.hypot(x, y)))
  const leanOf = ({ ends: [a, b] }: CylinderState): Vec2 => [a[0] - b[0], a[1] - b[1]]
  const lean = (s: CylinderState | undefined) => Math.hypot(...leanOf(s as CylinderState))

  it.each<[string, Answer]>([
    ['MMC', { count: 4, position: { value: 0.2, modifier: 'M', datums: A } }],
    ['LMC', { count: 4, position: { value: 0.2, modifier: 'L', datums: A } }],
    ['RFS', { count: 4, position: { value: 0.2, datums: A } }],
    ['with a tighter perpendicularity', { count: 4, position: { value: 0.2, datums: A }, perpendicularity: { value: 0.05, modifier: 'M', datums: A } }],
  ])('is always one the drawing accepts, wherever its sliders are: %s', async (_name, answer) => {
    const { part, make } = setup(answer)
    await fc.assert(fc.property(looks, (look) => inspect(part, 'holes', { kind: 'cylinders', cylinders: make(look) })))
  })

  // The sliders show everything the drawing allows, not only what decides the fit.
  it('reaches both ends of what the drawing allows', () => {
    const { make } = setup({ count: 4, position: { value: 0.2, modifier: 'M', datums: A } })
    expect(far(make({ size: 10.5, reach: 0 })[0])).toBe(0)
    // 0.2 stated and 0.2 bonus is a zone of 0.4, so the axis can be 0.2 off, or lean 0.4 from side to side.
    make({ size: 10.5 }).forEach((s) => { expect(far(s)).toBeCloseTo(0.2, 9) })
    make({ size: 10.5, lean: 1 }).forEach((s) => { expect(lean(s)).toBeCloseTo(0.4, 9) })
    make({ size: 10.5, reach: 0, lean: 1 }).forEach((s) => { expect(lean(s)).toBeCloseTo(0.2, 9) })
  })

  it('leans no further than a perpendicularity frame lets it, wherever the hole is', () => {
    const { make } = setup({ count: 4, perpendicularity: { value: 0.1, modifier: 'M', datums: A } })
    make({ size: 10.4, lean: 1 }).forEach((s) => { expect(lean(s)).toBeCloseTo(0.2, 9) })
    make({ size: 10.4, lean: 0 }).forEach((s) => { expect(lean(s)).toBeCloseTo(0, 9) })
    expect(far(make({ reach: 1 })[0])).toBeGreaterThan(0.2)
  })

  it('lets the holes that the callout misses wander, wherever the sliders are', () => {
    const { make } = setup({ position: { value: 0.1, modifier: 'M', datums: A } })
    for (const reach of [0, 1]) {
      const [first, ...others] = make({ reach })
      expect(far(first)).toBeLessThanOrEqual(0.05 + 1e-9)
      others.forEach((s) => { expect(far(s)).toBeGreaterThan(0.2) })
    }
  })

  it('leans every hole the same way when they are held to each other but not square', () => {
    const { make } = setup({ count: 4, position: { value: 0, modifier: 'M', datums: [] } })
    const leans = make({ lean: 1, phase: 2 }).map(leanOf)
    expect(Math.hypot(...(leans[0] as Vec2))).toBeGreaterThan(0.2)
    leans.forEach((l) => { expect(l[0]).toBeCloseTo((leans[0] as Vec2)[0], 9) })
  })

  it('leans each hole its own way when nothing holds them to each other or to a datum', () => {
    const { make } = setup({ count: 4, perpendicularity: { value: 0.5, datums: [], diameter: false } })
    const ways = make({ lean: 1 }).map((s) => Math.atan2(...leanOf(s)).toFixed(2))
    expect(new Set(ways).size).toBe(4)
    make({ lean: 1 }).forEach((s) => { expect(lean(s)).toBeGreaterThan(0.2) })
  })

  it('leans freely the way that two flat planes leave open', () => {
    const { make } = setup({ count: 4, perpendicularity: { value: 0.05, datums: A, diameter: false } })
    make({ lean: 1 }).forEach((s) => {
      const [x, y] = leanOf(s)
      expect(Math.abs(x)).toBeLessThanOrEqual(0.05 + 1e-9)
      expect(Math.abs(y)).toBeGreaterThan(0.15)
    })
  })

  it('takes the face and the outline to the limits on their own frames', () => {
    const { part } = setup({})
    expect(bodyLimits(part)).toEqual({ face: 0.05, outside: 0.5, inside: 0.5 })
  })
})

describe('the outline as made', () => {
  const square: Vec2[] = [[60, 50], [-60, 50], [-60, -50], [60, -50]]
  it('moves every side by the same amount', () => {
    expect(offsetOutline(square, 2)).toEqual([[62, 52], [-62, 52], [-62, -52], [62, -52]])
    expect(offsetOutline(square, -3)).toEqual([[57, 47], [-57, 47], [-57, -47], [57, -47]])
  })
})
