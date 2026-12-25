import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJudge, indicatorMovement, inspect, releaseSteps, seatingSteps, sectionLine } from '../../src/engine'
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
  return { drawing, verdict, steps: releaseSteps(drawing, puzzle.problem.player.features[0], verdict) }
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

const step = (file: string, profile: { value: number; unequal?: number }) => {
  const own = loadPuzzle(readFileSync(join(import.meta.dirname, `../../puzzles/${file}/puzzle.yaml`), 'utf8'))
  const drawing = answerToPart(own, { 'profile-of-a-surface': { datums: ['A', 'B', 'C'].map((letter) => ({ letter })), ...profile } })
  return releaseSteps(drawing, 'edge', createJudge(own.problem)(drawing))
}

describe('release sequence for a step between two edges', () => {
  it('seats on each datum in turn, checks the step, then cuts through it', () => {
    const steps = step('p13-flush-edge', { value: 0.4 })
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'seat', 'seat', 'step', 'step-section'])
    expect(steps.slice(0, 3)).toMatchObject([{ datum: 'A', left: 3 }, { datum: 'B', left: 1 }, { datum: 'C', left: 0 }])
    expect(steps[3]).toMatchObject({ step: expect.closeTo(0.3, 4) as number, allowed: { proud: 0.3, recessed: 0.3 } })
  })

  it('gives the direction that fails: proud is positive, set back is negative', () => {
    expect(step('p14-never-proud', { value: 0.4 })[3]).toMatchObject({ step: expect.closeTo(0.3, 4) as number, margin: expect.closeTo(-0.2, 6) as number })
    expect(step('p14-never-proud', { value: 0.8, unequal: 0 })[3]).toMatchObject({ step: expect.closeTo(-0.9, 4) as number, margin: expect.closeTo(-0.4, 6) as number })
  })

  it('shows a good part being scrapped when the drawing is wasteful', () => {
    const last = step('p13-flush-edge', { value: 0.2 }).at(-1)
    expect(last).toMatchObject({ kind: 'scrap', state: { kind: 'edge' } })
  })
})

const turn = (file: string, answer: Answer) => {
  const own = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles', file.endsWith('.yaml') ? file : `${file}/puzzle.yaml`), 'utf8'))
  const drawing = answerToPart(own, answer)
  const verdict = createJudge(own.problem)(drawing)
  return { drawing, verdict, steps: releaseSteps(drawing, 'roller', verdict) }
}
const toAxis = (value: number) => ({ value, datums: [{ letter: 'A-B' }] })
const about = (value: number) => expect.closeTo(value, 5) as number

describe('release sequence for a surface that turns', () => {
  it('sits in its bearings, passes its own drawing, turns, and is cut open', () => {
    const { steps } = turn('../tests/fixtures/wiped-roller.yaml', { 'total-runout': toAxis(0.05) })
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'indicate', 'turn', 'turn-section'])
    expect(steps).toMatchObject([
      { datum: 'A-B', left: 2 },
      { over: 'whole-surface', allowed: 0.05, reading: about(0.05) },
      { over: 'whole-surface', limit: 0.05, movement: about(0.05), margin: about(0) },
      { margin: about(0) },
    ])
  })

  it('shows a part whose rings are all good while the whole surface is not', () => {
    const { steps } = turn('../tests/fixtures/wiped-roller.yaml', { 'circular-runout': toAxis(0.05) })
    expect(steps).toMatchObject([
      { kind: 'seat' },
      { kind: 'indicate', over: 'any-one-section', allowed: 0.05, reading: about(0.05) },
      { kind: 'turn', movement: about(0.1), margin: about(-0.05) },
      { kind: 'turn-section', movement: about(0.1) },
    ])
  })

  it('checks every frame on the surface', () => {
    const { steps } = turn('../tests/fixtures/wiped-roller.yaml', { 'circular-runout': toAxis(0.02), 'total-runout': toAxis(0.05) })
    const checks = steps.filter((s) => s.kind === 'indicate')
    expect(checks.map((s) => s.over)).toEqual(['any-one-section', 'whole-surface'])
    for (const { reading, allowed } of checks) expect(reading).toBeLessThanOrEqual(allowed + 1e-6)
  })

  it('has the same worst ring all along the part when only one ring matters', () => {
    const { drawing, verdict, steps } = turn('../tests/fixtures/seal-line.yaml', { 'circular-runout': toAxis(0.05) })
    if (verdict.worst?.type !== 'max-fim') throw new Error('Expected a worst surface')
    const { sections } = verdict.worst
    expect(sections[0]).toEqual(sections[1])
    // It has to be a part that inspection accepts.
    expect(inspect(drawing, 'roller', { kind: 'turned', sections })).toBe(true)
    expect(steps.at(-1)).toMatchObject({ kind: 'turn-section', over: 'any-one-section', movement: about(0.05) })
  })

  it('shows a tapered shaft being scrapped when total runout is too much to ask', () => {
    const { drawing, steps } = turn('../tests/fixtures/seal-line.yaml', { 'total-runout': toAxis(0.05) })
    const last = steps.at(-1)
    if (last?.kind !== 'scrap') throw new Error('Expected a scrapped part')
    expect(last.state.kind).toBe('turned')
    expect(inspect(drawing, 'roller', last.state)).toBe(false)
    // One that is only a hair outside would leave the player nothing to see.
    if (last.state.kind !== 'turned') throw new Error('Expected a shaft')
    expect(indicatorMovement(last.state.sections, 'whole-surface')).toBeGreaterThan(0.075)
  })
})

describe('the good part a wasteful drawing rejects', () => {
  it('fits, passes the reference drawing and fails the player drawing', () => {
    const { drawing, verdict } = release({})
    const { rejected } = verdict
    if (!rejected) throw new Error('Expected a rejected part')
    expect(inspect(drawing, puzzle.problem.player.features[0], rejected)).toBe(false)
    expect(inspect(puzzle.problem.reference, puzzle.problem.player.features[0], rejected)).toBe(true)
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

const play = (file: string, feature: string, answer: Answer) => {
  const own = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles', file.endsWith('.yaml') ? file : `${file}/puzzle.yaml`), 'utf8'))
  const drawing = answerToPart(own, answer)
  return releaseSteps(drawing, feature, createJudge(own.problem)(drawing))
}
const at = (value: number, letters: string, modifier?: 'M' | 'L') => ({ position: { value, datums: [...letters].map((letter) => ({ letter })), ...(modifier && { modifier }) } })

describe('release sequence for other uses of a hole', () => {
  it('checks both plates with one gauge, then puts bolts through them', () => {
    const steps = play('p09-bolted-plates', 'holes', { count: 4, ...at(0.5, 'A', 'M') })
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'gauge', 'assemble', 'section'])
    // The gauge pins are as thick as the bolts: holes of 8.5, less 0.5.
    expect(steps[1]).toMatchObject({ diameter: expect.closeTo(8, 9) as number })
    expect(play('p09-bolted-plates', 'holes', { count: 4, ...at(0.6, 'A', 'M') })[2]).toMatchObject({ kind: 'clash', overlap: expect.closeTo(0.1, 6) as number })
  })

  it('slides the loosest pair from side to side when play is what fails', () => {
    const steps = play('../tests/fixtures/room-to-drill.yaml', 'holes', { count: 4, size: { min: 10.1, max: 10.6 }, ...at(0, 'A', 'M') })
    expect(steps.map((s) => s.kind)).toEqual(['seat', 'assemble', 'play', 'play-section'])
    expect(steps[1]).toMatchObject({ loose: true })
    expect(steps[2]).toMatchObject({ clearance: expect.closeTo(0.8, 9) as number, limit: expect.closeTo(0.7, 9) as number, margin: expect.closeTo(-0.1, 9) as number })
  })

  it('seats a housing on all three datums before its bore is checked', () => {
    const steps = play('../tests/fixtures/gear-center.yaml', 'bore', at(0.1, 'ABC', 'M'))
    expect(steps.map((s) => (s.kind === 'seat' ? `${s.datum}${s.left}` : s.kind))).toEqual(['A3', 'B1', 'C0', 'offset', 'offset-section'])
    expect(steps[3]).toMatchObject({ offset: expect.closeTo(0.06, 6) as number, limit: 0.05, margin: expect.closeTo(-0.01, 6) as number })
  })

  it('holds a housing by the datums in the order that its own frame names them, then runs its gears', () => {
    const of = (value: number, letters: string) => play('p07-robot-wrist', 'output', at(value, letters))
    const words = (value: number, letters: string) => of(value, letters).map((s) => (s.kind === 'seat' ? `${s.datum}${s.left}` : s.kind))
    expect(words(0.08, 'ADB')).toEqual(['A3', 'D1', 'B0', 'fit-gears', 'run', 'distance'])
    expect(words(0.1, 'DAB')).toEqual(['D2', 'A1', 'B0', 'fit-gears', 'run', 'distance'])
    expect(words(0.08, 'ABC')).toEqual(['A3', 'B1', 'C0', 'fit-gears', 'run', 'distance'])
    expect(words(0.05, 'DAB').at(-1)).toBe('scrap')
    expect(of(0.08, 'ABC')[4]).toMatchObject({ basic: 40, limit: 0.05, distance: expect.closeTo(39.86, 5) as number, margin: expect.closeTo(-0.09, 5) as number })
  })

  it('holds a nozzle by its boss, then measures the wall', () => {
    const steps = play('../tests/fixtures/thin-wall.yaml', 'bore', at(0.6, 'A', 'M'))
    expect(steps.map((s) => (s.kind === 'seat' ? `${s.datum}${s.left}` : s.kind))).toEqual(['A2', 'B1', 'wall', 'wall-section'])
    expect(steps[2]).toMatchObject({ wall: expect.closeTo(3.5, 6) as number, limit: 3.6, margin: expect.closeTo(-0.1, 6) as number })
  })

  it('ends with a good part in the scrap box when the drawing is wasteful', () => {
    expect(play('p09-bolted-plates', 'holes', { count: 4, ...at(0.25, 'A', 'M') }).at(-1)).toMatchObject({ kind: 'scrap', state: { kind: 'cylinders' } })
    expect(play('../tests/fixtures/gear-center.yaml', 'bore', at(0.05, 'ABC')).at(-1)).toMatchObject({ kind: 'scrap', state: { kind: 'cylinders' } })
    expect(play('../tests/fixtures/thin-wall.yaml', 'bore', at(0.6, 'A')).at(-1)).toMatchObject({ kind: 'scrap', state: { kind: 'cylinders' } })
  })
})
