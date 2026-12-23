import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJudge, inspect, releaseSteps, seatingSteps, sectionLine } from '../../src/engine'
import { curvedPlate, frame, located, plate, shaft } from '../../src/engine/rules/examples'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

describe('seating', () => {
  it.each([
    ['three square faces', curvedPlate([frame('profile-of-a-surface')]), [['A', 3], ['B', 1], ['C', 0]]],
    ['a face, then a hole pattern', plate([located]), [['A', 3], ['B', 0]]],
    // A shaft in two bearings can still turn and slide along its axis.
    ['a shaft in two bearings', shaft([frame('total-runout')]), [['A-B', 2]]],
  ] as const)('counts the movements left: %s', (_name, part, expected) => {
    expect(seatingSteps(part).map((s) => [s.datum, s.left])).toEqual(expected)
  })

  it('reports each movement once, in the step that stops it', () => {
    const steps = seatingSteps(curvedPlate([frame('profile-of-a-surface')]))
    expect(steps.map((s) => s.stops.join(''))).toEqual(['zuv', 'yw', 'x'])
  })
})

const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p08-dowel-cover/puzzle.yaml'), 'utf8'))
const judge = createJudge(puzzle.problem)
const release = (position: Partial<NonNullable<Answer['position']>>, count = 4) => {
  const drawing = answerToPart(puzzle, { count, position: { value: 0.2, datums: [{ letter: 'A' }], ...position } })
  const verdict = judge(drawing)
  return { drawing, verdict, steps: releaseSteps(drawing, puzzle.player.feature, verdict) }
}
const kinds = (r: ReturnType<typeof release>) => r.steps.map((s) => s.kind)

describe('release sequence for puzzle 8', () => {
  it('seats, gauges, assembles and cuts to a section when solved', () => {
    const { steps } = release({ modifier: 'M' })
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'gauge', 'assemble', 'section'])
    expect(steps[0]).toMatchObject({ datum: 'A', left: 3 })
    // The gauge pins are the player's own virtual condition: 10.3 less 0.2.
    expect(steps[1]).toMatchObject({ left: 0 })
    expect(steps[1]?.kind === 'gauge' && steps[1].diameter).toBeCloseTo(10.1, 9)
  })

  it('passes its own gauge, then stops at the clash when it jams', () => {
    const r = release({ modifier: 'M', value: 0.3 })
    expect(kinds(r)).toEqual(['seat', 'gauge', 'clash', 'section'])
    expect(r.steps[2]).toMatchObject({ overlap: expect.closeTo(0.1, 6) as number })
  })

  it('uses no fixed gauge without MMC, because no boundary stays the same', () => {
    expect(kinds(release({}))).toEqual(['seat', 'assemble', 'section', 'scrap'])
    expect(kinds(release({ modifier: 'L' }))).toEqual(['seat', 'clash', 'section'])
  })

  it('has nothing to show when the drawing is sent back', () => {
    expect(kinds(release({ modifier: 'M' }, 1))).toEqual([])
  })
})

describe('the good part a wasteful drawing rejects', () => {
  it('fits, passes the reference drawing and fails the player drawing', () => {
    const { drawing, verdict } = release({})
    const { rejected } = verdict
    if (!rejected) throw new Error('Expected a rejected part')
    expect(inspect(drawing, puzzle.player.feature, rejected)).toBe(false)
    expect(inspect(puzzle.problem.reference, puzzle.player.feature, rejected)).toBe(true)
  })

  it('is only given when the drawing is wasteful', () => {
    expect(release({ modifier: 'M' }).verdict.rejected).toBeUndefined()
    expect(release({ modifier: 'M', value: 0.3 }).verdict.rejected).toBeUndefined()
  })
})

describe('section line', () => {
  const centers = [[40, 40], [-40, 40], [-40, -40], [40, -40]] as const

  it('runs through the contact, along the direction of contact', () => {
    const line = sectionLine(centers, [{ index: 3, direction: [0, 1] }])
    expect(line).toEqual({ through: [40, -40], direction: [0, 1], members: [0, 3] })
  })

  it('reaches the opposite pin when both decide the margin', () => {
    const { worst } = release({ modifier: 'M' }).verdict
    if (worst?.type !== 'assembles') throw new Error('Expected a worst pair')
    const { members } = sectionLine(centers, worst.contacts)
    expect([[0, 2], [1, 3]]).toContainEqual(members)
  })
})
