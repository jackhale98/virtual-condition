import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bestFit, EPSILON, fits } from '../../src/engine/judge/fit'
import { createRandom } from '../../src/engine/judge/random'
import type { Vec2 } from '../../src/engine/model/types'

/** Slow, simple reference: three nested ternary searches. Valid because the objective is convex. */
function bruteForce(points: Vec2[], offsets: Vec2[], clearances: number[], slides = 0.4 * Math.SQRT2): number {
  const flat = points.map(([px, py], i) => {
    const [ex, ey] = offsets[i] as Vec2
    return { px, py, ex, ey, c: clearances[i] as number }
  })
  const objective = (x: number, y: number, t: number) => {
    let worst = -Infinity
    for (const { px, py, ex, ey, c } of flat) {
      const a = ex + x - t * py
      const b = ey + y + t * px
      const v = Math.sqrt(a * a + b * b) - c
      if (v > worst) worst = v
    }
    return worst
  }
  const minimise = (f: (v: number) => number, half: number) => {
    let lo = -half
    let hi = half
    for (let i = 0; i < 34; i++) {
      const a = lo + (hi - lo) / 3
      const b = hi - (hi - lo) / 3
      if (f(a) < f(b)) hi = b
      else lo = a
    }
    return f((lo + hi) / 2)
  }
  const wide = Math.min(0.4, slides)
  return minimise((x) => minimise((y) => minimise((t) => objective(x, y, t), 0.02), Math.min(0.4, Math.sqrt(slides ** 2 - x ** 2))), wide)
}

const patterns: Record<string, Vec2[]> = {
  'two points': [[30, 0], [-30, 0]],
  'square of four': [[40, 40], [-40, 40], [-40, -40], [40, -40]],
  'lopsided three': [[0, 0], [60, 0], [60, 25]],
  'uneven five': [[-50, 10], [-20, -30], [5, 22], [40, -8], [55, 35]],
}

describe('bestFit', () => {
  // The first fast solver matched the closed form on symmetric patterns, yet was wrong by up to
  // 0.22 mm on random ones. Keep these cases random and asymmetric.
  it.each(Object.entries(patterns))('matches brute force on random offsets: %s', (_name, points) => {
    const random = createRandom(11)
    let hadToMove = 0
    for (let k = 0; k < 40; k++) {
      const offsets = points.map((): Vec2 => [(random() - 0.5) * 0.4, (random() - 0.5) * 0.4])
      const clearances = points.map(() => random() * 0.1)
      const expected = bruteForce(points, offsets, clearances)
      const { value } = bestFit(points, offsets, clearances)
      expect(Math.abs(value - expected)).toBeLessThan(1e-5)
      const unmoved = Math.max(...offsets.map((e, i) => Math.hypot(...e) - (clearances[i] as number)))
      if (unmoved - value > 1e-3) hadToMove++
    }
    expect(hadToMove).toBeGreaterThan(20)
  })

  it.each(Object.entries(patterns))('never slides further than it can, and does as well as that allows: %s', (_name, points) => {
    const random = createRandom(12)
    let stopped = 0
    for (let k = 0; k < 24; k++) {
      const [ox, oy] = [(random() - 0.5) * 0.4, (random() - 0.5) * 0.4]
      const offsets = points.map((): Vec2 => [ox + (random() - 0.5) * 0.2, oy + (random() - 0.5) * 0.2])
      const clearances = points.map(() => random() * 0.1)
      const slides = random() * 0.15
      const { value, x, y } = bestFit(points, offsets, clearances, slides)
      expect(Math.hypot(x, y)).toBeLessThanOrEqual(slides + 1e-9)
      expect(Math.abs(value - bruteForce(points, offsets, clearances, slides))).toBeLessThan(1e-5)
      if (value - bestFit(points, offsets, clearances).value > 1e-3) stopped++
    }
    expect(stopped).toBeGreaterThan(8)
  })

  it('stands still when it cannot slide at all, and with room to spare is not held', () => {
    const [points, offsets] = [patterns['square of four'] as Vec2[], [[0.3, 0], [0.3, 0], [0.3, 0], [0.3, 0]] as Vec2[]]
    expect(bestFit(points, offsets, [0, 0, 0, 0], 0).value).toBeCloseTo(0.3, 6)
    expect(bestFit(points, offsets, [0, 0, 0, 0], 0.1).value).toBeCloseTo(0.2, 9)
    expect(bestFit(points, offsets, [0, 0, 0, 0], 1).value).toBeLessThan(1e-5)
  })

  it('returns the movement that achieves the reported value', () => {
    const points = patterns['uneven five'] as Vec2[]
    const random = createRandom(3)
    for (let k = 0; k < 50; k++) {
      const offsets = points.map((): Vec2 => [random() - 0.5, random() - 0.5])
      const clearances = points.map(() => random() * 0.2)
      const { value, x, y, rotation } = bestFit(points, offsets, clearances)
      const achieved = Math.max(
        ...points.map(([px, py], i) => {
          const [ex, ey] = offsets[i] as Vec2
          return Math.hypot(ex + x - rotation * py, ey + y + rotation * px) - (clearances[i] as number)
        }),
      )
      expect(achieved).toBeCloseTo(value, 9)
    }
  })

  it('is unaffected by moving one part as a whole', async () => {
    const points = patterns['uneven five'] as Vec2[]
    const small = fc.double({ min: -0.3, max: 0.3, noNaN: true })
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(small, small), { minLength: 5, maxLength: 5 }),
        small, small, fc.double({ min: -0.004, max: 0.004, noNaN: true }),
        (offsets, dx, dy, turn) => {
          const clearances = points.map(() => 0.05)
          const moved = offsets.map(([ex, ey], i): Vec2 => {
            const [px, py] = points[i] as Vec2
            return [ex + dx - turn * py, ey + dy + turn * px]
          })
          const a = bestFit(points, offsets, clearances).value
          const b = bestFit(points, moved, clearances).value
          expect(Math.abs(a - b)).toBeLessThan(1e-5)
        },
      ),
      { numRuns: 200, seed: 5 },
    )
  })
})

// Most parts clearly fit or clearly do not, and saying so early is much faster. It must never change an answer.
describe('fits', () => {
  it('agrees with the full fit on random, uneven patterns', () => {
    const random = createRandom(11)
    const spread = (size: number) => (random() - 0.5) * 2 * size
    let [yes, no] = [0, 0]
    for (let i = 0; i < 4000; i++) {
      const n = 1 + Math.floor(random() * 6)
      const points = Array.from({ length: n }, () => [spread(60), spread(40)] as const)
      // Both ends of an axis share a point, which leaves no line between them to measure along.
      const all = i % 3 === 0 ? points.flatMap((p) => [p, p]) : points
      const drift: [number, number] = i % 2 ? [spread(0.3), spread(0.3)] : [0, 0]
      const offsets = all.map(() => [drift[0] + spread(0.2), drift[1] + spread(0.2)] as const)
      const clearances = all.map(() => random() * 0.25 - 0.01)
      const full = bestFit(all, offsets, clearances).value
      // Too close to the limit for either method to be asked about.
      if (Math.abs(full - EPSILON) < 1e-7) continue
      expect(fits(all, offsets, clearances)).toBe(full <= EPSILON)
      if (full <= EPSILON) yes++
      else no++
    }
    expect(Math.min(yes, no)).toBeGreaterThan(400)
  })

  it('counts exactly zero clearance as a fit', () => {
    expect(fits([[0, 0], [10, 0]], [[0.1, 0], [-0.1, 0]], [0.1, 0.1])).toBe(true)
    expect(fits([[0, 0], [10, 0]], [[0.1, 0], [-0.1, 0]], [0.1, 0.0999])).toBe(false)
  })
})
