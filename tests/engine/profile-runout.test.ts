import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fimClosedForm, inspectEdge, inspectTurned, profileZone, searchFim, searchStep, stepClosedForm } from '../../src/engine'
import type { FimLimit, RunoutFrame, Section, StepLimit, TurnedSurface } from '../../src/engine'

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

  it('search through inspection agrees with the closed form', async () => {
    const limits: fc.Arbitrary<FimLimit> = fc.record({ over: fc.constantFrom('whole-surface' as const, 'any-one-section' as const), limit: mm(0.01, 0.3) })
    await fc.assert(fc.property(fc.array(runout, { minLength: 1, maxLength: 2 }), mm(0.01, 0.3), limits, (frames: RunoutFrame[], range, limit) => {
      const feature = surface(30 - range, 30)
      const found = searchFim(feature, frames, limit)
      expect(Math.abs(found.margin - fimClosedForm(feature, frames, limit))).toBeLessThan(1e-5)
      expect(inspectTurned(feature, frames, found.sections)).toBe(true)
    }), { numRuns: 300, seed: 32 })
  })
})
