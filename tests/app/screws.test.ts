import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { screwPlan, screwsAct, screwShapeFor, screwSliders, usualScrews } from '../../src/app/acts/screws'
import { mostOff, readScrewLive, type ScrewMade, zoneSpan } from '../../src/app/acts/screws-live'
import { screwNotes, screwStepWords, screwVerdict } from '../../src/app/acts/screws-words'
import { controlsOn, createJudge, firstSegment, releaseSteps } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import type { ScrewPose } from '../../src/stage/screw-film'
import { SCREW } from '../../src/stage/screw-shape'

/** No puzzle has screws like these any more, but two pages of the handbook do. */
const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../fixtures/tapped-base.yaml'), 'utf8'))
const cover = puzzle.problem.parts.find((p) => p.id === 'cover')
const plan = screwPlan(puzzle.problem.reference, 'threads', cover)

const position = (value: number, letters = 'ABC', projected?: number, count: number | undefined = 4): Answer =>
  ({ ...(count && { count }), position: { value, datums: [...letters].map((letter) => ({ letter })), ...(projected !== undefined && { projected }) } })
const live = (answer: Answer) => {
  const part = answerToPart(puzzle, answer)
  const shape = screwShapeFor(part, 'threads', plan)
  return { part, shape, read: (made: Partial<ScrewMade>, phase: number) => readScrewLive(part, 'threads', { ...usualScrews(part, 'threads'), ...made }, 'screws', shape, plan.opening, phase) }
}
const share = fc.double({ min: 0, max: 1, noNaN: true })
const phases = fc.double({ min: 0, max: 40, noNaN: true })

describe('the live screws', () => {
  it('reads the least that a hole in the cover leaves open, at the thickest cover', () => {
    expect(plan.opening).toBeCloseTo(8.3, 9)
    expect(plan.body).toMatchObject({ cover: 12, depth: 16 })
  })

  // The picture may never show an axis outside the zone that the drawing keeps it in.
  it.each([['inside the base', position(0.3)], ['standing on it', position(0.3, 'ABC', 12)], ['shorter than the cover', position(0.3, 'ABC', 5)]])('keeps every axis in its zone, %s', async (_name, answer) => {
    const { read } = live(answer)
    await fc.assert(fc.property(share, share, phases, (reach, lean, phase) => {
      const { axes, zone } = read({ reach, lean }, phase)
      if (!zone) throw new Error('Threads that are held have zones')
      axes.forEach(({ at, lean: way }, i) => {
        const [x, y] = zone.at[i] ?? [NaN, NaN]
        for (const z of [zone.from, zone.to]) expect(Math.hypot(at[0] + way[0] * z - x, at[1] + way[1] * z - y)).toBeLessThanOrEqual(zone.radius + 1e-6)
      })
    }), { numRuns: 200, seed: 10 })
  })

  it('never shows a screw further off than its tag says', async () => {
    const answer = position(0.3)
    const { part, shape, read } = live(answer)
    const [control] = controlsOn(part, 'threads')
    if (!control) throw new Error('No frame')
    const most = mostOff(firstSegment(control), plan.body.depth, plan.body.cover) * shape.factor
    await fc.assert(fc.property(share, share, phases, (reach, lean, phase) => {
      read({ reach, lean }, phase).axes.forEach(({ at, lean: way }, i) => {
        const [x, y] = shape.centers[i] ?? [NaN, NaN]
        expect(Math.hypot(at[0] + way[0] * plan.body.cover - x, at[1] + way[1] * plan.body.cover - y)).toBeLessThanOrEqual(most + 1e-6)
      })
    }), { numRuns: 200, seed: 11 })
  })

  it('puts the zone where the drawing says', () => {
    const span = (answer: Answer) => { const { zone } = live(answer).read({}, 0); return zone && [zone.from, zone.to] }
    expect(span(position(0.3))).toEqual([-16, 0])
    expect(span(position(0.3, 'ABC', 12))).toEqual([0, 12])
    expect(span({})).toBeUndefined()
    expect(zoneSpan(undefined, 16)).toEqual([-16, 0])
  })

  it('lets every size on the drawing be tried', () => {
    const { part } = live({})
    const act = screwsAct(puzzle)
    const labels = act.views.flatMap(({ id }) => screwSliders(id as never, part, 'threads', usualScrews(part, 'threads'), plan, true).map((s) => s.label))
    expect(new Set(labels)).toEqual(new Set(['Thread position', 'Thread lean', 'Face A', 'Thickness', 'Side B', 'Side C', 'Outline']))
    for (const { id } of act.views) expect(act.desk(part, id, {}, false).sliders.length).toBeGreaterThan(0)
  })
})

describe('what the bench says about screws', () => {
  const heads = (answer: Answer) => screwNotes(live(answer).part, 'threads', plan).map((n) => n.head)
  it.each<[string, Answer, string]>([
    ['nothing on it yet', {}, 'Loose threads'],
    ['no count', position(0.3, 'ABC', 12, 0), 'Only 1 of 4 held'],
    ['a count too many', position(0.3, 'ABC', 12, 6), 'Too many threads'],
    ['no datum', position(0.3, '', 12), 'Held to nothing'],
    ['only the face', position(0.3, 'A', 12), 'Zones not placed'],
    ['one side short', position(0.3, 'AB', 12), 'Can slide along B'],
    // H = F + T1 + T2 (1 + 2P/D): half of 0.3, times 1 + 2 × 12 / 16.
    ['a zone inside the base', position(0.3), 'Up to 0.375 off on top'],
    ['a zone through the cover', position(0.3, 'ABC', 12), 'Up to 0.15 off on top'],
    ['a zone short of its top', position(0.3, 'ABC', 10), 'Up to 0.21 off on top'],
  ])('names what is wrong or right: %s', (_name, answer, head) => { expect(heads(answer)).toContain(head) })
})

const releases: [string, Answer, string][] = [
  ['a zone that stands in the cover', position(0.3, 'ABC', 12), 'solved'],
  ['a zone inside the base', position(0.3), 'jams'],
  ['a tight zone inside the base', position(0.12), 'wasteful'],
]

describe.each(releases)('the release of %s', (_name, answer, outcome) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = screwsAct(puzzle).film(drawing, verdict)
  const scene = film?.sceneAt(0, false, false)
  if (scene?.kind !== 'screws' || scene.mode !== 'release') throw new Error('Not screws')
  const { timeline } = scene
  const poses: ScrewPose[] = Array.from({ length: 801 }, (_, i) => timeline.poseAt((i / 800) * timeline.duration))
  const last = poses.at(-1)
  if (!last) throw new Error('No poses')

  it('is judged as its puzzle says', () => { expect(verdict.outcome).toBe(outcome) })

  it('has one named stop for each step and ends on the last', () => {
    expect(timeline.stops.map((s) => s.step.kind)).toEqual(releaseSteps(drawing, 'threads', verdict).map((s) => s.kind))
    expect(timeline.stops.at(-1)?.at).toBe(timeline.duration)
    expect(new Set(timeline.stops.map((s) => s.label)).size).toBe(timeline.stops.length)
  })

  it('drives the screws home only if they go in', () => {
    const lowest = Math.min(...poses.map((p) => p.screws.lift))
    if (outcome === 'jams') expect(lowest).toBeGreaterThanOrEqual(SCREW.end + plan.body.cover - 1e-9)
    else expect(lowest).toBeCloseTo(0, 6)
    expect(Math.max(...poses.map((p) => p.clash))).toBe(outcome === 'jams' ? 1 : 0)
  })

  it('never moves the cover while a screw is in it', () => {
    poses.slice(1).forEach((pose, i) => {
      const before = poses[i]
      if (!before || pose.screws.lift > SCREW.end + plan.body.cover) return
      expect([pose.cover.lift, pose.cover.aside, pose.base.aside, pose.base.lift]).toEqual([0, 0, 0, 0])
    })
  })

  it('changes one base for another only while it is out of sight', () => {
    poses.slice(1).forEach((pose, i) => { if (pose.base.axes !== poses[i]?.base.axes) expect(Math.abs(pose.base.aside)).toBeGreaterThan(0.9) })
    expect(poses.some((p) => p.base.axes !== poses[0]?.base.axes)).toBe(outcome === 'wasteful')
  })

  it('has words for the note and for every step, with no gaps in them', () => {
    const note = screwVerdict(verdict, drawing, 'threads', puzzle.names, plan)
    for (const words of [note.title, ...note.lines, ...timeline.stops.map((s) => screwStepWords(s.step, puzzle.names, plan))]) {
      expect(words.length).toBeGreaterThan(5)
      expect(words).not.toMatch(/undefined|NaN|\s\s/)
    }
    expect(note.title).toMatch({ solved: /^They all fit$/, jams: /^Fails by 0\.45$/, wasteful: /^Fits, but wasteful$/ }[outcome] as RegExp)
  })
})
