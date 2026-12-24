import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, createJudge, edgeHold, type EdgeState, inspectEdge, largestInside, openBy, type Problem, releaseSteps, requireAgreement, roomFor, searchShells, seatingSteps, type Shells, shellsClosedForm } from '../../src/engine'
import { frame, moldedHalf } from '../../src/engine/rules/examples'

const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)
/** A motor of 35.95 to 36, in two halves with a groove of radius 18.05, that may have 0.45 of room. */
const around = (value: number, unequal?: number, more: Partial<Shells> = {}): Shells => ({ radius: 18.05, stations: 9, frame: { value, ...(unequal !== undefined && { unequal }) }, holds: { min: 35.95, max: 36 }, play: 0.45, ...more })
const all = (offset: number, stations = 9): EdgeState => Array.from({ length: stations }, () => offset)

describe('something round between two halves', () => {
  it('has as much room as the points around it leave', () => {
    expect(largestInside([[2, 0], [0, 2], [-2, 0], [0, -2]])).toBeCloseTo(4, 9)
    // One point pushed in lets it move away from there, so it loses less than twice as much.
    expect(largestInside([[1.8, 0], [0, 2], [-2, 0], [0, -2]])).toBeGreaterThan(3.6)
    expect(roomFor(18, [all(0), all(0)])).toBeCloseTo(36, 9)
    expect(roomFor(18.05, [all(0.05), all(0.05)])).toBeCloseTo(36, 9)
  })

  it('keeps the halves far apart when it is only a little too large', () => {
    // It rests on the rims of both grooves, so the gap goes with the root of what is missing.
    expect(openBy(18.05, [all(0.1), all(0.1)], 36)).toBeCloseTo(2 * Math.sqrt(18 ** 2 - 17.95 ** 2), 6)
    expect(openBy(18.05, [all(0.05), all(0.05)], 36)).toBeCloseTo(0, 3)
    expect(openBy(18.05, [all(-0.1), all(-0.1)], 36)).toBe(0)
  })

  it('is short of room at one end of its size, and has too much at the other', () => {
    expect(shellsClosedForm(around(0.1))).toBeCloseTo(0, 9)
    expect(shellsClosedForm(around(0.2))).toBeCloseTo(-0.1, 9)
    expect(shellsClosedForm(around(0.2, 0.05))).toBeCloseTo(0, 9)
    // The wrong way round, it is the halves that don't shut.
    expect(shellsClosedForm(around(0.2, 0.15))).toBeCloseTo(-0.2, 9)
    expect(shellsClosedForm(around(0.3, 0.05))).toBeCloseTo(-0.2, 9)
    expect(searchShells(around(0.2)).why).toBe('tight')
    expect(searchShells(around(0.3, 0.05)).why).toBe('loose')
  })

  it('formula and search agree', async () => {
    const cases = fc.record({ value: mm(0.005, 0.8), share: fc.double({ min: 0, max: 1, noNaN: true }), radius: mm(4, 40), size: mm(-0.3, 0.3), wide: mm(0, 0.2), play: mm(0.05, 0.9), stations: fc.constantFrom(3, 5, 9) })
    await fc.assert(fc.property(cases, ({ value, share, radius, size, wide, play, stations }) => {
      const shells = around(value, value * share, { radius, stations, play, holds: { min: 2 * radius + size - wide, max: 2 * radius + size } })
      requireAgreement(shellsClosedForm(shells), searchShells(shells).margin)
    }), { numRuns: 300, seed: 71 })
  }, 60_000)

  it('no legal pair is worse, whatever its shape', async () => {
    const offsets = fc.array(mm(-0.4, 0.4), { minLength: 5, maxLength: 5 })
    let legal = 0
    await fc.assert(fc.property(fc.constantFrom(0.1, 0.2, 0.4), fc.double({ min: 0, max: 1, noNaN: true }), offsets, offsets, (value, share, a, b) => {
      const shells = around(value, value * share, { stations: 5 })
      const [low, high] = [-value * (1 - share), value * share]
      const inZone = (list: number[]) => list.map((d) => low + ((d + 0.4) / 0.8) * (high - low))
      const halves = [inZone(a), inZone(b)] as const
      if (!halves.every((h) => inspectEdge(shells.frame, h))) return
      legal++
      const least = shellsClosedForm(shells)
      expect(roomFor(shells.radius, halves) - 36).toBeGreaterThan(least - 1e-6)
      halves[0].forEach((d, i) => { expect(0.45 - (2 * shells.radius - d - (halves[1].at(-1 - i) ?? NaN) - 35.95)).toBeGreaterThan(least - 1e-6) })
    }), { numRuns: 400, seed: 72 })
    expect(legal).toBeGreaterThan(300)
  })
})

describe('a half that is held by its face and two holes', () => {
  const profile = (letters: string, more = {}) => frame('profile-of-a-surface', { value: 0.1, datums: [...letters].map((letter) => ({ letter })), ...more })

  it('is located by the first hole, and kept from turning by the second', () => {
    expect(seatingSteps(moldedHalf([profile('ABC')])).map((s) => s.left)).toEqual([3, 1, 0])
    expect(checkDrawing(moldedHalf([profile('ABC')]))).toEqual([])
  })

  it('is loose without any one of them, and without a frame', () => {
    for (const letters of ['', 'A', 'AB', 'BC']) expect(checkDrawing(moldedHalf([profile(letters)])).map((h) => h.rule), letters).toContain('uncontrolled')
    expect(checkDrawing(moldedHalf([])).map((h) => h.rule)).toContain('uncontrolled')
    expect(edgeHold(moldedHalf([profile('AB')]), 'tested').free).toEqual(['w'])
    expect(edgeHold(moldedHalf([profile('A')]), 'tested').free).toEqual(['y', 'w'])
  })

  const need = { type: 'closes-on' as const, part: 'molded half', feature: 'tested', size: { min: 35.95, max: 36 }, play: 0.45 }
  const problem: Problem = {
    parts: [moldedHalf([profile('ABC', { value: 0.2, unequal: 0.05 })])], player: { part: 'molded half', features: ['tested'] }, requirements: [need],
    batch: { tested: { kind: 'edge', seed: 3, count: 400, offsetMean: -0.05, offsetSpread: 0.05, waviness: 0.01 } },
    reference: moldedHalf([profile('ABC', { value: 0.2, unequal: 0.05 })]), solvedAt: 0.95,
  }
  const judge = createJudge(problem)

  it('is judged as a pair', () => {
    expect(judge(problem.reference)).toMatchObject({ outcome: 'solved', worst: { type: 'closes-on' } })
    expect(judge(problem.reference).margin).toBeCloseTo(0, 9)
    // The colleague's drawing works, and scraps every half that is only a little too deep.
    expect(judge(moldedHalf([profile('ABC')]))).toMatchObject({ outcome: 'wasteful' })
    expect(judge(moldedHalf([profile('ABC', { value: 0.2 })]))).toMatchObject({ outcome: 'jams', worst: { why: 'tight' } })
  })

  it('plays the pair closing, and says how far apart it stays', () => {
    const drawing = moldedHalf([profile('ABC', { value: 0.2 })])
    const steps = releaseSteps(drawing, 'tested', judge(drawing))
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'seat', 'seat', 'mount', 'shut', 'shut-section'])
    const shut = steps.flatMap((s) => (s.kind === 'shut' ? [s] : []))[0]
    expect(shut).toMatchObject({ why: 'tight', size: 36, limit: 0.45 })
    expect(shut?.open).toBeCloseTo(2.681, 2)
    expect(shut?.room).toBeCloseTo(35.9, 5)
  })
})
