import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { rowAct } from '../../src/app/acts/row'
import { roomIn, roomsOf, rowLinks, rowMade, rowPlan, rowShares, shapeFor, USUAL_ROW } from '../../src/app/acts/row-live'
import { createJudge, type Vec2 } from '../../src/engine'
import { answerToParts, loadPuzzle } from '../../src/puzzle/load'
import { perched } from '../../src/stage/row-film'

type Given = Parameters<typeof answerToParts>[1]
const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p17-battery-module/puzzle.yaml'), 'utf8'))
const links = rowLinks(puzzle.problem)
const plan = rowPlan(puzzle, links)
const act = rowAct(puzzle)
const judge = createJudge(puzzle.problem)
const answer = (from: number, to: number, value: number, side = 'D'): Given => ({ face: { size: { min: from, max: to } }, 'bolt-hole': { position: { value, datums: ['A', side, 'C'].map((letter) => ({ letter })) } } })
const sharesFor = (given: Given) => rowShares(links, [...puzzle.problem.parts, ...answerToParts(puzzle, given)])
const usual = sharesFor(puzzle.reference).plate
if (!usual) throw new Error('The reference holds its plates')

const size = fc.double({ min: 0, max: 0.4, noNaN: true })
const share = fc.double({ min: -1, max: 1, noNaN: true })

describe('a row of parts as it is drawn', () => {
  it('leaves as many times the room in the picture as errors are drawn larger, and touches when it would really touch', async () => {
    await fc.assert(fc.property(size, size, fc.double({ min: 0, max: 0.8, noNaN: true }), fc.constantFrom('B', 'D'), share, share, share, (under, over, value, side, cells, plates, base) => {
      const shares = sharesFor(answer(26 - under, 26 + over + 0.001, value, side))
      const shape = shapeFor(plan, shares, usual)
      const made = rowMade(shares, { cells: (cells + 1) / 2, plates, under: base }, plan)
      const row = shape.draw(made)
      const room = roomIn(made)
      // Everything that adds up in the engine adds up in the picture too.
      expect(row.inside[1] - row.ends).toBeCloseTo(plan.scale * shape.factor * room, 6)
      if (room > 1e-3) expect([row.out, row.cells.length]).toEqual([undefined, plan.count])
      if (room < -1e-3) expect(row.out).toBeGreaterThan(0)
      // The parts stand side by side, from the left plate on, and none of them is squeezed.
      expect(row.cells[0]?.[0]).toBeCloseTo(row.inside[0], 9)
      row.cells.slice(1).forEach(([from], i) => { expect(from).toBeCloseTo(row.cells[i]?.[1] ?? NaN, 9) })
      for (const [from, to] of row.cells) expect(to - from).toBeGreaterThan(plan.scale * 5)
      // The blue band is where the last part has to end.
      const [from, to] = row.allowed
      if (Math.abs(room) > 1e-3 && Math.abs(room - plan.room.to) > 1e-3) expect(row.ends >= from - 1e-6 && row.ends <= to + 1e-6).toBe(room > plan.room.from && room < plan.room.to)
    }))
  })

  it('leaves as little and as much as the drawings allow at both ends of its rules', () => {
    const shares = sharesFor(puzzle.reference)
    if (!shares.plate) throw new Error('Nothing holds the plates')
    const at = (k: number) => roomIn(rowMade(shares, { cells: (k + 1) / 2, plates: k, under: -k }, plan))
    expect([at(1), at(-1)]).toEqual([expect.closeTo(0, 9), expect.closeTo(2, 9)])
    expect(roomsOf({ ...shares, plate: shares.plate })).toEqual([expect.closeTo(0, 9), expect.closeTo(2, 9)])
    expect(roomIn(rowMade(shares, USUAL_ROW, plan))).toBeCloseTo(1, 9)
  })

  it('knows that nothing holds the plates without a frame that says so', () => {
    const part = puzzle.reference.face ?? {}
    expect(sharesFor({ face: part }).plate).toBeUndefined()
    expect(sharesFor({ face: part, 'bolt-hole': { perpendicularity: { value: 0.1, datums: [{ letter: 'A' }] } } }).plate).toBeUndefined()
    expect(sharesFor(answer(25.95, 26.05, 0.3, 'B')).plate?.behind).toBeCloseTo(0.2, 9)
  })
})

describe('the part of the row that does not go in', () => {
  it('stands across the gap and never inside what is beside it', () => {
    for (const [from, to, value, side] of [[25.95, 26.05, 0.6, 'D'], [25.95, 26.05, 0.3, 'B'], [25.9, 26.1, 0.3, 'D'], [25.8, 26.2, 0.3, 'D'], [25.99, 26.075, 0.3, 'D']] as const) {
      const shares = sharesFor(answer(from, to, value, side))
      const shape = shapeFor(plan, shares, usual)
      const row = shape.draw(rowMade(shares, { cells: 1, plates: 1, under: -1 }, plan))
      const stuck = perched(shape.plan, row)
      if (!stuck || row.out === undefined) throw new Error('It went in')
      const { at: [u, z], lean } = stuck.perch
      const end = row.cells.at(-1)?.[1] ?? 0
      const [low, high] = [plan.floor + plan.scale * plan.cell.high, plan.floor + plan.scale * plan.plate.high]
      const [c, s] = [Math.cos(lean), Math.sin(lean)]
      const on = (across: number, up: number): Vec2 => [u + across * c - up * s, z + across * s + up * c]
      for (let i = 0; i <= 20; i++) for (const [x, y] of [on((i / 20) * row.out, 0), on(0, (i / 20) * plan.scale * plan.cell.high), on(row.out, (i / 20) * plan.scale * plan.cell.high)]) {
        const inside = (x < end - 0.05 && y < low - 0.05) || (x > row.inside[1] + 0.05 && y < high - 0.05)
        expect([from, side, i, inside]).toEqual([from, side, i, false])
      }
      expect(stuck.top[1]).toBeGreaterThan(high)
    }
  })
})

describe('the film of a row', () => {
  const filmOf = (given: Given) => {
    const [first, ...also] = answerToParts(puzzle, given)
    const verdict = judge(first, ...also)
    const film = act.film(first, verdict, ...also)
    if (!film) throw new Error('Nothing to show')
    const scene = film.sceneAt(0, false, false)
    if (scene.kind !== 'row' || scene.mode !== 'release') throw new Error('This is another film')
    const at = (kind: string) => scene.timeline.poseAt((film.stops.find((s) => s.step.kind === kind)?.at ?? NaN) - 0.01)
    return { kinds: film.stops.map((s) => s.step.kind), at, tells: film.tells?.step.kind, words: act.verdict(verdict, first, ...also), scene }
  }

  it('leaves the last part standing on top when there is no room, and lets the lid come down on it', () => {
    const { kinds, at, tells, words } = filmOf(answer(25.95, 26.05, 0.6))
    expect(kinds).toEqual(['stand', 'fill', 'shut-lid', 'shut-lid-section'])
    expect([at('fill').row.cells.length, at('fill').clash, at('shut-lid').fate, tells]).toEqual([11, 1, 'tight', 'shut-lid'])
    expect(words.lines.join(' ')).toContain('Twelve of them need 0.3 more room')
  })

  it('shakes them when there is too much room', () => {
    const { kinds, at, tells, words } = filmOf(answer(25.9, 26.0, 0.3))
    expect(kinds).toEqual(['stand', 'fill', 'shut-lid', 'work', 'shut-lid-section'])
    expect([at('work').fate, at('fill').row.cells.length, tells]).toEqual(['loose', 12, 'work'])
    // It does not say so before anybody can see it.
    expect([at('shut-lid').clash, at('shut-lid-section').clash]).toEqual([0, 1])
    expect(words.lines.join(' ')).toContain('That leaves 2.6 of room, and only 2 is allowed.')
  })

  it('works to the last tenth when all the room there is has been given away', () => {
    const { at, words } = filmOf(puzzle.reference)
    expect([at('work').fate, at('work').run > 0.99, at('shut-lid-section').clash]).toEqual(['works', true, 0])
    expect(words.tone).toBe('good')
  })

  it('throws away the very part that would have worked', () => {
    const { scene, words } = filmOf(answer(25.97, 26.03, 0.3))
    const { thrown } = scene.timeline.poseAt(scene.timeline.duration)
    expect(thrown?.part).toBe('cell')
    expect(words.lines.join(' ')).toMatch(/This cell is 2[56]\.\d+ thick, which would have been fine\. You allow 25\.97 to 26\.03\./)
    const held = filmOf(answer(25.95, 26.05, 0.05))
    expect(held.scene.timeline.poseAt(held.scene.timeline.duration).thrown?.part).toBe('plate')
    expect(held.words.lines.join(' ')).toMatch(/On this end plate the hole is 1[12]\.\d+ from side D, which would have been fine\. You allow 11\.975 to 12\.025\./)
  })
})
