import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { actFor } from '../../src/app/acts'
import { aimPlan } from '../../src/app/acts/aim'
import { aimDirector } from '../../src/app/acts/aim-bench'
import { isHeld, missBy, readAimLive } from '../../src/app/acts/aim-live'
import type { AimScene } from '../../src/app/acts/types'
import { builtShapeFor, usualBuilt } from '../../src/app/acts/built-live'
import { entries } from '../../src/app/puzzles'
import { createJudge, inspect, type Part, requireFeature } from '../../src/engine'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { beamPath } from '../../src/stage/aim-film'

const [puzzle] = entries.map((e) => e.puzzle).filter((p) => p.problem.requirements.some((r) => r.type === 'aims-at'))
if (!puzzle) throw new Error('No beam')
const { problem: { player: { features: [feature] } } } = puzzle
const plan = aimPlan(puzzle)
const act = actFor(puzzle)
const at = (value: number, letters = 'ABC') => ({ value, datums: [...letters].map((letter) => ({ letter })) })
const answers: [string, Answer][] = [
  ['what the colleague drew', { position: at(0.5) }], ['a second frame', { position: at(0.5), perpendicularity: at(0.05, 'A') }],
  ['a second frame at MMC', { position: at(0.5), perpendicularity: { ...at(0.05, 'A'), modifier: 'M' } }], ['one tight frame', { position: at(0.05) }],
]
const judge = createJudge(puzzle.problem)
const share = fc.double({ min: 0, max: 1, noNaN: true })
const live = (part: Part, made: object, view: 'machine' | 'lean' = 'machine', phase = 0) =>
  readAimLive(part, feature, { ...usualBuilt(part, feature, plan), ...made }, view, plan, builtShapeFor(part, feature, plan), phase)

describe.each(answers)('the live beam: %s', (_name, answer) => {
  const part = answerToPart(puzzle, answer)
  const pattern = requireFeature(part, feature, 'cylinders')

  it('only ever comes out of a bore that inspection accepts, and never lands further off than the judge says', async () => {
    const worst = plan.limit - (judge(part).margin ?? NaN)
    await fc.assert(fc.property(share, share, share, fc.double({ min: 0, max: 6.28, noNaN: true }), (size, reach, lean, phase) => {
      for (const view of ['machine', 'lean'] as const) {
        const { state, miss } = live(part, { size: pattern.size.min + size * (pattern.size.max - pattern.size.min), reach, lean }, view, phase)
        expect(inspect(part, feature, { kind: 'cylinders', cylinders: [state] })).toBe(true)
        expect(missBy(miss)).toBeLessThan(worst + 1e-6)
      }
    }), { numRuns: 80, seed: 5 })
  })

  it('lands exactly as far off as the judge says with every rule at its end', () => {
    const { miss } = live(part, { size: pattern.size.max, reach: 1, lean: 1 })
    expect(missBy(miss)).toBeCloseTo(plan.limit - (judge(part).margin ?? NaN), 6)
    // To the right as the machine is seen, where the sills are.
    expect(miss[0]).toBeLessThan(0)
    expect(miss[1]).toBeCloseTo(0, 6)
  })
})

describe('a beam that nothing holds', () => {
  it('says so in words before it says where it lands', () => {
    const part = answerToPart(puzzle, { perpendicularity: at(0.05, 'A') })
    expect(isHeld(part, feature)).toBe(false)
    expect(act.desk(part, 'machine', {}, false).notes.map((n) => n.head).join()).not.toMatch(/off its mark/)
    expect(act.desk(answerToPart(puzzle, puzzle.reference), 'machine', {}, false).notes[0]?.head).toBe('Lands 20 off its mark')
  })
})

describe('where the beam is drawn', () => {
  const { beam } = plan.machine
  const straight = () => [0, 0] as const

  it('ends on the mark, or at the first wall that it meets', () => {
    expect(beamPath(plan.machine, straight, [10, 0])).toMatchObject({ arrives: true, upper: [[0, 0, beam.broken[1]], [10, 0, beam.mark]] })
    const { arrives, upper: [, end] } = beamPath(plan.machine, straight, [400, 0])
    expect(arrives).toBe(false)
    expect(end[0]).toBeCloseTo(beam.inside.u[1], 9)
    expect(end[2]).toBeLessThan(beam.mark)
  })
})

describe('the film of a beam', () => {
  const filmOf = (answer: Answer) => {
    const part = answerToPart(puzzle, answer)
    const film = act.film(part, judge(part))
    if (!film) throw new Error('No film')
    return film
  }
  const kinds = (answer: Answer) => filmOf(answer).stops.map((s) => s.step.kind)

  it('has the beam on before the elevator goes up, and cuts it open after that', () => {
    expect(kinds({ position: at(0.5) }).slice(-4)).toEqual(['mount', 'aim', 'work', 'aim-section'])
    expect(kinds({ position: at(0.05) }).at(-1)).toBe('scrap')
  })

  it('looks at the mark once the beam is on, and says how far off it is', () => {
    const film = filmOf({ position: at(0.5), perpendicularity: at(0.1, 'A') })
    const work = film.stops.find((s) => s.step.kind === 'work')?.at ?? 0
    const scene = film.sceneAt(work, false, false) as AimScene
    const glass = aimDirector.moment(scene, 0).lens(0)
    expect(glass).toMatchObject({ kind: 'mark', bad: true, caption: 'the beam lands 39.75 off' })
  })
})
