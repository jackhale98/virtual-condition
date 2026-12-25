import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fimClosedForm, indicatorMovement, inspectEdge, inspectTurned, profileZone, searchFim, searchStep, stepClosedForm } from '../../src/engine'
import type { FimLimit, Section, StepLimit, TurnedFrame, TurnedSurface } from '../../src/engine'
import { createRandom } from '../../src/engine/judge/random'

const mm = (min: number, max: number) => fc.integer({ min: min * 1000, max: max * 1000 }).map((v) => v / 1000)
const profile = fc.tuple(mm(0.01, 0.8), fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined }))
  .map(([value, share]) => ({ value, ...(share !== undefined && { unequal: Math.round(value * share * 1000) / 1000 }) }))

describe('profile zone', () => {
  it('splits the stated width equally unless told otherwise', () => {
    expect(profileZone({ value: 0.4 })).toEqual({ outside: 0.2, inside: 0.2 })
  })
  it('reads the number after U as the part outside the true profile', () => {
    expect(profileZone({ value: 0.4, unequal: 0 })).toEqual({ outside: 0, inside: 0.4 })
    expect(profileZone({ value: 0.4, unequal: 0.4 })).toEqual({ outside: 0.4, inside: 0 })
    expect(profileZone({ value: 0.4, unequal: 0.1 }).inside).toBeCloseTo(0.3, 12)
  })
  it('accepts an edge up to each side of the zone and no further', () => {
    const frame = { value: 0.4, unequal: 0.1 }
    expect(inspectEdge(frame, [0.1, 0, -0.3])).toBe(true)
    expect(inspectEdge(frame, [0.101, 0, 0])).toBe(false)
    expect(inspectEdge(frame, [0, -0.301, 0])).toBe(false)
  })
})

describe('step between two edges', () => {
  const limits: fc.Arbitrary<StepLimit> = fc.record({ proud: mm(0, 0.8), recessed: mm(0, 0.8) })

  // The search is only allowed to ask inspection yes or no. It never sees the zone.
  it('search through inspection agrees with the closed form', async () => {
    await fc.assert(fc.property(profile, profile, limits, (part, against, limit) => {
      const found = searchStep(part, against, limit)
      expect(Math.abs(found.margin - stepClosedForm(part, against, limit))).toBeLessThan(1e-5)
      expect(inspectEdge(part, found.part)).toBe(true)
      expect(inspectEdge(against, found.against)).toBe(true)
    }), { numRuns: 300, seed: 31 })
  })
})

const surface = (min: number, max: number): TurnedSurface => ({
  kind: 'turned', id: 'roller', size: { min, max }, length: { min: 79.8, max: 80.2 },
})
const runout = fc.record({ kind: fc.constantFrom('circular' as const, 'total' as const), value: mm(0.005, 0.3) })
/** Cylindricity never comes alone, since it ties nothing to the axis. */
const form = fc.record({ kind: fc.constant('cylindricity' as const), value: mm(0.005, 0.3) })

describe('runout', () => {
  const roller = surface(29.9, 30)
  const section = (size: number, x: number): Section => ({ size, offset: [x, 0] })

  it('circular runout ignores taper and total runout does not', () => {
    const tapered = [section(29.9, 0), section(30, 0)]
    expect(inspectTurned(roller, [{ kind: 'circular', value: 0.01 }], tapered)).toBe(true)
    expect(inspectTurned(roller, [{ kind: 'total', value: 0.05 }], tapered)).toBe(true)
    expect(inspectTurned(roller, [{ kind: 'total', value: 0.049 }], tapered)).toBe(false)
  })
  it('an axis offset moves the indicator by twice the offset', () => {
    const offset = [section(30, 0.02), section(30, 0.02)]
    expect(inspectTurned(roller, [{ kind: 'circular', value: 0.04 }], offset)).toBe(true)
    expect(inspectTurned(roller, [{ kind: 'circular', value: 0.039 }], offset)).toBe(false)
  })
  it('rejects sizes outside the limits', () => {
    expect(inspectTurned(roller, [{ kind: 'total', value: 1 }], [section(30.001, 0)])).toBe(false)
  })

  it('cylindricity looks at the surface by itself, wherever its axis is', () => {
    const frames = [{ kind: 'cylindricity', value: 0.02 }] as const
    // Off its axis by a lot, and even at an angle to it, but the same all the way along.
    expect(inspectTurned(roller, frames, [section(30, 0.4), section(30, -0.3)])).toBe(true)
    // The value is a width on radius, so the size may change by twice as much from one end to the other.
    expect(inspectTurned(roller, frames, [section(29.96, 0), section(30, 0)])).toBe(true)
    expect(inspectTurned(roller, frames, [section(29.959, 0), section(30, 0)])).toBe(false)
  })
  it('with circular runout and cylindricity, the whole surface can move by both together', () => {
    const [ring, form] = [{ kind: 'circular', value: 0.03 }, { kind: 'cylindricity', value: 0.02 }] as const
    const need = { over: 'whole-surface', limit: 0.05 } as const
    expect(fimClosedForm(roller, [ring, form], need)).toBeCloseTo(0, 9)
    expect(searchFim(roller, [ring, form], need).margin).toBeCloseTo(0, 5)
    // The size limits already keep the taper within 0.05 on radius, so a wider value adds nothing.
    expect(fimClosedForm(roller, [ring, { ...form, value: 0.2 }], need)).toBeCloseTo(-0.03, 9)
    // One ring by itself is none of its business.
    expect(fimClosedForm(roller, [ring, form], { ...need, over: 'any-one-section' })).toBeCloseTo(0.02, 9)
  })
  it('without anything that ties the surface to the axis, there is no most that it can move', () => {
    const [form, need] = [[{ kind: 'cylindricity', value: 0.01 }], { over: 'whole-surface', limit: 5 }] as const
    expect(fimClosedForm(roller, form, need)).toBe(-Infinity)
    expect(() => searchFim(roller, form, need)).toThrow(/ties/)
  })
  it('a bent surface can move no further than a straight one with the same frames', async () => {
    // The game only makes surfaces with a straight axis. This looks at bent ones, with a cylindricity check of its own.
    const own = (sections: readonly Section[]) => {
      const width = ([a, b, c, d]: readonly number[]) => {
        const at = sections.map(({ size, offset: [x, y] }, i) => { const t = i / (sections.length - 1); return { r: size / 2, off: Math.hypot(x - ((a as number) + (c as number) * t), y - ((b as number) + (d as number) * t)) } })
        return Math.max(...at.map(({ r, off }) => r + off)) - Math.min(...at.map(({ r, off }) => r - off))
      }
      let [best, least] = [[0, 0, 0, 0], width([0, 0, 0, 0])]
      const next = createRandom(7)
      for (let step = 0.05; step > 1e-5; step *= 0.97) for (let i = 0; i < 4; i++) { const tried = best.map((v) => v + (next() - 0.5) * step); const w = width(tried); if (w < least) [best, least] = [tried, w] }
      return least
    }
    const bent = fc.array(fc.record({ size: mm(29.9, 30), offset: fc.tuple(mm(-0.02, 0.02), mm(-0.02, 0.02)) }), { minLength: 3, maxLength: 5 })
    await fc.assert(fc.property(bent, (sections) => {
      // Whatever its two values are, they are met. What the whole surface moves is then no more than the sum.
      const [ring, form] = [indicatorMovement(sections, 'any-one-section'), own(sections)]
      expect(indicatorMovement(sections, 'whole-surface')).toBeLessThanOrEqual(ring + form + 1e-9)
    }), { numRuns: 100, seed: 8 })
  })

  it('search through inspection agrees with the closed form', async () => {
    const limits: fc.Arbitrary<FimLimit> = fc.record({ over: fc.constantFrom('whole-surface' as const, 'any-one-section' as const), limit: mm(0.01, 0.3) })
    await fc.assert(fc.property(fc.array(runout, { minLength: 1, maxLength: 2 }), fc.array(form, { maxLength: 1 }), mm(0.01, 0.3), limits, (runouts, forms, range, limit) => {
      const frames: TurnedFrame[] = [...forms, ...runouts]
      const feature = surface(30 - range, 30)
      const found = searchFim(feature, frames, limit)
      expect(Math.abs(found.margin - fimClosedForm(feature, frames, limit))).toBeLessThan(1e-5)
      expect(inspectTurned(feature, frames, found.sections)).toBe(true)
    }), { numRuns: 300, seed: 32 })
  })
})
