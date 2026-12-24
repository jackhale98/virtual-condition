import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createJudge, createTrial, type FeatureState, findLoose, shows } from '../../src/engine'
import { pressureRail } from '../../src/parts/rails'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const wall = loadPuzzle(readFileSync(join(import.meta.dirname, '../fixtures/thin-wall.yaml'), 'utf8'))
const position = (value: number, modifier?: 'M' | 'L') => answerToPart(wall, { position: { value, datums: [{ letter: 'A' }], ...(modifier && { modifier }) } } satisfies Answer)
const trial = createTrial(wall.problem)
/** A bore that starts on the axis and is off at its far end. */
const drifted = (size: number, off: number): FeatureState => ({ kind: 'cylinders', cylinders: [{ size, ends: [[0, 0], [off, 0]] }] })

describe('one made part on one drawing', () => {
  it('says whether inspection passes it, and whether it does its job', () => {
    // At 14.2 the wall is (22 − 14.2) / 2 = 3.9, less whatever the bore is off. It needs 3.6.
    expect(trial(position(0.6, 'M'), drifted(14.2, 0.38))).toEqual({ passes: true, works: false })
    expect(trial(position(0.6), drifted(14, 0.35))).toEqual({ passes: false, works: true })
    expect(trial(position(0.6, 'L'), drifted(14, 0.35))).toEqual({ passes: true, works: true })
    expect(trial(position(0.6, 'L'), drifted(14.2, 0.35))).toEqual({ passes: false, works: false })
  })

  it('goes by the size limits on the drawing too', () => {
    expect(trial(position(0.6), drifted(13.9, 0))).toEqual({ passes: false, works: true })
  })

  it('proves what is wrong with a drawing only when it really shows it', () => {
    expect(shows({ passes: true, works: false }, 'unsafe')).toBe(true)
    expect(shows({ passes: false, works: true }, 'wasteful')).toBe(true)
    for (const fault of ['unsafe', 'wasteful'] as const) for (const same of [true, false]) expect(shows({ passes: same, works: same }, fault)).toBe(false)
    expect(shows({ passes: true, works: false }, 'wasteful')).toBe(false)
    expect(shows({ passes: false, works: true }, 'unsafe')).toBe(false)
  })

  it('never proves that a drawing is unsafe where the judge says all of its parts work, or the other way round', async () => {
    const judge = createJudge(wall.problem)
    const drawings = [position(0.4, 'M'), position(0.6), position(0.6, 'L'), position(0.6, 'M'), position(0.7)].map((drawing) => ({ drawing, verdict: judge(drawing) }))
    for (const { drawing, verdict } of drawings) {
      // What the judge gives as its reasons is proof of the same.
      if (verdict.outcome === 'jams' && verdict.worst?.type === 'min-wall') expect(shows(trial(drawing, { kind: 'cylinders', cylinders: [verdict.worst.state] }), 'unsafe')).toBe(true)
      if (verdict.rejected) expect(shows(trial(drawing, verdict.rejected), 'wasteful')).toBe(true)
    }
    expect(drawings.map((d) => d.verdict.outcome)).toEqual(['wasteful', 'wasteful', 'solved', 'jams', 'jams'])
    const share = fc.double({ min: 0, max: 1, noNaN: true })
    await fc.assert(fc.property(share, share, (size, off) => {
      for (const { drawing, verdict } of drawings) if (verdict.outcome !== 'jams') expect(shows(trial(drawing, drifted(14 + 0.2 * size, 0.6 * off)), 'unsafe')).toBe(false)
    }), { numRuns: 300, seed: 12 })
  })
})

describe('a rail', () => {
  const rail = (drawn: Partial<Parameters<typeof pressureRail>[0]> = {}) => pressureRail({
    id: 'rail', outside: { min: 27.9, max: 28.1 }, length: { min: 179.5, max: 180.5 }, bore: { min: 10, max: 10.3 }, profile: 1,
    feet: { at: [46, 134], long: 22, wide: 46, down: 20, thick: 8, hole: 9 }, outlets: { at: [24, 68, 112, 156], size: 14, up: 24, hole: 3 }, controls: [], ...drawn,
  })
  const held = { id: 'position-bore', characteristic: 'position' as const, target: { feature: 'bore', attach: 'size' as const }, segments: [{ value: 0.5, diameter: true, datums: [{ letter: 'A' }] }], composite: false }

  it('leaves nothing loose but its bore, and nothing at all once that has a frame', () => {
    expect(findLoose(rail()).map((l) => l.feature)).toEqual(['bore'])
    expect(findLoose(rail({ controls: [held] }))).toEqual([])
  })

  it('has its feet and outlets loose if nothing stops it turning about its axis', () => {
    const part = rail({ controls: [held] })
    const bare = { ...part, datumFeatures: part.datumFeatures.filter((d) => d.letter !== 'C'), seating: ['A', 'B'] }
    expect(findLoose(bare).map((l) => l.feature)).toEqual(['feet', 'outlets'])
    const alone = { ...bare, features: bare.features.filter((f) => f.id !== 'feet'), controls: bare.controls.filter((c) => c.target.feature !== 'feet') }
    expect(findLoose(alone).map((l) => l.feature)).toEqual(['outlets'])
  })

  it('cannot be drawn with a foot past its end, or an outlet that misses the bore', () => {
    expect(() => rail({ feet: { at: [5, 134], long: 22, wide: 46, down: 20, thick: 8, hole: 9 } })).toThrow(/foot/)
    expect(() => rail({ outlets: { at: [24, 178], size: 14, up: 24, hole: 3 } })).toThrow(/outlet/)
    expect(() => rail({ feet: { at: [46, 134], long: 22, wide: 46, down: 12, thick: 8, hole: 9 } })).toThrow(/feet/)
    expect(() => rail({ bore: { min: 10, max: 28 } })).toThrow(/wall/)
  })
})
