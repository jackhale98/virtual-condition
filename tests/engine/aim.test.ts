import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { type Aimed, aimClosedForm, checkDrawing, createJudge, missOf, type MaterialModifier, type Problem, releaseSteps, requireAgreement, searchAim, type Segment } from '../../src/engine'
import { conforms } from '../../src/engine/judge/conform'
import { frame, housing, locatedFrom } from '../../src/engine/rules/examples'

const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)
type Zone = { value: number; modifier: MaterialModifier | undefined }
type Case = { place: Zone; square: Zone | undefined; depth: { min: number; max: number }; distance: number }

const segment = ({ value, modifier }: Zone): Segment => ({ value, diameter: true, datums: [], ...(modifier && { modifier }) })
const aimed = ({ place, square, depth, distance }: Case): Aimed => ({
  feature: { kind: 'cylinders', id: 'bore', material: 'internal', centers: [[40, 30]], size: { min: 30, max: 30.1 }, statedCount: 1, squareTo: 'face' },
  frames: [{ characteristic: 'position', segment: segment(place), fixed: true }, ...(square ? [{ characteristic: 'perpendicularity' as const, segment: segment(square) }] : [])],
  depth, distance,
})
const plain = (value: number, modifier?: MaterialModifier): Zone => ({ value, modifier })
const laser = (place: Zone, square?: Zone) => aimed({ place, square, depth: { min: 50, max: 50.2 }, distance: 19_800 })

const zone = fc.record({ value: mm(0.005, 0.8), modifier: fc.constantFrom<(MaterialModifier | undefined)[]>('M', 'L', undefined) })
const cases = fc.record({ place: zone, square: fc.option(zone, { nil: undefined }), depth: mm(10, 80).map((min) => ({ min, max: min + 0.4 })), distance: mm(100, 20_000) })

describe('a beam along the axis of a bore', () => {
  it('lands where the axis points, from wherever it starts', () => {
    expect(missOf({ size: 30, ends: [[0.2, 0], [0.2, 0]] }, 50, 20_000)).toEqual([0.2, 0])
    expect(missOf({ size: 30, ends: [[0.05, 0], [0, 0]] }, 50, 20_000)[0]).toBeCloseTo(20, 9)
    expect(missOf({ size: 30, ends: [[0, 0.01], [0, -0.01]] }, 50, 20_000)[1]).toBeCloseTo(7.99, 9)
  })

  it('misses by far more than its zone is wide, unless a second frame holds it upright', () => {
    expect(aimClosedForm(laser(plain(0.5)), 20)).toBeCloseTo(20 - 0.25 - 0.5 * 395, 9)
    expect(aimClosedForm(laser(plain(0.5), plain(0.05)), 20)).toBeCloseTo(0, 9)
    // Where it starts hardly matters, so a tight position by itself gains next to nothing on the pair.
    expect(aimClosedForm(laser(plain(0.05)), 20)).toBeCloseTo(0.225, 9)
  })

  it('gets worse with every bonus, because a larger bore lets the axis lean further', () => {
    expect(aimClosedForm(laser(plain(0.5), plain(0.05, 'M')), 20)).toBeCloseTo(-0.1 * 395, 9)
    expect(aimClosedForm(laser(plain(0.5, 'M'), plain(0.05)), 20)).toBeCloseTo(-0.05, 9)
  })

  it('formula and search agree, also where one bonus grows as the other shrinks', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const bore = aimed(c)
      requireAgreement(aimClosedForm(bore, 20), searchAim(bore, 20).margin)
    }), { numRuns: 400, seed: 51 })
    const crossing = aimed({ place: plain(0.02, 'M'), square: plain(0.03, 'L'), depth: { min: 50, max: 50 }, distance: 20_000 })
    requireAgreement(aimClosedForm(crossing, 20), searchAim(crossing, 20).margin)
  }, 60_000)

  it('no legal bore is worse, however its axis lies', async () => {
    const end = fc.tuple(mm(-0.8, 0.8), mm(-0.8, 0.8))
    let legal = 0
    await fc.assert(fc.property(cases, end, end, mm(30, 30.1), fc.constantFrom(1, 0.1), (c, top, bottom, size, by) => {
      const bore = aimed(c)
      const state = { size, ends: [[top[0] * by, top[1] * by], [bottom[0] * by, bottom[1] * by]] as const }
      if (!conforms(bore.feature, bore.frames, [state])) return
      legal++
      expect(20 - Math.hypot(...missOf(state, c.depth.min, c.distance))).toBeGreaterThan(aimClosedForm(bore, 20) - 1e-4)
    }), { numRuns: 3000, seed: 52 })
    expect(legal).toBeGreaterThan(200)
  }, 60_000)

  it('shows a bore that inspection accepts, with what the start and the lean each add', () => {
    const bore = laser(plain(0.5), plain(0.05))
    const { state, depth, miss, start, margin } = searchAim(bore, 20)
    expect(conforms(bore.feature, bore.frames, [state])).toBe(true)
    expect(depth).toBe(50)
    expect(start).toBeCloseTo(0.25, 6)
    expect(miss).toBeCloseTo(20, 5)
    expect(margin).toBeCloseTo(20 - miss, 9)
    expect(Math.hypot(...missOf(state, depth, 19_800))).toBeCloseTo(miss, 9)
  })
})

describe('the puzzle around it', () => {
  const need = { type: 'aims-at' as const, part: 'housing', feature: 'tested', distance: 8000, limit: 20 }
  const problem = (reference = housing([locatedFrom('A', 'B', 'C'), square(0.05)])): Problem => ({
    parts: [reference], player: { part: 'housing', features: ['tested'] }, reference, requirements: [need], solvedAt: 0.95,
    batch: { tested: { kind: 'cylinders', seed: 5, count: 400, size: { min: 22, max: 22.02 }, locationSpread: 0.01, tiltSpread: 0.004 } },
  })
  const square = (value: number, modifier?: MaterialModifier) => frame('perpendicularity', { value, ...(modifier && { modifier }) })

  it('is judged with both frames, and still needs one that holds the bore in place', () => {
    const judge = createJudge(problem())
    const verdict = judge(housing([locatedFrom('A', 'B', 'C'), square(0.05)]))
    expect(verdict.worst?.type).toBe('aims-at')
    expect(judge(housing([locatedFrom('A', 'B', 'C')])).margin).toBeLessThan(verdict.margin ?? 0)
    expect(checkDrawing(housing([square(0.05)])).map((h) => h.rule)).toContain('uncontrolled')
  })

  it('is acted out as inspection sees it, then in place, then with the beam on', () => {
    const drawing = housing([locatedFrom('A', 'B', 'C'), square(0.05)])
    const steps = releaseSteps(drawing, 'tested', createJudge(problem())(drawing))
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'seat', 'seat', 'mount', 'aim', 'aim-section'])
  })
})
