import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bestFit, closedFormMargin, conforms, createRandom, JudgeDisagreement, passesGauge, requireAgreement, searchWorstPair } from '../../src/engine'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../../src/engine'

const layouts: Vec2[][] = [
  [[40, 40], [-40, 40], [-40, -40], [40, -40]],
  [[30, 0], [-30, 0]],
  [[0, 0], [60, 0], [60, 25]],
  [[-50, 10], [-20, -30], [5, 22], [40, -8], [55, 35]],
]
const pattern = (material: 'internal' | 'external', centers: Vec2[], min: number, max: number): CylinderPattern => ({
  kind: 'cylinders', id: material, material, centers, size: { min, max }, statedCount: 1, squareTo: 'face',
})
const frame = (value: number, modifier?: 'M' | 'L'): Segment => ({ value, diameter: true, datums: [{ letter: 'A' }], ...(modifier && { modifier }) })

const modifiers = fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined)
const mm = (min: number, max: number) => fc.integer({ min: min * 1000, max: max * 1000 }).map((v) => v / 1000)
const cases = fc
  .record({
    centers: fc.constantFrom(...layouts),
    pinMin: mm(9.7, 9.95), pinRange: mm(0.01, 0.2), pinTol: mm(0.01, 0.3), pinMod: modifiers,
    holeMin: mm(10, 10.6), holeRange: mm(0.01, 0.3), holeTol: mm(0.01, 0.4), holeMod: modifiers,
  })
  .map((c) => ({
    pin: pattern('external', c.centers, c.pinMin, c.pinMin + c.pinRange),
    pinFrame: frame(c.pinTol, c.pinMod),
    hole: pattern('internal', c.centers, c.holeMin, c.holeMin + c.holeRange),
    holeFrame: frame(c.holeTol, c.holeMod),
  }))

describe('worst part', () => {
  it('search and closed form agree', async () => {
    await fc.assert(fc.property(cases, (c) => {
      expect(Math.abs(searchWorstPair(c).margin - closedFormMargin(c))).toBeLessThan(1e-6)
    }), { numRuns: 150, seed: 1 })
  })

  // The normal search begins from arrangements known to be bad. This one is given no such help,
  // so agreement here means the closed form is confirmed rather than repeated.
  it('a search from random starts alone reaches the closed form and never passes it', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const closed = closedFormMargin(c)
      const found = searchWorstPair(c, { starts: 'random', count: 12, finestStep: 0.005, seed: 21 }).margin
      expect(found).toBeGreaterThan(closed - 1e-6)
      expect(found).toBeLessThan(closed + 0.002)
    }), { numRuns: 25, seed: 2 })
  }, 120_000)

  it('returns parts that are legal to the drawing', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const worst = searchWorstPair(c)
      expect(conforms(c.pin, [{ characteristic: 'position', segment: c.pinFrame }], worst.pins)).toBe(true)
      expect(conforms(c.hole, [{ characteristic: 'position', segment: c.holeFrame }], worst.holes)).toBe(true)
    }), { numRuns: 100, seed: 3 })
  })

  it('never improves when a tolerance is loosened', async () => {
    await fc.assert(fc.property(cases, mm(0.001, 0.2), (c, extra) => {
      const looser = { ...c, holeFrame: { ...c.holeFrame, value: c.holeFrame.value + extra } }
      expect(closedFormMargin(looser)).toBeLessThan(closedFormMargin(c))
    }), { numRuns: 100, seed: 4 })
  })

  it('refuses a single pin and hole, where tilt decides and is not modelled yet', () => {
    const c = { pin: pattern('external', [[0, 0]], 9.8, 10), pinFrame: frame(0.1), hole: pattern('internal', [[0, 0]], 10.3, 10.5), holeFrame: frame(0.1) }
    expect(() => closedFormMargin(c)).toThrow(/single/)
  })
})

/** A random legal part: each axis end is anywhere in its zone, so axes may tilt. */
function randomLegal(feature: CylinderPattern, segment: Segment, random: () => number): CylinderState[] {
  const { min, max } = feature.size
  return feature.centers.map(() => {
    const size = min + (max - min) * random()
    const mmc = feature.material === 'internal' ? min : max
    const lmc = feature.material === 'internal' ? max : min
    const bonus = segment.modifier === 'M' ? Math.abs(size - mmc) : segment.modifier === 'L' ? Math.abs(size - lmc) : 0
    const end = (): Vec2 => {
      const r = ((segment.value + bonus) / 2) * Math.sqrt(random())
      const a = 2 * Math.PI * random()
      return [r * Math.cos(a), r * Math.sin(a)]
    }
    return { size, ends: [end(), end()] }
  })
}

describe('virtual condition gauge', () => {
  it('passes every legal cover, tilted ones included, when the closed form says it fits', async () => {
    const random = createRandom(5)
    await fc.assert(fc.property(cases, (c) => {
      const gauge = closedFormMargin(c) // clearance left over between the two boundaries
      const boundary = gaugeDiameter(c.pin, c.pinFrame)
      for (let k = 0; k < 40; k++) {
        // Shrink the gauge or grow it so the pair is exactly line to line.
        expect(passesGauge(c.hole.centers, randomLegal(c.hole, c.holeFrame, random), boundary + gauge)).toBe(true)
      }
    }), { numRuns: 40, seed: 6 })
  })
})

describe('inspection', () => {
  const hole = pattern('internal', layouts[0] as Vec2[], 10.3, 10.5)
  const centered = (size: number): CylinderState[] => hole.centers.map(() => ({ size, ends: [[0, 0], [0, 0]] }))
  const position = [{ characteristic: 'position', segment: frame(0.2, 'M') }] as const

  it('rejects sizes outside the limits, however well placed', () => {
    expect(conforms(hole, position, centered(10.3))).toBe(true)
    expect(conforms(hole, position, centered(10.5))).toBe(true)
    expect(conforms(hole, position, centered(10.299))).toBe(false)
    expect(conforms(hole, position, centered(10.501))).toBe(false)
  })

  it('lets a pattern shift as a group, but not one hole alone', () => {
    const shifted = (move: (i: number) => Vec2) => hole.centers.map((_, i): CylinderState => ({ size: 10.3, ends: [move(i), move(i)] }))
    expect(conforms(hole, position, shifted(() => [3, -2]))).toBe(true)
    expect(conforms(hole, position, shifted((i) => (i === 0 ? [0.3, 0.3] : [0, 0])))).toBe(false)
  })

  it('limits tilt with perpendicularity but not location', () => {
    const tilted = (t: number) => hole.centers.map((): CylinderState => ({ size: 10.3, ends: [[1, 0], [1 + t, 0]] }))
    const square = [{ characteristic: 'perpendicularity', segment: frame(0.05) }] as const
    expect(conforms(hole, square, tilted(0.05))).toBe(true)
    expect(conforms(hole, square, tilted(0.051))).toBe(false)
  })
})

describe('disagreement between the two methods', () => {
  it('stops the judge, in either direction and for a missing number', () => {
    expect(() => requireAgreement(0.1, 0.1)).not.toThrow()
    expect(() => requireAgreement(0.1, 0.1001)).toThrow(JudgeDisagreement)
    expect(() => requireAgreement(0.1001, 0.1)).toThrow(JudgeDisagreement)
    expect(() => requireAgreement(0.1, NaN)).toThrow(JudgeDisagreement)
  })
})

describe('gauge exactness', () => {
  // If the gauge overlaps by some amount, pins pushed within their own zones overlap by the same amount.
  it('a failed gauge always means a legal mating part that jams', async () => {
    const random = createRandom(9)
    await fc.assert(fc.property(cases, (c) => {
      const centers = c.hole.centers
      const push = c.pinFrame.value / 2
      const offsets = centers.map((): Vec2 => [(random() - 0.5) * 0.6, (random() - 0.5) * 0.6])
      const clearances = centers.map(() => 0.05)
      const gauge = bestFit(centers, offsets, clearances.map((v) => v - push))
      const against = offsets.map(([ox, oy], i): Vec2 => {
        const [px, py] = centers[i] as Vec2
        const [dx, dy] = [ox + gauge.x - gauge.rotation * py, oy + gauge.y + gauge.rotation * px]
        const length = Math.hypot(dx, dy)
        return length < 1e-9 ? [ox, oy] : [ox + (push * dx) / length, oy + (push * dy) / length]
      })
      expect(Math.abs(bestFit(centers, against, clearances).value - gauge.value)).toBeLessThan(1e-4)
    }), { numRuns: 200, seed: 8 })
  })
})

function gaugeDiameter(pin: CylinderPattern, segment: Segment): number {
  // Written out here on purpose, so the test does not lean on the code it checks.
  const range = pin.size.max - pin.size.min
  return pin.size.max + segment.value + (segment.modifier === 'L' ? range : 0)
}
