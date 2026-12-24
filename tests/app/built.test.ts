import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { builtAct, builtPlan } from '../../src/app/acts/built'
import { builtDirector } from '../../src/app/acts/built-bench'
import { type BuiltMade, builtShapeFor, type BuiltView, readBuiltLive, usualBuilt } from '../../src/app/acts/built-live'
import { builtNotes, builtVerdict } from '../../src/app/acts/built-words'
import type { BuiltScene } from '../../src/app/acts/types'
import { createJudge, inspect, releaseSteps } from '../../src/engine'
import { isKit } from '../../src/parts/machines'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import type { BuiltPose } from '../../src/stage/built-film'
import { BUILT_HEIGHTS } from '../../src/stage/built-shape'
import { GEARS_AWAY } from '../../src/stage/machines/gear-pair'

const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p07-robot-wrist/puzzle.yaml'), 'utf8'))
const gears = puzzle.machine && !isKit(puzzle.machine) && puzzle.machine.use === 'gear-pair' ? puzzle.machine : undefined
const plan = builtPlan(puzzle.problem.reference, 'output', gears)
const act = builtAct(puzzle)
const position = (value: number, letters: string, modifier?: 'M' | 'L'): Answer =>
  ({ position: { value, datums: [...letters].map((letter) => ({ letter })), ...(modifier && { modifier }) } })
const share = fc.double({ min: 0, max: 1, noNaN: true })
const phases = fc.double({ min: 0, max: 40, noNaN: true })

const live = (answer: Answer) => {
  const part = answerToPart(puzzle, answer)
  const shape = builtShapeFor(part, 'output', plan)
  return { part, shape, read: (made: Partial<BuiltMade>, phase: number, view: BuiltView = 'place') => readBuiltLive(part, 'output', { ...usualBuilt(part, 'output', plan), ...made }, view, plan, shape, phase) }
}

describe('the live housing', () => {
  // The picture may never show a housing that inspection would reject, or an axis outside the zone around it.
  it.each([['ABC'], ['ADB'], ['ADC'], ['DAB'], ['DB']])('is always one that the drawing allows, with the axis in its zone: %s', async (letters) => {
    const { part, shape, read } = live(position(0.08, letters))
    const size = fc.double({ min: 26, max: 26.02, noNaN: true })
    await fc.assert(fc.property(size, size, share, share, share, share, phases, (own, first, reach, lean, off, tilt, phase) => {
      const { state, first: datum, zone, look: { pose: { part: { holes } } } } = read({ size: own, first, reach, lean, off, tilt }, phase)
      if (!datum || !zone) throw new Error('Both bores are held')
      expect(inspect(part, 'output', { kind: 'cylinders', cylinders: [state], others: { input: datum } })).toBe(true)
      const hole = holes[1]
      if (!hole) throw new Error('No bore')
      for (const [end, sign] of [[hole.top, 0.5], [hole.bottom, -0.5]] as const) {
        expect(Math.hypot(end[0] - zone.at[0] - sign * zone.lean[0], end[1] - zone.at[1] - sign * zone.lean[1])).toBeLessThanOrEqual(zone.radius + 1e-6)
      }
      expect(shape.factor).toBe(50)
    }), { numRuns: 120, seed: 4 })
  })

  it('takes the zone along with bore D only where the frame names it', () => {
    const moved = (letters: string) => {
      const [here, there] = [0, 1].map((off) => live(position(0.08, letters)).read({ off, tilt: 0 }, 0).zone?.at ?? [NaN, NaN])
      return Math.hypot((there?.[0] ?? 0) - (here?.[0] ?? 0), (there?.[1] ?? 0) - (here?.[1] ?? 0))
    }
    expect(moved('ABC')).toBeCloseTo(0, 9)
    // 0.1 off, drawn 50 times larger.
    for (const letters of ['ADB', 'DAB']) expect(moved(letters)).toBeCloseTo(5, 6)
  })

  it('leans the zone with bore D when D comes first, and keeps it upright when A does', () => {
    const lean = (letters: string) => Math.hypot(...(live(position(0.08, letters)).read({ tilt: 1 }, 0).zone?.lean ?? [NaN]))
    expect(lean('ADB')).toBeCloseTo(0, 9)
    expect(lean('DAB')).toBeCloseTo(1, 6)
  })

  it('swings around bore D when nothing stops the turning, and stays as far from it', () => {
    for (const letters of ['AD', 'D']) {
      const seen = [0, 1, 2, 3, 4].map((phase) => live(position(0.08, letters)).read({ reach: 0, off: 0, tilt: 0 }, phase))
      const [x, y] = seen[0]?.look.shape.centers[0] ?? [0, 0]
      const at = seen.map(({ zone }) => zone?.at ?? [NaN, NaN])
      for (const [px, py] of at) expect(Math.hypot(px - x, py - y)).toBeCloseTo(40, 6)
      expect(Math.max(...at.map(([, py]) => py)) - Math.min(...at.map(([, py]) => py))).toBeGreaterThan(2)
      expect(seen.every((s) => s.free)).toBe(true)
    }
  })

  it('stands on whatever the frame names, and on nothing else', () => {
    const on = (letters: string) => { const { pin, stops } = live(position(0.08, letters)).read({}, 0).look.pose; return [pin > 0 && 'D', stops.long !== undefined && 'B', stops.end !== undefined && 'C'].filter(Boolean).join('') }
    expect(['ABC', 'ADB', 'ADC', 'AD', 'A', 'DAB'].map(on)).toEqual(['BC', 'DB', 'DC', 'D', '', 'DB'])
  })

  it('shows no zone that the game cannot be sure of', () => {
    expect(live(position(0.08, 'ABD')).read({}, 0).zone).toBeUndefined()
    expect(live({}).read({}, 0).zone).toBeUndefined()
  })

  it('has a rule for everything that the drawing lets differ', () => {
    const part = answerToPart(puzzle, {})
    const labels = act.views.flatMap(({ id }) => act.desk(part, id, {}, true).sliders.map((s) => s.label))
    expect(new Set(labels)).toEqual(new Set(['Bore size', 'Bore position', 'Bore lean', 'Bore D size', 'Bore D position', 'Bore D lean', 'Face A', 'Thickness', 'Side B', 'Side C', 'Outline']))
  })

  it('opens the view of the bore that a locked frame is on', () => {
    expect(['input', 'long-stop', 'face', 'edge'].map((on) => act.viewOf(on === 'face' ? 'flatness' : on === 'edge' ? 'profile-of-a-surface' : 'perpendicularity', true, on))).toEqual(['datum', 'sides', 'face', 'outline'])
  })
})

describe('what the bench says about the bore', () => {
  const heads = (answer: Answer, view: BuiltView = 'place') => { const { part } = live(answer); return builtNotes(part, 'output', usualBuilt(part, 'output', plan), plan, view).map((n) => n.head) }
  it.each<[string, Answer, string]>([
    ['nothing on it yet', {}, 'Loose bore'], ['the edges', position(0.08, 'ABC'), 'Measured from the edges'], ['A, then D', position(0.08, 'ADB'), 'Follows bore D'],
    ['D first', position(0.1, 'DAB'), 'Leans with bore D'], ['nothing against turning', position(0.08, 'AD'), 'Can swing around D'],
    ['an order that is not judged', position(0.08, 'ABD'), 'Not judged yet'], ['one side short', position(0.08, 'AB'), 'Can slide along B'],
    ['square but not placed', { perpendicularity: { value: 0.02, datums: [{ letter: 'A' }] } }, 'Square, not placed'],
  ])('names what is wrong or right: %s', (_name, answer, head) => { expect(heads(answer)).toContain(head) })

  it('gives the limits of the locked bore', () => { expect(heads({}, 'datum')).toEqual(['⌀0.2 zone', 'Leans 0.02 at most']) })
})

const releases: [string, Answer, string, string, 'close' | 'far' | 'fine'][] = [
  ['both from the edges', position(0.08, 'ABC'), 'jams', 'ABC', 'close'], ['A, then D', position(0.08, 'ADB'), 'solved', 'ADB', 'fine'],
  ['D first', position(0.1, 'DAB'), 'solved', 'DAB', 'fine'], ['too wide', position(0.12, 'DAB'), 'jams', 'DAB', 'far'],
  ['too tight', position(0.04, 'ADB'), 'wasteful', 'ADB', 'fine'], ['without the face', position(0.1, 'DB'), 'solved', 'DB', 'fine'],
]

describe.each(releases)('the release with %s', (_name, answer, outcome, order, gears) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = act.film(drawing, verdict)
  if (!film) throw new Error('Nothing to show')
  const scene = film.sceneAt(0, false, false)
  if (scene.kind !== 'built' || scene.mode !== 'release') throw new Error('Not a housing')
  const { timeline } = scene
  const times = Array.from({ length: 801 }, (_, i) => (i / 800) * timeline.duration)
  const poses: BuiltPose[] = times.map((t) => timeline.poseAt(t))
  const scrapped = timeline.stops.findIndex((s) => s.step.kind === 'scrap')
  const before = times.filter((t) => scrapped < 0 || t <= (timeline.stops[scrapped - 1]?.at ?? 0)).length

  it('is judged as its puzzle says, and has one named stop for each step', () => {
    expect(verdict.outcome).toBe(outcome)
    expect(timeline.stops.map((s) => s.step.kind)).toEqual(releaseSteps(drawing, 'output', verdict).map((s) => s.kind))
    expect(timeline.stops.at(-1)?.at).toBe(timeline.duration)
    expect(new Set(timeline.stops.map((s) => s.label)).size).toBe(timeline.stops.length)
    expect(film.tells?.step.kind).toBe(outcome === 'wasteful' ? 'distance' : 'run')
  })

  it('seats the housing by the letters in the order of the frame, and counts the movements down', () => {
    expect(timeline.stops.flatMap((s) => (s.step.kind === 'seat' ? [s.step.datum] : [])).join('')).toBe(order)
    const left = poses.map((p) => p.left)
    left.forEach((n, i) => { expect(n).toBeLessThanOrEqual(left[i - 1] ?? 6) })
  })

  it('puts the middle of bore D, or the sides, exactly where they belong before the gears go in', () => {
    const { shape } = scene
    for (const { gears: { drop }, part: { slide, swing, holes, lift } } of poses.slice(0, before)) {
      if (drop > GEARS_AWAY / 2) continue
      expect(swing).toBeCloseTo(0, 9)
      expect(lift).toBeCloseTo(BUILT_HEIGHTS.base, 9)
      if (order === 'ABC') { expect(Math.hypot(...slide)).toBeCloseTo(0, 9); continue }
      const [hole, center] = [holes[0], shape.centers[0]]
      expect(((hole?.top[0] ?? NaN) + (hole?.bottom[0] ?? NaN)) / 2 + slide[0]).toBeCloseTo(center?.[0] ?? 0, 9)
      expect(((hole?.top[1] ?? NaN) + (hole?.bottom[1] ?? NaN)) / 2 + slide[1]).toBeCloseTo(center?.[1] ?? 0, 9)
    }
  })

  it('never has the pin in bore D together with the shaft', () => {
    for (const { pin, gears } of poses.slice(0, before)) if (gears.drop < 40) expect(pin).toBeLessThan(0.02)
  })

  it('runs only if they are the right distance apart', () => {
    const turned = Math.max(...poses.slice(0, before).map((p) => Math.abs(p.gears.turn[0])))
    if (gears === 'fine') expect(turned).toBeCloseTo(2 * Math.PI, 6)
    else expect(turned).toBeLessThan(0.6)
    expect(poses.some((p) => p.clash > 0.9)).toBe(gears === 'close')
    expect(poses.some((p) => p.gears.egg > 0.9)).toBe(gears === 'far')
    expect(poses.some((p) => p.outside > 0.9)).toBe(gears !== 'fine')
  })

  it('turns the second gear by its teeth, the other way round', () => {
    if (gears !== 'fine') return
    for (const { gears: { turn: [a, b] } } of poses) expect(b).toBeCloseTo((-15 / 25) * a, 9)
  })

  it('cuts it open only once the gears are out of the way', () => { for (const p of poses.slice(0, before)) if (p.cut) expect(p.gears.drop).toBeGreaterThan(GEARS_AWAY / 2) })

  it('looks at the teeth while the gears are in, and says what they do', () => {
    const looks = times.slice(0, before).map((t) => builtDirector.moment(film.sceneAt(t, false, false) as BuiltScene, 0))
    const captions = new Set(looks.flatMap((l) => l.close?.map((c) => c.caption) ?? []))
    expect([...captions]).toEqual([{ close: 'they bind', far: 'too much play', fine: 'they mesh' }[gears]])
  })

  it('has words for every step and for the result', () => {
    for (const { step } of timeline.stops) expect(act.step(step)).toMatch(/[.]$/)
    const { title, lines } = builtVerdict(verdict, puzzle.names)
    expect(title).toBe(outcome === 'jams' ? (gears === 'close' ? 'The gears bind' : 'The gears rattle') : outcome === 'solved' ? 'They all run' : 'Good, but wasteful')
    expect(lines.join(' ')).not.toMatch(/NaN|undefined/)
  })
})
