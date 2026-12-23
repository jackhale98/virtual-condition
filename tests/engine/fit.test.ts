import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bestFit } from '../../src/engine/judge/fit'
import { createRandom } from '../../src/engine/judge/random'
import type { Vec2 } from '../../src/engine/model/types'

/** Slow, simple reference: three nested ternary searches. Valid because the objective is convex. */
function bruteForce(points: Vec2[], offsets: Vec2[], clearances: number[]): number {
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
  return minimise((x) => minimise((y) => minimise((t) => objective(x, y, t), 0.02), 0.4), 0.4)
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
