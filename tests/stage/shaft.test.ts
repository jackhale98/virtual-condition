import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createJudge, indicatorMovement, inspect, releaseSteps, type Section, type Vec2 } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { exampleShaft, LOOSE, shaftParts, shaftPlan } from '../../src/stage/shaft-example'
import { makeShaftFilm } from '../../src/stage/shaft-film'
import { extremes, sectionAt, shaftFactor, shaftShape, topOf, turned } from '../../src/stage/shaft-shape'

const load = (path: string) => loadPuzzle(readFileSync(join(import.meta.dirname, `../${path}.yaml`), 'utf8'))
const [wiped, sealed] = [load('../puzzles/p15-wiped-roller/puzzle'), load('fixtures/seal-line')]
const plan = shaftPlan(wiped.problem.reference, 'roller', 'blade')
const small = fc.double({ min: -0.05, max: 0.05, noNaN: true })
const section = fc.record({ size: fc.double({ min: 29.9, max: 30, noNaN: true }), offset: fc.tuple(small, small) })
const axis = (value: number) => ({ value, datums: [{ letter: 'A-B' }] })

describe('a shaft as it is drawn', () => {
  it('puts its middle at 0 and its three parts end to end', () => {
    expect(plan).toEqual({ ends: [-55, -40, 40, 55], journal: 20, reference: 30, touch: 'blade' })
  })

  // This is what keeps the picture honest: the surface leaves the drawn band exactly when it moves too far.
  it('magnifies what the indicator reads by exactly the factor', async () => {
    const shape = shaftShape(plan, 20)
    await fc.assert(fc.property(section, (s: Section) => {
      const [piece] = shape.surface([s, s])
      if (!piece) throw new Error('Expected a surface')
      const [radius, center] = [piece.radius[0], piece.center[0]]
      const off = Math.hypot(...center)
      expect(2 * off).toBeCloseTo(20 * indicatorMovement([s], 'any-one-section'), 9)
      const { high, low } = extremes([s])
      expect(shape.reach(high)).toBeCloseTo(radius + off, 9)
      expect(shape.reach(low)).toBeCloseTo(radius - off, 9)
    }), { numRuns: 100, seed: 15 })
  })

  it('reaches highest and lowest under the blade half a turn apart', () => {
    const center: Vec2 = [2, 0]
    const tops = Array.from({ length: 361 }, (_, i) => topOf({ radius: 14, center: turned(center, (i / 360) * 2 * Math.PI) }))
    expect(tops[0]).toBeCloseTo(16, 9)
    expect(tops[180]).toBeCloseTo(12, 9)
    expect(Math.max(...tops)).toBeCloseTo(16, 9)
    expect(Math.min(...tops)).toBeCloseTo(12, 9)
    expect(turned(center, 0)).toEqual([0, 2])
  })

  it('finds the section in between two others', () => {
    const list: Section[] = [{ size: 30, offset: [0.02, 0] }, { size: 29.9, offset: [-0.02, 0] }]
    expect(sectionAt(list, 0)).toEqual(list[0])
    expect(sectionAt(list, 1)).toEqual(list[1])
    expect(sectionAt(list, 0.5).size).toBeCloseTo(29.95, 12)
    expect(sectionAt(list, 0.5).offset[0]).toBeCloseTo(0, 12)
  })

  it('uses a smaller factor for a surface that moves more', () => {
    expect([0.05, 0.1, 0.25, 0.55, 40].map((m) => shaftFactor(m))).toEqual([100, 50, 20, 10, 1])
  })
})

describe('the example shaft', () => {
  const share = fc.double({ min: 0, max: 1, noNaN: true })
  const frames: [string, Answer][] = [
    ['total', { 'total-runout': axis(0.05) }],
    ['a wide total', { 'total-runout': axis(0.5) }],
    ['circular', { 'circular-runout': axis(0.05) }],
    ['both', { 'circular-runout': axis(0.02), 'total-runout': axis(0.05) }],
  ]
  it.each(frames)('is always one that inspection accepts: %s', async (_name, answer) => {
    const part = answerToPart(wiped, answer)
    await fc.assert(fc.property(fc.double({ min: 29.9, max: 30, noNaN: true }), share, share, (size, off, taper) => {
      const { sections, movement, taper: change } = exampleShaft(part, 'roller', { size, off, taper })
      expect(inspect(part, 'roller', { kind: 'turned', sections })).toBe(true)
      expect(indicatorMovement([sections[0]], 'any-one-section')).toBeCloseTo(movement, 9)
      expect(indicatorMovement(sections, 'whole-surface')).toBeCloseTo(movement + change, 9)
    }), { numRuns: 200, seed: 7 })
  })

  it('reaches every limit when the rules are at their ends', () => {
    const at = (answer: Answer, off: number, taper: number) => exampleShaft(answerToPart(wiped, answer), 'roller', { size: 29.95, off, taper })
    expect(at({ 'total-runout': axis(0.05) }, 1, 1)).toMatchObject({ movement: 0.05, taper: 0 })
    expect(at({ 'total-runout': axis(0.05) }, 0, 1).taper).toBeCloseTo(0.05, 9)
    // Circular runout says nothing about taper, so both can be at their worst together.
    expect(at({ 'circular-runout': axis(0.05) }, 1, 1).taper).toBeCloseTo(0.05, 9)
    expect(at({}, 1, 0).movement).toBe(LOOSE)
  })

  it('knows what the drawing says about the rest of the shaft', () => {
    const { runout, size, lengths } = shaftParts(wiped.problem.reference, 'roller')
    expect([runout, size, lengths.surface.max, lengths.journal.min]).toEqual([0.01, { min: 19.98, max: 20 }, 80.2, 14.9])
  })
})

const film = (puzzle: typeof wiped, answer: Answer) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  if (verdict.worst?.type !== 'max-fim') throw new Error('Expected a worst surface')
  return makeShaftFilm({ steps: releaseSteps(drawing, 'roller', verdict), worst: verdict.worst })
}
const at = (f: ReturnType<typeof film>, label: string) => f.poseAt(f.stops.find((s) => s.label === label)?.at ?? NaN)

describe('the release of a shaft', () => {
  it('ends every step with the shaft in its bearings and whole turns round', () => {
    const f = film(wiped, { 'total-runout': axis(0.05) })
    expect(f.stops.map((s) => s.label)).toEqual(['Seat on A-B', 'Check it', 'Turn it', 'Cut it'])
    for (const stop of f.stops) {
      const { shaft, left } = f.poseAt(stop.at)
      expect([shaft.lift, left]).toEqual([0, 2])
      expect(Math.cos(shaft.turn)).toBeCloseTo(1, 9)
    }
    expect(f.poseAt(0)).toMatchObject({ left: 6, cut: false, band: 0, clash: 0 })
  })

  it('turns red only when the surface moves too far', () => {
    expect(at(film(wiped, { 'circular-runout': axis(0.05) }), 'Turn it').clash).toBe(1)
    expect(at(film(wiped, { 'total-runout': axis(0.051) }), 'Turn it').clash).toBe(1)
    expect(at(film(wiped, { 'total-runout': axis(0.05) }), 'Turn it').clash).toBe(0)
  })

  it('takes the indicator all along for total runout, and lifts it between two rings for circular', () => {
    const lifted = (answer: Answer) => {
      const f = film(wiped, answer)
      const [from, to] = [f.stops[0]?.at ?? 0, f.stops[1]?.at ?? 0]
      return Array.from({ length: 200 }, (_, i) => f.poseAt(from + ((to - from) * i) / 200).probe).filter((p) => p.at > 0.2 && p.at < 0.8).map((p) => p.raised > 0.5)
    }
    expect(lifted({ 'total-runout': axis(0.05) })).not.toContain(true)
    expect(lifted({ 'circular-runout': axis(0.05) })).not.toContain(false)
  })

  it('throws the scrapped shaft in the box', () => {
    const f = film(sealed, { 'total-runout': axis(0.05) })
    const last = f.poseAt(f.duration)
    expect(last).toMatchObject({ crate: { aside: 0 }, base: { aside: 1 }, clash: 0, shaft: { tip: 1 } })
    expect(last.shaft.sections).toHaveLength(5)
  })
})
