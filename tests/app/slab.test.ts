import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { slabAct, slabPlan, slabShapeFor, slabSliders, usualSlab } from '../../src/app/acts/slab'
import { slabDirector } from '../../src/app/acts/slab-bench'
import { readSlabLive, type SlabMade } from '../../src/app/acts/slab-live'
import { slabNotes, slabStepWords, slabVerdict } from '../../src/app/acts/slab-words'
import { entries } from '../../src/app/puzzles'
import { createJudge, inspectSlab, releaseSteps, requireFeature, type Segment, type SlabState } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { SLAB } from '../../src/stage/slab-shape'

const puzzleOf = (id: string) => {
  const found = entries.find((e) => e.puzzle.id === id)?.puzzle
  if (!found) throw new Error(`No puzzle ${id}`)
  return found
}
/** A plain spacer without a machine around it, as on the pages of the handbook. */
const fixture = (name: string) => loadPuzzle(readFileSync(join(import.meta.dirname, `../fixtures/${name}.yaml`), 'utf8'))
const [seal, spacer] = [puzzleOf('p03-sealing-cover'), fixture('even-spacer')]
type Puzzle = typeof seal
const A = [{ letter: 'A' as const }]
const flat = (value: number): Answer => ({ flatness: { value, datums: [] } })
const middle = (value: number, modifier?: 'M'): Answer => ({ flatness: { value, attach: 'size', datums: [], ...(modifier && { modifier }) } })
const parallel = (value: number, datums = A): Answer => ({ parallelism: { value, datums } })
const share = fc.double({ min: 0, max: 1, noNaN: true })
const places = Array.from({ length: 41 }, (_, i) => i / 20 - 1)

const live = (puzzle: Puzzle, answer: Answer) => {
  const { feature } = puzzle.problem.player
  const part = answerToPart(puzzle, answer)
  const plan = slabPlan(puzzle.problem.reference, feature)
  const shape = slabShapeFor(part, feature, plan)
  const slab = requireFeature(part, feature, 'slab')
  return { part, feature, plan, shape, slab, read: (made: Partial<SlabMade>) => readSlabLive(part, feature, { ...usualSlab(part, feature), ...made }, 'face', shape) }
}
/** Straight from the drawing, so that the live view is not checked against itself. */
const legal = (puzzle: Puzzle, answer: Answer, state: SlabState) => {
  const { slab } = live(puzzle, answer)
  const frames = Object.entries(answer).map(([name, spec]) => {
    const { value, modifier, datums, attach } = spec as { value: number; modifier?: 'M'; datums: Segment['datums']; attach?: string }
    return { characteristic: name as 'flatness' | 'parallelism', surface: attach !== 'size', segment: { value, diameter: false, datums, ...(modifier && { modifier }) } as Segment }
  })
  return inspectSlab(slab, frames, state)
}

const held: [string, Puzzle, Answer][] = [
  ['a cover with only a thickness', seal, {}], ['a flat cover', seal, flat(0.05)], ['a cover with a loose frame', seal, flat(0.6)],
  ['a cover with its middle held', seal, middle(0.05)], ['a cover with its middle held at MMC', seal, middle(0.05, 'M')],
  ['a spacer with only a thickness', spacer, {}], ['a spacer with a flat top', spacer, flat(0.03)], ['a parallel spacer', spacer, parallel(0.04)],
  ['a spacer with both', spacer, { ...parallel(0.04), ...flat(0.01) }], ['a spacer with its middle held', spacer, middle(0.02)],
]

describe('the live cover and spacer', () => {
  it.each(held)('only ever shows a part that inspection accepts: %s', async (_name, puzzle, answer) => {
    const { read, slab } = live(puzzle, answer)
    await fc.assert(fc.property(fc.double({ ...slab.size, noNaN: true }), share, share, (size, tilt, bow) => {
      expect(legal(puzzle, answer, read({ size, tilt, bow }).state)).toBe(true)
    }), { numRuns: 150, seed: 3 })
  })

  it.each(held)('draws the face inside its zone and its limits: %s', async (_name, puzzle, answer) => {
    const { read, slab, shape } = live(puzzle, answer)
    const onFace = !Object.values(answer).some((f) => (f as { attach?: string }).attach === 'size')
    await fc.assert(fc.property(fc.double({ ...slab.size, noNaN: true }), share, share, (size, tilt, bow) => {
      const { look, state } = read({ size, tilt, bow })
      const { top, bottom, high } = shape.faces(state)
      const [least = 0, most = 0] = look.limits
      for (const u of places) {
        const z = top(u, Math.abs(u))
        expect(z).toBeLessThanOrEqual(most + 1e-4)
        expect(shape.body.form === 'cover' ? bottom(u, Math.abs(u)) : z).toBeGreaterThanOrEqual(least - 1e-4)
        expect(z).toBeLessThanOrEqual(high + 1e-4)
        if (!look.zone || !onFace) continue
        expect(z).toBeLessThanOrEqual(look.zone.high(u, Math.abs(u)) + 1e-4)
        expect(z).toBeGreaterThanOrEqual(look.zone.low(u, Math.abs(u)) - 1e-4)
      }
    }), { numRuns: 80, seed: 4 })
  })

  it('lets everything on the drawing be tried', () => {
    const labels = (puzzle: Puzzle) => {
      const { part, feature, plan } = live(puzzle, puzzle.reference)
      return slabAct(puzzle).views.flatMap(({ id }) => slabSliders(id as never, part, feature, usualSlab(part, feature), plan, true).map((s) => s.label))
    }
    expect(labels(seal)).toEqual(['Thickness', 'Bow', 'Diameter', 'Lean'])
    expect(labels(spacer)).toEqual(['Thickness', 'Tilt', 'Bow', 'Diameter', 'Lean', 'Face A'])
  })
})

describe('what the bench says about a cover and a spacer', () => {
  const heads = (puzzle: Puzzle, answer: Answer, made: Partial<SlabMade> = {}) => {
    const { part, feature, plan } = live(puzzle, answer)
    return slabNotes(part, feature, { ...usualSlab(part, feature), ...made }, plan, 'face').map((n) => n.head)
  }
  it.each<[string, Puzzle, Answer, Partial<SlabMade>, string[]]>([
    ['Rule #1 alone', seal, {}, {}, ['Never past 8.2 thick', 'May bow by 0.2']],
    ['Rule #1 at the largest thickness', seal, {}, { size: 8.2 }, ['Never past 8.2 thick', 'Perfectly flat']],
    ['flatness on the face', seal, flat(0.05), {}, ['Flat within 0.05', 'Never past 8.2 thick']],
    ['flatness on the thickness', seal, middle(0.05), {}, ['Middle within 0.05', 'Never past 8.25 thick']],
    ['the same at MMC, with a bonus', seal, middle(0.05, 'M'), {}, ['Middle within 0.25', 'Never past 8.25 thick']],
    ['a spacer with only a thickness', spacer, {}, {}, ['One side 0.2 higher']],
    ['a flat top, which can still tilt', spacer, flat(0.01), {}, ['Flat within 0.01', 'One side 0.2 higher']],
    ['a parallel top', spacer, parallel(0.04), {}, ['Parallel within 0.04', '24.9 to 25.1 thick']],
    ['a frame without a datum', spacer, parallel(0.04, []), {}, ['Parallel to nothing', 'One side 0.2 higher']],
  ])('%s', (_name, puzzle, answer, made, expected) => { expect(heads(puzzle, answer, made)).toEqual(expected) })
})

const tried: [string, Puzzle, Answer, string][] = [
  ['a bent cover', seal, {}, 'Gap too wide by 0.35'], ['the middle held', seal, middle(0.05), 'Gap too wide by 0.2'], ['a cover that is flat enough', seal, flat(0.05), 'It seals'], ['a cover flatter than it needs to be', seal, flat(0.03), 'Seals, but wasteful'],
  ['a tilted spacer', spacer, flat(0.04), 'Uneven by 0.16 too much'], ['a level one', spacer, parallel(0.04), 'Even all over'], ['one more level than it needs to be', spacer, parallel(0.02), 'Even, but wasteful'],
]
describe.each(tried)('the shop and its film: %s', (_name, puzzle, answer, title) => {
  const { part, feature, plan, shape } = live(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(part)
  const film = slabAct(puzzle).film(part, verdict)
  if (!film) throw new Error('Nothing to play')

  it('says what went wrong, or that it works', () => {
    const { title: said, lines } = slabVerdict(verdict, part, feature, puzzle.names)
    expect(said).toBe(title)
    expect(lines.join(' ')).not.toMatch(/undefined|NaN|Infinity/)
    for (const step of releaseSteps(part, feature, verdict)) expect(slabStepWords(step, puzzle.names, plan)).not.toMatch(/undefined|NaN/)
  })

  it('never pushes the housing into the cover, or the indicator into the spacer', () => {
    for (let t = 0; t <= film.duration; t += 0.05) {
      const scene = film.sceneAt(t, true, false)
      if (scene.kind !== 'slab' || scene.mode !== 'release') throw new Error('Another kind of film')
      const { look } = slabDirector.moment(scene, 0)
      const { top, high } = shape.faces(look.pose.part.state)
      for (const u of places) expect(top(u, Math.abs(u))).toBeLessThanOrEqual(high + 1e-6)
      expect(look.pose.mate.lift).toBeGreaterThanOrEqual(-1e-9)
      const { probe } = look
      if (!probe || Math.abs(probe.aside) > 0.01) continue
      const u = probe.u / plan.body.radius
      const rise = look.pose.part.lift
      if (Math.abs(u) <= 1 && Math.abs(look.pose.part.aside) < 0.01) expect(probe.tip).toBeGreaterThanOrEqual(top(u, Math.abs(u)) + (rise < 5 ? rise : 0) - 1e-6)
    }
    expect(SLAB.above).toBeGreaterThan(0)
  })
})
