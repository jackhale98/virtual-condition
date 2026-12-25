import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { lowerAct, lowerPlan, lowerShapeFor, lowerSliders, usualLower } from '../../src/app/acts/lower'
import { lowerDirector } from '../../src/app/acts/lower-bench'
import { type LowerMade, type LowerView, OVER, readLower } from '../../src/app/acts/lower-live'
import { lowerNotes, lowerStepWords, lowerVerdict } from '../../src/app/acts/lower-words'
import { mostOff } from '../../src/app/acts/screws-live'
import { exampleFor } from '../../src/app/acts/example'
import { pages } from '../../src/app/handbook'
import { entries } from '../../src/app/puzzles'
import { controlsOn, createJudge, firstSegment, releaseSteps } from '../../src/engine'
import { isKit } from '../../src/parts/machines'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import type { LowerPose } from '../../src/stage/lower-film'
import { carried } from '../../src/stage/lower-shape'
import { axisAt } from '../../src/stage/screw-shape'

const puzzle = entries.find((e) => e.puzzle.id === 'p10-vessel-head')?.puzzle
if (!puzzle?.machine || !isKit(puzzle.machine)) throw new Error('No vessel')
const { problem, names, machine } = puzzle
const need = problem.requirements.find((r) => r.type === 'seats-in')
const head = problem.parts.find((p) => p.id === 'head')
if (!need || !head) throw new Error('Nothing to lower')
const plan = lowerPlan(problem.reference, 'threads', head, need.studs, machine)

const position = (value: number, letters = 'ABC', projected: number | undefined = 240, count: number | undefined = 12): Answer =>
  ({ ...(count && { count }), position: { value, datums: [...letters].map((letter) => ({ letter })), ...(projected && { projected }) } })
const live = (answer: Answer) => {
  const part = answerToPart(puzzle, answer)
  const shape = lowerShapeFor(part, plan)
  return { part, shape, read: (view: LowerView, made: Partial<LowerMade>, phase = 0) => readLower(part, 'threads', { ...usualLower(part, plan), ...made }, view, plan, shape, phase) }
}
const share = fc.double({ min: 0, max: 1, noNaN: true })
const phases = fc.double({ min: 0, max: 40, noNaN: true })
const heights = fc.integer({ min: 0, max: 240 + OVER })
/** Turning is drawn larger than it is as well, so a hole is a hair further out than it should be. */
const HAIR = 0.02

describe('the live studs', () => {
  it('reads the least that a hole in the head leaves open, and how far the studs stand out', () => {
    expect(plan.opening).toBeCloseTo(66, 9)
    expect(plan.lowered).toMatchObject({ stands: 240, stud: 64, depth: 120, through: 160 })
    expect(plan.lowered.lip).toMatchObject({ high: 30, play: expect.closeTo(0.2, 9) as number })
  })

  // The picture may never show an axis outside the zone that the drawing keeps it in.
  it.each([['inside the flange', position(2, 'ABC', 0)], ['as high as the studs', position(2)], ['lower than their tips', position(2, 'ABC', 160)]])('keeps every axis in its zone, %s', async (_name, answer) => {
    const { read } = live(answer)
    await fc.assert(fc.property(share, share, phases, (reach, lean, phase) => {
      const { studs, zone } = read('studs', { reach, lean }, phase)
      if (!zone) throw new Error('Threads that are held have zones')
      studs.forEach((axis, i) => {
        const [x, y] = zone.at[i] ?? [NaN, NaN]
        for (const z of [zone.from, zone.to]) { const [ax, ay] = axisAt(axis, z); expect(Math.hypot(ax - x, ay - y)).toBeLessThanOrEqual(zone.radius + 1e-6) }
      })
    }), { numRuns: 150, seed: 60 })
  })

  it('never shows a tip further off than its tag says', async () => {
    const answer = position(2, 'ABC', 0)
    const { part, shape, read } = live(answer)
    const [control] = controlsOn(part, 'threads')
    if (!control) throw new Error('No frame')
    const most = mostOff(firstSegment(control), 120, 240) * shape.by
    expect(most / shape.by).toBeCloseTo(5, 9)
    await fc.assert(fc.property(share, share, phases, (reach, lean, phase) => {
      read('studs', { reach, lean }, phase).studs.forEach((axis, i) => {
        const [[x, y], [hx, hy]] = [axisAt(axis, shape.height(240)), shape.homes[i] ?? [NaN, NaN]]
        expect(Math.hypot(x - hx, y - hy)).toBeLessThanOrEqual(most + 1e-6)
      })
    }), { numRuns: 150, seed: 61 })
  })

  // What the judge accepts may never look as if it does not fit, at any height.
  it('shows no stud outside its ring on a drawing that is right', async () => {
    const { shape, read } = live(position(2))
    await fc.assert(fc.property(share, share, heights, phases, (reach, lean, up, phase) => {
      const { studs, ghost, level, over } = read('studs', { reach, lean, head: up }, phase)
      if (!ghost || !over) throw new Error('No head')
      expect(over.misses).toBeLessThanOrEqual(1e-6)
      if (up <= 240) studs.forEach((axis, i) => {
        const at = carried(shape.homes[i] ?? [NaN, NaN], ghost)
        for (const z of [shape.height(up), shape.height(level)]) { const [x, y] = axisAt(axis, z); expect(Math.hypot(x - at[0], y - at[1]) + axis.radius).toBeLessThanOrEqual(ghost.ring + HAIR) }
      })
    }), { numRuns: 150, seed: 62 })
  })

  it('lets a hanging head follow the studs, and a seated one no more than its lip does', () => {
    const { shape, read } = live(position(2, 'ADC'))
    const off = (up: number) => read('lowering', { out: 1, head: up }).over
    expect(off(200)).toMatchObject({ by: expect.closeTo(1.5, 5) as number, misses: expect.closeTo(-1, 5) as number })
    expect(off(31)?.by).toBeCloseTo(1.5, 5)
    expect(off(30)).toMatchObject({ by: expect.closeTo(0.1, 5) as number, misses: expect.closeTo(0.4, 5) as number })
    expect(read('outside', { out: 1 }).studs[0]?.at[0]).not.toBeCloseTo(shape.homes[0]?.[0] ?? 0, 1)
    // Measured from the bore, they stay where they are.
    live(position(2)).read('outside', { out: 1 }).studs.forEach((s, i) => { expect(Math.hypot(s.at[0] - (shape.homes[i]?.[0] ?? 0), s.at[1] - (shape.homes[i]?.[1] ?? 0))).toBeLessThan(1e-9) })
  })

  it('lets every size on the drawing be tried', () => {
    const { part } = live({})
    const act = lowerAct(puzzle)
    const labels = act.views.flatMap(({ id }) => lowerSliders(id as LowerView, part, usualLower(part, plan), plan, true).map((s) => s.label))
    expect(new Set(labels)).toEqual(new Set(['Position', 'Lean', 'Head', 'Outside D', 'Outside size', 'Bore B', 'Bore lean', 'Index C', 'Index size', 'Face A', 'Thickness']))
    for (const { id } of act.views) expect(act.desk(part, id, {}, false).sliders.length).toBeGreaterThan(1)
  })
})

describe('what the bench says about studs', () => {
  const heads = (answer: Answer, view: LowerView = 'studs') => lowerNotes(live(answer).part, 'threads', plan, view).map((n) => n.head)
  it.each<[string, Answer, string]>([
    ['nothing on it yet', {}, 'Loose threads'],
    ['no count', position(2, 'ABC', 240, 0), 'Only 1 of 12 held'],
    ['a count too many', position(2, 'ABC', 240, 14), 'Too many threads'],
    ['no datum', position(2, ''), 'Held to nothing'],
    ['only the face', position(2, 'A'), 'Zones not placed'],
    ['nothing against turning', position(2, 'AB'), 'Free to turn'],
    // Across a zone 120 deep, and on for 240 more: half of 2, times 1 + 2 × 240 / 120.
    ['a zone inside the flange', position(2, 'ABC', 0), 'Up to 5 off at the tip'],
    ['a zone as high as the head is thick', position(2, 'ABC', 160), 'Up to 2 off at the tip'],
    ['a zone as high as the studs', position(2), 'Up to 1 off at the tip'],
  ])('names what is wrong or right: %s', (_name, answer, words) => { expect(heads(answer)).toContain(words) })

  it('says whether the studs go where the outside goes', () => {
    expect(heads(position(2, 'ADC'), 'outside')).toContain('The studs go with it')
    expect(heads(position(2), 'outside')).toContain('The studs stay')
    expect(heads({}, 'outside')).toHaveLength(1)
  })
})

const releases: [string, Answer, string, string][] = [
  ['a zone as high as the studs', position(2), 'solved', 'The head is on'],
  ['a zone inside the flange', position(2, 'ABC', 0), 'jams', 'It hangs on the studs'],
  ['a zone as high as the head is thick', position(2, 'ABC', 160), 'jams', 'It hangs on the studs'],
  ['studs measured from the outside', position(2, 'ADC'), 'jams', 'It doesn’t reach its seat'],
  ['a zone that is tighter than it has to be', position(1), 'wasteful', 'Works, but wasteful'],
]

describe.each(releases)('the release of %s', (_name, answer, outcome, title) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(problem)(drawing)
  const film = lowerAct(puzzle).film(drawing, verdict)
  const scene = film?.sceneAt(0, false, false)
  if (scene?.kind !== 'lower' || scene.mode !== 'release') throw new Error('Not a head')
  const { timeline, shape } = scene
  const times = Array.from({ length: 1601 }, (_, i) => (i / 1600) * timeline.duration)
  const poses: LowerPose[] = times.map((t) => timeline.poseAt(t))
  const last = poses.at(-1)
  if (!last) throw new Error('No poses')
  const tips = shape.height(240)
  const home = (p: LowerPose) => Math.abs(p.head.aside) < 1e-9 && Math.abs(p.machine.aside) < 1e-9 && Math.abs(p.vessel.aside) < 1e-9 && p.vessel.lift === 0
  /** How far the worst stud is outside its hole, as drawn. */
  const past = (p: LowerPose) => Math.max(...p.vessel.studs.map((axis, i) => {
    const hole = p.head.holes[i]
    if (!hole) return NaN
    const at = carried(hole.bottom, p.head)
    return Math.max(...[Math.max(0, p.head.lift), Math.min(tips, p.head.lift + shape.height(160))].map((z) => { const [x, y] = axisAt(axis, z); return Math.hypot(x - at[0], y - at[1]) + axis.radius - hole.radius }))
  }))

  it('is judged as its puzzle says', () => { expect(verdict.outcome).toBe(outcome) })

  it('has one named stop for each step and ends on the last', () => {
    expect(timeline.stops.map((s) => s.step.kind)).toEqual(releaseSteps(drawing, 'threads', verdict).map((s) => s.kind))
    expect(timeline.stops.at(-1)?.at).toBe(timeline.duration)
    expect(new Set(timeline.stops.map((s) => s.label)).size).toBe(timeline.stops.length)
  })

  it('lowers the head no further than it can go', () => {
    const lowest = Math.min(...poses.map((p) => p.head.lift))
    expect(lowest).toBeCloseTo(title === 'It hangs on the studs' ? tips : title === 'It doesn’t reach its seat' ? shape.height(30) : 0, 3)
    expect(Math.max(...poses.map((p) => p.clash))).toBe(outcome === 'jams' ? 1 : 0)
  })

  it('never lets a stud through the metal of the head, or the lip through the vessel', () => {
    for (const p of poses.filter(home)) {
      if (p.head.lift < tips - 1e-6) expect(past(p)).toBeLessThan(0.12)
      if (p.head.lift < shape.height(30) - 1e-6) expect(Math.hypot(...p.head.slid) + shape.lip).toBeLessThan(shape.bore + 1e-6)
    }
  })

  it('moves the head smoothly, and brings it in above the studs', () => {
    poses.slice(1).forEach((p, i) => {
      const before = poses[i]
      if (!before || p.vessel.studs !== before.vessel.studs) return
      expect(Math.hypot(p.head.slid[0] - before.head.slid[0], p.head.slid[1] - before.head.slid[1])).toBeLessThan(0.9)
      if (Math.abs(p.head.aside + p.machine.aside - p.vessel.aside) > 1e-6 && Math.abs(p.machine.aside) < 1) expect(p.head.lift).toBeGreaterThan(tips)
    })
  })

  it('changes one vessel for another only while it is out of sight', () => {
    poses.slice(1).forEach((p, i) => { if (p.vessel.studs !== poses[i]?.vessel.studs) expect(Math.abs(p.vessel.aside)).toBeGreaterThan(0.9) })
    expect(poses.some((p) => p.vessel.studs !== poses[0]?.vessel.studs)).toBe(outcome === 'wasteful')
  })

  it('shows in the lens what is happening on the bench', () => {
    const at = (kind: string) => { const stop = timeline.stops.find((s) => s.step.kind === kind); if (!stop) throw new Error(`No ${kind}`); return { ...scene, time: stop.at } }
    const { spots, lens } = lowerDirector.moment(at('section'), 0)
    if (title === 'It doesn’t reach its seat') {
      expect(spots?.[0]?.name).toBe('Lip')
      expect(lens(0)).toMatchObject({ bad: true, caption: 'lip 1.2 past the edge' })
    } else {
      expect(spots).toBeUndefined()
      const seen = scene.plan.body.centers.map((_, i) => lens(i))
      expect(seen.some((s) => s?.bad)).toBe(outcome === 'jams')
      // The largest overlap is what the note says that it misses by.
      if (outcome === 'jams') expect(seen.map((s) => s?.caption)).toContain(`overlap ${String(Number((-(verdict.margin ?? 0)).toFixed(2)))}`)
      else for (const s of seen) expect(s?.caption).toMatch(/to spare$|^just touches$/)
    }
  })

  it('has words for the note and for every step, with no gaps in them', () => {
    const note = lowerVerdict(verdict, drawing, 'threads', names, plan)
    for (const words of [note.title, ...note.lines, ...timeline.stops.map((s) => lowerStepWords(s.step, names, plan))]) {
      expect(words.length).toBeGreaterThan(5)
      expect(words).not.toMatch(/undefined|NaN|\s\s/)
    }
    expect(note.title).toBe(title)
    // The red part of the picture is the lip on the edge there, which is not what the judge measures.
    const cut = timeline.stops.map((s) => s.step).find((s) => s.kind === 'section')
    const said = [cut ? lowerStepWords(cut, names, plan) : '', ...note.lines].join(' ')
    if (title === 'It doesn’t reach its seat') {
      expect(said.match(/2\.8 larger/g)).toHaveLength(2)
      expect(said).not.toMatch(/overlap|misses by/)
    } else if (outcome === 'jams') expect(said).toMatch(/The overlap is .* It misses by /)
  })
})

describe('the page about going on in steps', () => {
  const page = pages.find((p) => p.page.id === 'going-on-in-steps')?.page
  if (!page || !('lowered' in page.example)) throw new Error('No page')
  const { lowered: { stands, lip } } = page.example
  const example = exampleFor(page)
  const at = (value: number) => {
    const { words, scene } = example.show(value, undefined)
    if (scene.kind !== 'lower') throw new Error('Not a head')
    return { words, lens: lowerDirector.moment(scene, 0).lens(0) }
  }

  it('starts where the cover still goes on, and stops that as soon as its lip is in', () => {
    expect(at(stands + 10)).toMatchObject({ words: expect.stringContaining('above') as string, lens: { bad: false } })
    for (const up of [stands, example.start.value, lip + 2]) expect(at(up)).toMatchObject({ words: expect.stringContaining('They all go through') as string, lens: { bad: false, caption: 'goes through' } })
    for (const up of [lip, 0]) expect(at(up)).toMatchObject({ words: expect.stringContaining('0.2 outside') as string, lens: { bad: true, caption: 'out by 0.2' } })
  })
})
