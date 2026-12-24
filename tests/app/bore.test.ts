import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { boreAct, borePlan, boreShapeFor, boreSliders, usualBore } from '../../src/app/acts/bore'
import { type BoreMade, readBoreLive } from '../../src/app/acts/bore-live'
import { boreNotes, boreStepWords, boreVerdict } from '../../src/app/acts/bore-words'
import { entries } from '../../src/app/puzzles'
import { createJudge, releaseSteps } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { BORE_HEIGHTS } from '../../src/stage/bore-shape'
import type { BorePose } from '../../src/stage/bore-film'

const puzzleOf = (id: string) => {
  const found = entries.find((e) => e.puzzle.id === id)?.puzzle
  if (!found) throw new Error(`No puzzle ${id}`)
  return found
}
// No puzzle is about a plain housing with one bore any more, but the handbook still shows one with the same act.
const gear = loadPuzzle(readFileSync(join(import.meta.dirname, '../fixtures/gear-center.yaml'), 'utf8'))
const wall = puzzleOf('p12-thin-wall')
const position = (value: number, letters: string, modifier?: 'M' | 'L'): Answer =>
  ({ position: { value, datums: [...letters].map((letter) => ({ letter })), ...(modifier && { modifier }) } })
const share = fc.double({ min: 0, max: 1, noNaN: true })
const phases = fc.double({ min: 0, max: 40, noNaN: true })

const live = (puzzle: typeof gear, answer: Answer) => {
  const part = answerToPart(puzzle, answer)
  const plan = borePlan(puzzle.problem.reference, 'bore')
  const need = { offset: 0.05, ...(puzzle === wall && { wall: 3.6 }) }
  const shape = boreShapeFor(part, 'bore', plan.body, need)
  return { part, plan, shape, read: (made: Partial<BoreMade>, phase: number, view: 'place' | 'lean' = 'place') => readBoreLive(part, 'bore', { ...usualBore(part, 'bore'), ...made }, view, shape, phase) }
}

describe('the live bore', () => {
  const held: [string, typeof gear, Answer][] = [
    ['a housing', gear, position(0.1, 'ABC')], ['a housing at MMC', gear, position(0.1, 'ABC', 'M')],
    ['a nozzle', wall, position(0.6, 'A')], ['a nozzle at LMC', wall, position(0.6, 'A', 'L')],
  ]
  // The picture may never show an axis outside the zone that the drawing keeps it in.
  it.each(held)('keeps its axis inside the zone, however it is made: %s', async (_name, puzzle, answer) => {
    const { part, read } = live(puzzle, answer)
    const [pattern] = part.features.filter((f) => f.id === 'bore')
    if (pattern?.kind !== 'cylinders') throw new Error('No bore')
    const { min, max } = pattern.size
    await fc.assert(fc.property(fc.double({ min, max, noNaN: true }), share, share, phases, (size, reach, lean, phase) => {
      const { zone, look: { pose: { part: { hole } } } } = read({ size, reach, lean }, phase)
      if (!zone) throw new Error('A bore that is held has a zone')
      for (const [x, y] of [hole.top, hole.bottom]) expect(Math.hypot(x - zone.at[0], y - zone.at[1])).toBeLessThanOrEqual(zone.radius + 1e-6)
    }), { numRuns: 200, seed: 6 })
  })

  it('stays put when the datums hold it, and wanders along a side that nothing stops', () => {
    const centers = (letters: string) => [0, 1, 2, 3, 4].map((phase) => live(gear, position(0.1, letters)).read({ reach: 0 }, phase).zone?.at ?? [NaN, NaN])
    const spread = (list: readonly (readonly number[])[], way: number) => Math.max(...list.map((p) => p[way] ?? NaN)) - Math.min(...list.map((p) => p[way] ?? NaN))
    const [all, two] = [centers('ABC'), centers('AB')]
    expect([spread(all, 0), spread(all, 1)]).toEqual([0, 0])
    expect(Math.min(spread(two, 0), spread(two, 1))).toBe(0)
    expect(Math.max(spread(two, 0), spread(two, 1))).toBeGreaterThan(2)
  })

  it('has no zone before there is a frame', () => { expect(live(gear, {}).read({}, 1).zone).toBeUndefined() })

  it('lets every size on the drawing be tried', () => {
    for (const puzzle of [gear, wall]) {
      const { part, plan } = live(puzzle, {})
      const act = boreAct(puzzle)
      const labels = act.views.flatMap(({ id }) => boreSliders(id as never, part, 'bore', usualBore(part, 'bore'), plan, true).map((s) => s.label))
      expect(new Set(labels)).toEqual(new Set(puzzle === gear
        ? ['Bore size', 'Bore position', 'Bore lean', 'Face A', 'Thickness', 'Side B', 'Side C', 'Outline']
        : ['Bore size', 'Bore position', 'Bore lean', 'Boss size', 'Boss height', 'Flange size', 'Flange position', 'Shoulder B', 'Flange thickness']))
      for (const { id } of act.views) expect(act.desk(part, id, {}, false).sliders.length).toBeGreaterThan(0)
    }
  })
})

describe('what the bench says about a bore', () => {
  const heads = (puzzle: typeof gear, answer: Answer, size: number) => {
    const { part, plan } = live(puzzle, answer)
    return boreNotes(part, 'bore', size, plan).map((n) => n.head)
  }
  it.each<[string, typeof gear, Answer, string]>([
    ['nothing on it yet', gear, {}, 'Loose bore'],
    ['no datum', gear, position(0.1, ''), 'Held to nothing'],
    ['only the face', gear, position(0.1, 'A'), 'Zone not placed'],
    ['one side short', gear, position(0.1, 'AB'), 'Can slide along B'],
    ['the other side short', gear, position(0.1, 'AC'), 'Can slide along C'],
    ['all three', gear, position(0.1, 'ABC'), 'Held in place'],
    ['square but not placed', gear, { perpendicularity: { value: 0.1, datums: [{ letter: 'A' }] } }, 'Square, not placed'],
    ['only the shoulder', wall, position(0.6, 'B'), 'Zone not placed'],
  ])('names what is wrong or right: %s', (_name, puzzle, answer, head) => { expect(heads(puzzle, answer, puzzle === gear ? 20 : 14.1)).toContain(head) })

  it('gives the boundary that the wall is measured from', () => {
    // 14.2 plus 0.6 at LMC. At MMC a larger bore earns 0.2 more.
    expect(heads(wall, position(0.6, 'A', 'L'), 14.2)).toContain('Never past ⌀14.8')
    expect(heads(wall, position(0.6, 'A', 'M'), 14.2)).toContain('Never past ⌀15')
  })
})

const releases: [string, typeof gear, Answer, string][] = [
  ['a gear center held', gear, position(0.1, 'ABC'), 'solved'], ['a gear center at MMC', gear, position(0.1, 'ABC', 'M'), 'jams'],
  ['a tight gear center', gear, position(0.05, 'ABC'), 'wasteful'],
  ['a wall at LMC', wall, position(0.6, 'A', 'L'), 'solved'], ['a wall at MMC', wall, position(0.6, 'A', 'M'), 'jams'],
  ['a wall with a fixed zone', wall, position(0.6, 'A'), 'wasteful'],
]

describe.each(releases)('the release of %s', (_name, puzzle, answer, outcome) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = boreAct(puzzle).film(drawing, verdict)
  if (!film) throw new Error('Nothing to show')
  const scene = film.sceneAt(0, false, false)
  if (scene.kind !== 'bore' || scene.mode !== 'release') throw new Error('Not a bore')
  const { timeline } = scene
  const poses: BorePose[] = Array.from({ length: 801 }, (_, i) => timeline.poseAt((i / 800) * timeline.duration))
  const housing = puzzle === gear

  it('is judged as its puzzle says', () => { expect(verdict.outcome).toBe(outcome) })

  it('has one named stop for each step and ends on the last', () => {
    expect(timeline.stops.map((s) => s.step.kind)).toEqual(releaseSteps(drawing, 'bore', verdict).map((s) => s.kind))
    expect(timeline.stops.at(-1)?.at).toBe(timeline.duration)
    expect(new Set(timeline.stops.map((s) => s.label)).size).toBe(timeline.stops.length)
  })

  it('counts movements down and never back up', () => {
    const left = poses.map((p) => p.left)
    expect(left[0]).toBe(6)
    expect(left.at(-1)).toBe(housing ? 0 : 1)
    left.forEach((n, i) => { expect(n).toBeLessThanOrEqual(left[i - 1] ?? 6) })
  })

  it('checks the bore only once the part is home', () => {
    for (const { check, part, fixture } of poses) {
      if (check < 0.9) continue
      expect(part.aside).toBe(0)
      expect(part.slide.every((d) => Math.abs(d) < 1e-9)).toBe(true)
      if (housing) expect(part.lift).toBeCloseTo(BORE_HEIGHTS.base, 6)
      else expect([fixture.open, fixture.aside]).toEqual([0, 0])
    }
    expect(poses.some((p) => p.check > 0.9)).toBe(true)
  })

  it('shows red only when it is past its limit', () => {
    expect(Math.max(...poses.map((p) => p.clash))).toBe(outcome === 'jams' ? 1 : 0)
  })

  it('changes one part for another only while it is out of sight', () => {
    poses.slice(1).forEach((pose, i) => { if (pose.part.hole !== poses[i]?.part.hole) expect(Math.abs(pose.part.aside)).toBeGreaterThan(0.9) })
    expect(poses.some((p) => p.part.hole !== poses[0]?.part.hole)).toBe(outcome === 'wasteful')
  })

  it('moves smoothly while the part is in view', () => {
    poses.slice(1).forEach((pose, i) => {
      const before = poses[i]
      if (!before || Math.abs(pose.part.aside) > 0.9) return
      expect(Math.abs(pose.part.lift - before.part.lift)).toBeLessThan(2.5)
      for (const way of [0, 1] as const) expect(Math.abs(pose.part.slide[way] - before.part.slide[way])).toBeLessThan(2.5)
    })
  })

  it('has words for the note and for every step, with no gaps in them', () => {
    const plan = borePlan(puzzle.problem.reference, 'bore')
    const note = boreVerdict(verdict, puzzle.names)
    for (const words of [note.title, ...note.lines, ...timeline.stops.map((s) => boreStepWords(s.step, puzzle.names, plan))]) {
      expect(words.length).toBeGreaterThan(5)
      expect(words).not.toMatch(/undefined|NaN|\s\s/)
    }
    expect(note.title).toMatch({ solved: /^They all work$/, jams: /^Fails by 0\.\d/, wasteful: /^Good, but wasteful$/ }[outcome] as RegExp)
  })
})
