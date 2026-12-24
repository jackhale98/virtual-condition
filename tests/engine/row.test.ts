import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { type Axis, checkDrawing, createJudge, enclosing, type Part, type Problem, releaseSteps, requireAgreement, type Reseated, rowClosedForm, searchRow, type Skew, skewShift, type Vec2 } from '../../src/engine'
import { prepareCheck } from '../../src/engine/judge/requirements'
import { frame as example, housing, locatedFrom } from '../../src/engine/rules/examples'

const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)
const ORDERS: Axis[][] = [['z', 'y', 'x'], ['z', 'x', 'y'], ['y', 'z', 'x'], ['y', 'x', 'z'], ['x', 'z', 'y'], ['x', 'y', 'z']]
const point = fc.tuple(mm(-1, 1), mm(-1, 1))

describe('the smallest circle around some points', () => {
  it('is known for a pair, a triangle and a flat triangle', () => {
    expect(enclosing([[0, 0], [2, 0]])).toMatchObject({ center: [1, 0], radius: 1 })
    expect(enclosing([[0, 0], [4, 0], [2, 2 * Math.sqrt(3)]]).radius).toBeCloseTo(4 / Math.sqrt(3), 9)
    expect(enclosing([[0, 0], [4, 0], [2, 0.1]])).toMatchObject({ center: [2, 0], radius: 2 })
    expect(enclosing([[1, 1], [1, 1]]).radius).toBe(0)
  })

  it('holds every point, and no smaller circle does', async () => {
    await fc.assert(fc.property(fc.array(point, { minLength: 1, maxLength: 4 }), (points) => {
      const { center, radius } = enclosing(points)
      const far = (c: Vec2) => Math.max(...points.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))
      expect(far(center)).toBeLessThan(radius + 1e-9)
      for (let i = 0; i < 16; i++) for (const by of [0.3, 0.01]) expect(far([center[0] + by * Math.cos(i), center[1] + by * Math.sin(i)])).toBeGreaterThan(radius - 1e-9)
    }), { numRuns: 300, seed: 31 })
  })
})

type Case = { seat: Reseated; value: number; modifier: 'M' | 'L' | undefined; pin: number }
const rowOf = ({ seat, value, modifier, pin }: Case) => {
  const feature = { kind: 'cylinders' as const, id: 'bore', material: 'internal' as const, centers: [seat.center], size: { min: 12, max: 12.05 }, statedCount: 1, squareTo: 'face' }
  return { bore: { feature, frames: [{ characteristic: 'position' as const, segment: { value, diameter: true, datums: [], ...(modifier && { modifier }) }, fixed: true }] }, seat, pin }
}
const cases = fc.record({
  order: fc.constantFrom(...ORDERS), w: mm(40, 160), h: mm(30, 120), thickness: mm(5, 40), long: mm(0.01, 0.4), end: mm(0.01, 0.4), x: mm(0.1, 1.3), y: mm(0.1, 0.9),
  value: mm(0.01, 0.4), modifier: fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined), pin: mm(11, 12),
}).map(({ order, w, h, thickness, long, end, x, y, ...rest }): Case => ({
  ...rest, seat: { order, center: [x * w, y * h], sides: { long: { length: w, within: long }, end: { length: h, within: end }, thickness } },
}))

describe('one straight pin through three of the same part', () => {
  it('goes through whatever leaves the virtual condition open, when each part is measured the way it seats', () => {
    const seat: Reseated = { order: ['z', 'y', 'x'], center: [70, 35], sides: { long: { length: 100, within: 0.1 }, end: { length: 60, within: 0.1 }, thickness: 20 } }
    expect(rowClosedForm(rowOf({ seat, value: 0.1, modifier: 'M', pin: 11.9 }))).toBeCloseTo(0, 9)
    expect(rowClosedForm(rowOf({ seat, value: 0.1, modifier: undefined, pin: 11.8 }))).toBeCloseTo(0.1, 9)
  })

  it('formula and search agree in every order', async () => {
    await fc.assert(fc.property(cases, (c) => { requireAgreement(rowClosedForm(rowOf(c)), searchRow(rowOf(c)).margin) }), { numRuns: 200, seed: 32 })
  }, 60_000)

  it('no other two parts are worse, wherever their sides are', async () => {
    const skew = fc.tuple(mm(-1, 1), mm(-1, 1), mm(-1, 1)).map(([a, b, c]) => ({ a, b, c }))
    await fc.assert(fc.property(cases, skew, skew, fc.array(fc.nat(359), { minLength: 4, maxLength: 4 }), (c, one, two, ways) => {
      const { sides } = c.seat
      const ends = [one, two].flatMap(({ a, b, c: turn }) => {
        const share = Math.max(1, Math.abs(b) + Math.abs(turn))
        const made: Skew = { long: a * sides.long.within, end: (b / share) * sides.end.within, turn: (turn / share) * sides.end.within }
        return skewShift(c.seat, made)
      })
      // At its smallest size each axis is as far off as its zone lets it be, some way or other.
      const zone = c.modifier === 'L' ? c.value + 0.05 : c.value
      const points = ends.map(([x, y], i): Vec2 => { const w = ((ways[i] ?? 0) * Math.PI) / 180; return [x + (zone / 2) * Math.cos(w), y + (zone / 2) * Math.sin(w)] })
      expect(12 - 2 * enclosing(points).radius - c.pin).toBeGreaterThan(rowClosedForm(rowOf(c)) - 1e-6)
    }), { numRuns: 400, seed: 33 })
  })

  it('a pin that may lean between three parts far apart gains nothing', async () => {
    // Two of them the same and the other between them. The pin only has to be straight, so its place at the middle one is halfway.
    const search = (f: (p: number[]) => number) => {
      let [best, at] = [Infinity, [0, 0, 0, 0]]
      for (let step = 1; step > 1e-5; step /= 1.4) for (let n = 0; n < 60; n++) {
        const next = at.map((v, i) => v + step * Math.sin(n * (i + 1) * 1.7 + i * 2.1 + step * 40))
        const found = f(next)
        if (found < best) [best, at] = [found, next]
      }
      return best
    }
    await fc.assert(fc.property(fc.tuple(point, point), fc.tuple(point, point), (outer, inner) => {
      const free = search(([a = 0, b = 0, c = 0, d = 0]) => Math.max(
        ...outer.flatMap(([x, y]) => [Math.hypot(a - x, b - y), Math.hypot(c - x, d - y)]), ...inner.map(([x, y]) => Math.hypot((a + c) / 2 - x, (b + d) / 2 - y))))
      expect(free).toBeGreaterThan(enclosing([...outer, ...inner]).radius - 1e-9)
    }), { numRuns: 60, seed: 34 })
  })

  it('is quick enough to judge while someone waits', () => {
    const seat: Reseated = { order: ['x', 'y', 'z'], center: [110, 24], sides: { long: { length: 90, within: 0.1 }, end: { length: 44, within: 0.1 }, thickness: 24 } }
    // The quickest of five says how fast the search is. The others also say what else this computer is doing.
    // It takes about 35 ms by itself and 60 ms on a busy computer. A player would notice a quarter of a second.
    const times = Array.from({ length: 5 }, () => { const from = performance.now(); searchRow(rowOf({ seat, value: 0.1, modifier: 'M', pin: 11.9 })); return performance.now() - from })
    expect(Math.min(...times)).toBeLessThan(200)
  })

  it('shows parts that inspection accepts, and says how large a pin they leave room for', () => {
    const seat: Reseated = { order: ['y', 'z', 'x'], center: [110, 24], sides: { long: { length: 90, within: 0.1 }, end: { length: 44, within: 0.1 }, thickness: 24 } }
    const row = rowOf({ seat, value: 0.1, modifier: 'M', pin: 11.9 })
    const { margin, fits, brackets } = searchRow(row)
    expect(fits).toBeCloseTo(11.9 + margin, 9)
    expect(margin).toBeLessThan(-0.05)
    for (const { state, skew, ends } of brackets) {
      for (const end of state.ends) expect(Math.hypot(...end)).toBeLessThanOrEqual((0.1 + state.size - 12) / 2 + 1e-6)
      expect(Math.abs(skew.long)).toBeLessThanOrEqual(0.1 + 1e-6)
      const moved = skewShift(seat, skew)
      ends.forEach((end, k) => { for (const i of [0, 1] as const) expect(end[i]).toBeCloseTo((state.ends[k as 0 | 1][i]) + (moved[k as 0 | 1][i]), 6) })
    }
  })

  it('shows sides that are off even where they change nothing, so that everyone can see that', () => {
    const seat: Reseated = { order: ['z', 'y', 'x'], center: [110, 24], sides: { long: { length: 90, within: 0.1 }, end: { length: 44, within: 0.1 }, thickness: 24 } }
    const { brackets } = searchRow(rowOf({ seat, value: 0.1, modifier: 'M', pin: 11.9 }))
    for (const { skew } of brackets) expect(Math.abs(skew.long)).toBeCloseTo(0.1, 6)
  })
})

describe('a drawing for three parts and one pin', () => {
  const at = (...letters: string[]) => example('position', { value: 0.1, modifier: 'M', datums: letters.map((letter) => ({ letter })) })
  const drawing = (...letters: string[]) => housing([at(...letters)])
  const reference = drawing('A', 'B', 'C')
  const bore = reference.features.find((f) => f.id === 'tested')
  if (bore?.kind !== 'cylinders') throw new Error('No bore')
  const pin = Number((bore.size.min - 0.1).toFixed(3))
  const need = { type: 'lines-up' as const, part: 'housing', feature: 'tested', pin }
  const problem: Problem = {
    parts: [reference], player: { part: 'housing', features: ['tested'] }, requirements: [need], reference, solvedAt: 0.95,
    batch: { tested: { kind: 'cylinders', seed: 1, count: 200, size: bore.size, locationSpread: 0.01, tiltSpread: 0.002 } },
  }
  const judge = createJudge(problem)

  it('works in the order the part seats in, and in no other', () => {
    expect(judge(reference)).toMatchObject({ outcome: 'solved' })
    for (const letters of [['A', 'C', 'B'], ['B', 'A', 'C'], ['B', 'C', 'A'], ['C', 'A', 'B'], ['C', 'B', 'A']]) {
      const verdict = judge(drawing(...letters))
      expect(verdict.outcome).toBe('jams')
      expect(verdict.worst?.type).toBe('lines-up')
    }
  })

  it('takes a face that is left out as coming last', () => {
    const margin = (...letters: string[]) => judge(drawing(...letters)).margin
    expect(margin('B', 'C')).toBeCloseTo(margin('B', 'C', 'A') as number, 9)
    expect(margin('C', 'B')).toBeCloseTo(margin('C', 'B', 'A') as number, 9)
  })

  it('still sends back a frame that leaves the part loose, and one with a letter twice', () => {
    expect(judge(drawing('A', 'B')).rules.map((r) => r.rule)).toEqual(['uncontrolled'])
    expect(judge(drawing('A')).rules.map((r) => r.rule)).toEqual(['uncontrolled'])
    expect(judge(drawing('A', 'B', 'B')).outcome).toBe('sent-back')
  })

  it('opens the other orders for this need only', () => {
    const rules = (part: Part) => checkDrawing(part).map((h) => h.rule)
    expect(rules(housing([locatedFrom('B', 'A', 'C')]))).toEqual(['judged-yet'])
    const other = createJudge({ ...problem, requirements: [{ type: 'max-offset', part: 'housing', feature: 'tested', limit: 0.2 }] })
    expect(other(drawing('B', 'A', 'C')).rules.map((r) => r.rule)).toEqual(['judged-yet'])
  })

  it('is acted out as inspection sees it first, and then where the parts are used', () => {
    const wrong = drawing('B', 'A', 'C')
    const steps = releaseSteps(wrong, 'tested', judge(wrong))
    expect(steps.map((s) => (s.kind === 'seat' ? `${s.datum}${s.left}` : s.kind))).toEqual(['B3', 'A1', 'C0', 'mount', 'line-up', 'line-section'])
  })

  it('judges a part with a second frame on its hole by nothing it cannot work out', () => {
    const check = () => prepareCheck(need, new Map([['housing', housing([at('A', 'B', 'C'), example('perpendicularity', { value: 0.02 })])]]))
    expect(check).toThrow()
  })
})
