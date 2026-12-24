import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { plugAct, plugPlan, plugShapeFor, plugSliders, usualPlug } from '../../src/app/acts/plug'
import { type PlugMade, readPlugLive } from '../../src/app/acts/plug-live'
import { plugNotes, plugStepWords, plugVerdict } from '../../src/app/acts/plug-words'
import { entries } from '../../src/app/puzzles'
import { createJudge, releaseSteps, type SizeLimits } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import type { PlugPose } from '../../src/stage/plug-film'
import { plugPlaces } from '../../src/stage/plug-scenery'

const puzzleOf = (id: string) => {
  const found = entries.find((e) => e.puzzle.id === id)?.puzzle
  if (!found) throw new Error(`No puzzle ${id}`)
  return found
}
/** A plain pin and a plain rod without a machine around them, as on the pages of the handbook. */
const fixture = (name: string) => loadPuzzle(readFileSync(join(import.meta.dirname, `../fixtures/${name}.yaml`), 'utf8'))
const [pin, rod, boss] = [fixture('snug-pin'), fixture('sliding-rod'), puzzleOf('p05-upright-boss')]
type Puzzle = typeof pin
const A = [{ letter: 'A' as const }]
const straight = (value: number, modifier?: 'M' | 'L'): Answer => ({ straightness: { value, attach: 'size', diameter: true, datums: [], ...(modifier && { modifier }) } })
const along = (value: number): Answer => ({ straightness: { value, datums: [] } })
const square = (value: number, modifier?: 'M' | 'L'): Answer => ({ perpendicularity: { value, datums: A, ...(modifier && { modifier }) } })
const sized = (min: number, max: number): Answer => ({ size: { min, max } })
const share = fc.double({ min: 0, max: 1, noNaN: true })
const phases = fc.double({ min: 0, max: 40, noNaN: true })
const shares = Array.from({ length: 41 }, (_, i) => i / 40)

const OPENINGS = new Map<Puzzle, SizeLimits>([[pin, { min: 10, max: 10.1 }], [rod, { min: 10.06, max: 10.06 }], [boss, { min: 12.1, max: 12.1 }]])
const live = (puzzle: Puzzle, answer: Answer) => {
  const { feature } = puzzle.problem.player
  const part = answerToPart(puzzle, answer)
  const plan = plugPlan(puzzle.problem.reference, feature, puzzle.problem.parts.find((p) => p.id === 'bushing'))
  const shape = plugShapeFor(part, feature, plan, OPENINGS.get(puzzle) ?? { min: 0, max: 0 })
  const own = part.features.find((f) => f.id === feature)
  if (own?.kind !== 'cylinders') throw new Error('Nothing round')
  const read = (made: Partial<PlugMade>, phase: number) => readPlugLive(part, feature, { ...usualPlug(part, feature), ...made }, puzzle === boss ? 'lean' : 'shape', shape, phase)
  return { part, feature, plan, shape, size: own.size, read }
}

describe('the live pin, rod and boss', () => {
  const held: [string, Puzzle, Answer][] = [
    ['a pin with only a size', pin, sized(9.9, 10)], ['a rod with only a size', rod, {}], ['a rod with a straight surface', rod, along(0.03)],
    ['a rod at MMC', rod, straight(0.06, 'M')], ['a rod at LMC', rod, straight(0.06, 'L')], ['a rod at any size', rod, straight(0.2)],
    ['a boss at MMC', boss, square(0.1, 'M')], ['a boss at LMC', boss, square(0.1, 'L')], ['a boss at any size', boss, square(0.1)],
  ]
  // The picture may never show a legal part outside the room that the drawing says it stays in.
  it.each(held)('stays inside its boundary and its zone, however it is made: %s', async (_name, puzzle, answer) => {
    const { read, shape, size } = live(puzzle, answer)
    await fc.assert(fc.property(fc.double({ ...size, noNaN: true }), share, share, phases, (made, bend, lean, phase) => {
      const { look, state } = read({ size: made, bend, lean }, phase)
      const { axis } = plugPlaces(look)
      const radius = shape.show.radius(state.size)
      expect(look.envelope).toBeDefined()
      for (const s of shares) {
        const off = Math.hypot(...axis(s))
        expect(off + radius).toBeLessThanOrEqual((look.envelope ?? 0) + 1e-6)
        if (look.zone !== undefined) expect(off).toBeLessThanOrEqual(look.zone + 1e-6)
      }
    }), { numRuns: 120, seed: 8 })
  })

  it('shows a boss that nothing holds without any zone or boundary, and lets it wander', () => {
    const { read } = live(boss, {})
    const [a, b] = [read({}, 0), read({}, 6)]
    expect([a.look.zone, a.look.envelope]).toEqual([undefined, undefined])
    expect(a.state.ends).not.toEqual(b.state.ends)
  })

  it('lets every size on the drawing be tried', () => {
    const labels = (puzzle: Puzzle) => {
      const { part, feature, plan } = live(puzzle, puzzle.reference)
      const act = plugAct(puzzle)
      for (const { id } of act.views) expect(act.desk(part, id, {}, false).sliders.length).toBeGreaterThan(0)
      return act.views.flatMap(({ id }) => plugSliders(id as never, part, feature, usualPlug(part, feature), plan, true).map((s) => s.label))
    }
    expect(labels(pin)).toEqual(['Pin size', 'Pin bend', 'Length', 'Ends'])
    expect(labels(rod)).toEqual(['Rod size', 'Rod bend', 'Length', 'Ends'])
    expect(labels(boss)).toEqual(['Boss size', 'Boss lean', 'Face A', 'Thickness', 'Boss height', 'Plate size', 'Plate position'])
  })

  it('keeps the size that was made between limits that the player has moved', () => {
    const { part } = live(pin, sized(9.95, 10))
    const [size] = plugAct(pin).desk(part, 'shape', { size: 9.7 }, false).sliders
    expect([size?.value, size?.min, size?.max]).toEqual([9.95, 9.95, 10])
  })
})

describe('what the bench says about a pin, a rod or a boss', () => {
  const heads = (puzzle: Puzzle, answer: Answer, size: number) => {
    const { part, feature, plan } = live(puzzle, answer)
    return plugNotes(part, feature, size, plan, puzzle === boss ? 'lean' : 'shape').map((n) => n.head)
  }
  it.each<[string, Puzzle, Answer, number, string[]]>([
    ['Rule 1 by itself', rod, {}, 9.95, ['Never past ⌀10', 'May bend by 0.05']],
    ['the largest rod', rod, {}, 10, ['Never past ⌀10', 'Perfectly straight']],
    // 0.06 stated and 0.05 smaller than ⌀10, so 0.11. ⌀10 plus 0.06 is ⌀10.06.
    ['an axis at MMC', rod, straight(0.06, 'M'), 9.95, ['⌀0.11 zone', 'Never past ⌀10.06']],
    // At LMC the largest rod earns the most: 10 + 0.06 + 0.1.
    ['an axis at LMC', rod, straight(0.06, 'L'), 10, ['⌀0.16 zone', 'Never past ⌀10.16']],
    ['the surface', rod, along(0.03), 9.95, ['Straight within 0.03', 'Never past ⌀10']],
    ['nothing on a boss', boss, {}, 12, ['Loose boss']],
    ['a square boss', boss, square(0.1, 'M'), 11.9, ['⌀0.2 zone', 'Never past ⌀12.1']],
    ['no ⌀', boss, { perpendicularity: { value: 0.1, diameter: false, datums: A } }, 12, ['0.1 zone', 'Held one way only']],
    ['no datum', boss, { perpendicularity: { value: 0.1, datums: [] } }, 12, ['Nothing to be square to']],
    ['the wrong place', boss, { perpendicularity: { value: 0.1, attach: 'surface', datums: A } }, 12, ['On the surface']],
    ['a boss placed from nothing', boss, { position: { value: 0.1, datums: A } }, 12, ['⌀0.1 zone', 'Placed from nothing']],
  ])('names what is wrong or right: %s', (_name, puzzle, answer, size, said) => { expect(heads(puzzle, answer, size)).toEqual(said) })
})

const releases: [string, Puzzle, Answer, string, RegExp][] = [
  ['a snug pin', pin, sized(9.95, 10), 'solved', /^They all fit$/], ['a pin that is too large', pin, sized(9.95, 10.04), 'jams', /^Too tight by 0\.04$/],
  ['a pin that is too small', pin, sized(9.9, 10), 'jams', /^Too loose by 0\.05$/], ['a pin with close limits', pin, sized(9.97, 9.99), 'wasteful', /wasteful$/],
  ['a rod at MMC', rod, straight(0.06, 'M'), 'solved', /^They all fit$/], ['a rod at LMC', rod, straight(0.06, 'L'), 'jams', /^Too tight by 0\.1$/],
  ['a rod with only a size', rod, {}, 'wasteful', /wasteful$/],
  ['a boss at MMC', boss, square(0.1, 'M'), 'solved', /^They all fit$/], ['a boss that leans too far', boss, square(0.2, 'M'), 'jams', /^Too tight by 0\.1$/],
  ['a boss at any size', boss, square(0.1), 'wasteful', /wasteful$/],
]

describe.each(releases)('the release of %s', (_name, puzzle, answer, outcome, title) => {
  const { feature } = puzzle.problem.player
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = plugAct(puzzle).film(drawing, verdict)
  if (!film) throw new Error('Nothing to show')
  const scene = film.sceneAt(0, false, false)
  if (scene.kind !== 'plug' || scene.mode !== 'release') throw new Error('Not a pin')
  const { timeline, shape, plan } = scene
  const poses: PlugPose[] = Array.from({ length: 801 }, (_, i) => timeline.poseAt((i / 800) * timeline.duration))
  const isBoss = puzzle === boss

  it('is judged as its puzzle says', () => { expect(verdict.outcome).toBe(outcome) })

  it('has one named stop for each step and ends on the last', () => {
    expect(timeline.stops.map((s) => s.step.kind)).toEqual(releaseSteps(drawing, feature, verdict).map((s) => s.kind))
    expect(timeline.stops.at(-1)?.at).toBe(timeline.duration)
    expect(new Set(timeline.stops.map((s) => s.label)).size).toBe(timeline.stops.length)
  })

  it('counts movements down and never back up', () => {
    const left = poses.map((p) => p.left)
    const stuck = verdict.worst?.type === 'passes-through' && outcome === 'jams'
    expect([left[0], left.at(-1)]).toEqual([6, stuck ? 6 : isBoss ? 1 : 2])
    left.forEach((n, i) => { expect(n).toBeLessThanOrEqual(left[i - 1] ?? 6) })
  })

  // Two solid parts can never be drawn through each other, and one that binds stops exactly where it touches.
  it('never draws metal through metal', () => {
    let tightest = Infinity
    for (const pose of poses) {
      if (pose.within < 0.02 || pose.part.tip > 0 || Math.abs(pose.part.aside) > 1e-9 || Math.abs(pose.mate.aside) > 1e-9) continue
      const { axis, opening } = plugPlaces({ pose, shape, angle: 0, axis: true, needs: 0, alone: false })
      const room = shape.show.radius(pose.mate.opening) - shape.show.radius(pose.part.state.size)
      for (const s of shares) {
        const [x, y] = axis(isBoss ? 1 - s * pose.within : s * pose.within)
        const spare = room - Math.hypot(x - opening[0], y - opening[1])
        tightest = Math.min(tightest, spare)
      }
    }
    // In mm as drawn, so the engine's own rounding of a millionth is up to 20 times larger here.
    if (outcome !== 'jams' || verdict.worst?.type !== 'passes-through') expect(tightest).toBeGreaterThan(-1e-4)
    // A straight pin that is too large does not go in at all. One that bends or leans goes in until it touches.
    else if (puzzle === pin) expect(tightest).toBe(Infinity)
    else expect(Math.abs(tightest)).toBeLessThan(1e-4)
  })

  it('shows red only when it is past its limit', () => { expect(Math.max(...poses.map((p) => p.clash))).toBe(outcome === 'jams' ? 1 : 0) })

  it('changes one part for another only while it is out of sight', () => {
    poses.slice(1).forEach((pose, i) => { if (pose.part.state.size !== poses[i]?.part.state.size) expect(Math.abs(pose.part.aside)).toBeGreaterThan(0.9) })
    expect(poses.some((p) => p.part.state.size !== poses[0]?.part.state.size)).toBe(outcome === 'wasteful')
  })

  it('moves smoothly while the part is in view', () => {
    poses.slice(1).forEach((pose, i) => {
      const before = poses[i]
      if (!before || Math.abs(pose.part.aside) > 0.9) return
      expect(Math.abs(pose.part.lift - before.part.lift)).toBeLessThan(2.5)
      expect(Math.abs(pose.mate.lift - before.mate.lift)).toBeLessThan(2.5)
    })
  })

  it('has words for the note and for every step, with no gaps in them', () => {
    const note = plugVerdict(verdict, puzzle.names, plan)
    for (const words of [note.title, ...note.lines, ...timeline.stops.map((s) => plugStepWords(s.step, puzzle.names, plan))]) {
      expect(words.length).toBeGreaterThan(5)
      expect(words).not.toMatch(/undefined|NaN|\s\s/)
    }
    expect(note.title).toMatch(title)
  })
})
