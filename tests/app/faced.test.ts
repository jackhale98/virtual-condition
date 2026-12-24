import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { actFor } from '../../src/app/acts'
import { slabPlan, slabShapeFor, usualSlab } from '../../src/app/acts/slab'
import { slabDirector } from '../../src/app/acts/slab-bench'
import { readSlabLive } from '../../src/app/acts/slab-live'
import { entries } from '../../src/app/puzzles'
import { createJudge, inspectSlab, requireFeature, type Segment } from '../../src/engine'
import { isKit } from '../../src/parts/machines'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { onBench } from '../../src/stage/view'

const puzzle = entries.find((e) => e.puzzle.id === 'p03-cylinder-head')?.puzzle
if (!puzzle?.machine || !isKit(puzzle.machine)) throw new Error('No cylinder head')
const { machine } = puzzle
const act = actFor(puzzle)
const flat = (value: number, more: object = {}): Answer => ({ flatness: { value, datums: [], ...more } })
const middle = (value: number, modifier?: 'M') => flat(value, { attach: 'size', ...(modifier && { modifier }) })
const answers: [string, Answer][] = [['no frame', {}], ['what the colleague drew', middle(0.05)], ['the same at MMC', middle(0.05, 'M')], ['the face held', flat(0.05)]]
const plan = slabPlan(puzzle.problem.reference, 'face', machine)

describe('the live cylinder head', () => {
  it('starts from a drawing that a colleague made, which does not work', () => {
    expect(puzzle.startsFrom).toEqual({ face: middle(0.05) })
    expect(createJudge(puzzle.problem)(answerToPart(puzzle, middle(0.05)))).toMatchObject({ outcome: 'jams' })
  })

  it.each(answers)('only ever shows a head that inspection accepts: %s', async (_name, answer) => {
    const part = answerToPart(puzzle, answer)
    const slab = requireFeature(part, 'face', 'slab')
    const shape = slabShapeFor(part, 'face', plan)
    const frames = Object.values(answer).map((f) => { const { attach, ...segment } = f as { attach?: string }; return { characteristic: 'flatness' as const, surface: attach !== 'size', segment: { diameter: false, ...segment } as unknown as Segment } })
    const share = fc.double({ min: 0, max: 1, noNaN: true })
    await fc.assert(fc.property(fc.double({ ...slab.size, noNaN: true }), share, (size, bow) => {
      expect(inspectSlab(slab, frames, readSlabLive(part, 'face', { ...usualSlab(part, 'face'), size, bow }, 'face', shape).state)).toBe(true)
    }), { numRuns: 120, seed: 5 })
  })

  it('has a rule for everything on the drawing', () => {
    const part = answerToPart(puzzle, puzzle.reference)
    expect(act.views.map((v) => v.label)).toEqual(['Face', 'Sides B, C', 'Outline'])
    expect(act.views.flatMap((v) => act.desk(part, v.id, {}, true).sliders.map((s) => s.label))).toEqual(['Thickness', 'Bow', 'Side B', 'Side C', 'Outline'])
    expect([act.viewOf('perpendicularity', true), act.viewOf('profile-of-a-surface', true), act.viewOf('flatness', false)]).toEqual(['sides', 'outline', 'face'])
  })

  it('never crosses the strings of two tags, whatever is on the drawing', () => {
    for (const [, answer] of answers) {
      const { scene, notes } = act.desk(answerToPart(puzzle, answer), 'face', {}, false)
      if (scene.kind !== 'slab') throw new Error('Another kind of scene')
      const heights = notes.map((note) => slabDirector.moment(scene, 0).tie(note, () => [0, 0])?.[2] ?? NaN)
      expect(heights).toEqual([...heights].sort((a, b) => b - a))
    }
  })

  it('ties its tags to the long side that can be seen, and points the lens at metal', () => {
    const part = answerToPart(puzzle, middle(0.05))
    for (const view of act.views) {
      const { scene, notes } = act.desk(part, view.id, {}, false)
      if (scene.kind !== 'slab') throw new Error('Another kind of scene')
      const moment = slabDirector.moment(scene, 0)
      const front = onBench([-24, -49])
      for (const note of notes) expect(moment.tie(note, () => [0, 0])?.slice(0, 2)).toEqual([...front])
      expect(moment.close?.length ?? 0).toBe(view.own ? 0 : 2)
      expect(moment.flags?.map((f) => f.letter)).toEqual(['A', 'B', 'C'])
    }
  })
})

describe.each(answers)('the release of a head with %s', (_name, answer) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = act.film(drawing, verdict)
  if (!film) throw new Error('Nothing to play')
  const moments = Array.from({ length: 401 }, (_, i) => {
    const scene = film.sceneAt((i / 400) * film.duration, false, false)
    if (scene.kind !== 'slab') throw new Error('Another kind of scene')
    return slabDirector.moment(scene, 0).look
  })
  const jams = verdict.outcome === 'jams'

  it('measures the gap before the bolts go in, and only then runs the engine', () => {
    expect(film.stops.map((s) => s.step.kind).slice(0, 4)).toEqual(['seat', 'gap', 'gap-section', 'work'])
    const [measured, runs] = [moments.findIndex((m) => m.allowed), moments.findIndex((m) => m.pose.run > 0)]
    expect(measured).toBeGreaterThan(0)
    expect(moments.findIndex((m) => m.pose.start > 0)).toBeGreaterThan(measured)
    expect(runs).toBeGreaterThan(measured)
    expect(film.tells?.step.kind).toBe('work')
    expect(act.verdict(verdict, drawing).title).toBe(jams ? 'The gasket blows' : 'The gasket holds')
  })

  it('never turns over into the engine, and comes down on its highest place', () => {
    const [h, t] = [92, 45]
    for (const { pose: { part: { flip, lift } } } of moments) {
      const a = Math.PI * flip
      // The lowest corner of a box this deep and thick, turned about its middle.
      const low = lift + t / 2 - (Math.abs(Math.sin(a)) * h + Math.abs(Math.cos(a)) * t) / 2
      expect(low).toBeGreaterThan(-1e-6)
    }
    expect(moments.at(-1)?.pose.part).toMatchObject({ flip: 1, lift: 0 })
  })
})

it('scraps a good head in the box beside the engine', () => {
  const drawing = answerToPart(puzzle, flat(0.03))
  const verdict = createJudge(puzzle.problem)(drawing)
  expect(verdict.outcome).toBe('wasteful')
  const film = act.film(drawing, verdict)
  expect(film?.stops.at(-1)?.step.kind).toBe('scrap')
  const scene = film?.sceneAt(film.duration, false, true)
  if (scene?.kind !== 'slab') throw new Error('Another kind of scene')
  const { pose } = slabDirector.moment(scene, 0).look
  expect([pose.part.tip, pose.crate.aside, pose.start, Math.abs(pose.mate.aside)]).toEqual([1, 0, 0, 1])
})
