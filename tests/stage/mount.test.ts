import { describe, expect, it } from 'vitest'
import { mountPlan } from '../../src/app/acts/mount'
import { readMountLive, usualMount } from '../../src/app/acts/mount-live'
import { entries } from '../../src/app/puzzles'
import { createJudge, releaseSteps, type Vec2 } from '../../src/engine'
import { answerToPart, type Puzzle } from '../../src/puzzle/load'
import { makeMountFilm, type MountSeat } from '../../src/stage/mount-film'
import { contact, madeOutlines, type Made, type MountShape, pinStops, placed } from '../../src/stage/mount-shape'

const rows = entries.map((e) => e.puzzle).filter((p) => p.problem.requirements.some((r) => r.type === 'lines-up'))
const ORDERS = ['ABC', 'ACB', 'BAC', 'BCA', 'CAB', 'CBA', 'CB', 'BC', 'AC', 'AB', 'A', 'B', 'C', '']
const drawn = (puzzle: Puzzle, letters: string, value = 0.1) => answerToPart(puzzle, { position: { value, modifier: 'M', datums: [...letters].map((letter) => ({ letter })) } })
const cases = rows.flatMap((puzzle) => ORDERS.map((letters) => [`${puzzle.id} ${letters || 'without datums'}`, puzzle, letters] as const))

const inside = (outline: readonly Vec2[], [x, y]: Vec2) => outline.reduce((odd, [ax, ay], i) => {
  const [bx, by] = outline[(i + 1) % outline.length] as Vec2
  return (ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !odd : odd
}, false)

/** The hole is drawn as a round one in solid metal at both ends, so it must have some all round. */
function metalAround(shape: MountShape, made: Made) {
  const [first] = madeOutlines(shape, made.skew, false)
  for (const [outline, at] of [[first?.top, made.hole.top], [first?.under, made.hole.bottom]] as const) {
    for (let i = 0; i < 36; i++) {
      const a = (i * Math.PI) / 18
      expect(inside(outline ?? [], [at[0] + (made.hole.radius + 0.2) * Math.cos(a), at[1] + (made.hole.radius + 0.2) * Math.sin(a)])).toBe(true)
    }
  }
}

it('has a row to look at', () => { expect(rows.length).toBeGreaterThan(0) })

describe.each(cases)('%s', (_name, puzzle, letters) => {
  const plan = mountPlan(puzzle)
  const { shape } = plan
  const [feature] = puzzle.problem.player.features

  it('keeps metal around the hole wherever the rules are', () => {
    const part = drawn(puzzle, letters)
    const usual = usualMount(part, feature)
    for (const view of ['measured', 'wing'] as const) {
      for (const long of [0, 1]) for (const end of [0, 1]) for (const lean of [0, 1]) for (const size of [12.1, 12.15]) for (const phase of [0, 2, 4]) {
        const [bracket] = readMountLive(part, feature, { ...usual, long, end, lean, size }, view, plan, shape, phase).look.pose.brackets
        if (bracket) metalAround(shape, bracket.made)
      }
    }
  })

  it('touches the three supports and never goes into them', () => {
    const part = drawn(puzzle, letters)
    for (const long of [0, 1]) for (const end of [0, 1]) {
      const { pose } = readMountLive(part, feature, { ...usualMount(part, feature), long, end }, 'measured', plan, shape, 1).look
      const [bracket] = pose.brackets
      if (!bracket) throw new Error('No bracket')
      const { made, turn } = bracket
      const shift = contact(shape, made.skew, turn)
      // Back from the stage to the drawing.
      const [w, h] = shape.body.size
      const [layer] = madeOutlines(shape, made.skew, false)
      const corners = ([[layer?.under ?? [], 0], [layer?.top ?? [], shape.depth]] as const).flatMap(([outline, z]) => outline.map(([x, y]) => placed([w / 2 - y, x + h / 2, z], turn, shift)))
      for (const k of [0, 1, 2] as const) expect(Math.min(...corners.map((p) => p[k]))).toBeCloseTo(0, 6)
    }
  })
})

describe('the film of a row', () => {
  const [puzzle] = rows
  if (!puzzle) throw new Error('No row')
  const { shape, machine, letters } = mountPlan(puzzle)
  const seats = Object.fromEntries((['face', 'long', 'end'] as const).map((s): [string, MountSeat] => [letters[s] ?? '', s]))
  const film = (order: string, value?: number) => {
    const drawing = drawn(puzzle, order, value)
    const verdict = createJudge(puzzle.problem)(drawing)
    if (verdict.worst?.type !== 'lines-up') throw new Error('Not judged')
    const steps = releaseSteps(drawing, puzzle.problem.player.features[0], verdict)
    return { verdict, steps, film: makeMountFilm({ steps, shape, worst: { ...verdict.worst, margin: verdict.margin ?? 0 }, seats, machine }) }
  }

  it('keeps metal around the hole of every bracket it makes', () => {
    for (const order of ORDERS.filter((o) => o.length === 3)) for (const { made } of film(order).film.poseAt(0).brackets) metalAround(shape, made)
  })

  it('throws away a good bracket where the drawing is too strict, and shows one that nobody has touched', () => {
    const { verdict, steps, film: { duration, stops, poseAt } } = film('ACB', 0.02)
    expect(verdict.outcome).toBe('wasteful')
    expect(steps.at(-1)?.kind).toBe('scrap')
    expect(stops.at(-1)?.at).toBe(duration)
    const last = poseAt(duration)
    expect([last.part.aside, last.crate.aside, last.machine.aside]).toEqual([0, 0, 1])
    expect(last.part.state).not.toEqual(poseAt(0).part.state)
    expect(last.brackets.slice(1).every((b) => b.aside === -1)).toBe(true)
  })
})

describe('where a pin stops that is too large', () => {
  const straight = (x: number): readonly [Vec2, Vec2] => [[x, 0], [x, 0]]
  it('goes through the first hole, as near to the next as that lets it, and stops on top', () => {
    const { at, through, deep } = pinStops([straight(0), straight(4)], 7, 6)
    expect([through, deep]).toEqual([1, 0])
    expect(at[0]).toBeCloseTo(1, 6)
  })
  it('goes into a hole that leans for as long as that has room', () => {
    const { through, deep } = pinStops([straight(0), [[1, 0], [5, 0]]], 7, 6)
    expect(through).toBe(1)
    expect(deep).toBeCloseTo(0.26, 2)
  })
  it('does not even go through the first where that leans too much', () => {
    expect(pinStops([[[-3, 0], [3, 0]], straight(0)], 7, 6).through).toBe(0)
  })
})
