import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { rotorAct, rotorPlan } from '../../src/app/acts/rotor'
import { rotorDirector } from '../../src/app/acts/rotor-bench'
import { readRotorLive, REST, usualRotor } from '../../src/app/acts/rotor-live'
import type { RotorScene } from '../../src/app/acts/types'
import { createJudge } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { fateOf } from '../../src/stage/rotor-film'
import { turned } from '../../src/stage/shaft-shape'
import { gapUnderDial } from './dial'

const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p15-printer-drum/puzzle.yaml'), 'utf8'))
const plan = rotorPlan(puzzle)
const act = rotorAct(puzzle)
const axis = (value: number) => ({ value, datums: [{ letter: 'A-B' }] })
const circular = (value: number): Answer => ({ 'circular-runout': axis(value) })
const total = (value: number): Answer => ({ 'total-runout': axis(value) })
const even = (value: number): Answer => ({ cylindricity: { value, datums: [] } })

const answers: [string, Answer, 'works' | 'bands' | 'pale'][] = [
  ['the answer', total(0.04), 'works'], ['total runout that is too large', total(0.2), 'bands'],
  ['circular runout, which allows a taper', circular(0.04), 'pale'], ['far too much circular runout', circular(0.2), 'bands'],
  ['both controls, each with all of it', { ...circular(0.04), ...even(0.04) }, 'pale'],
  ['both controls, with half of it each', { ...circular(0.02), ...even(0.02) }, 'works'], ['held too tight', total(0.02), 'works'],
]
const release = (answer: Answer) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = act.film(drawing, verdict)
  if (!film) throw new Error('Expected a release')
  return { drawing, verdict, film, note: act.verdict(verdict, drawing), sceneAt: (time: number) => film.sceneAt(time, true, false) as Extract<RotorScene, { mode: 'release' }> }
}
const lookAt = (scene: RotorScene, phase = 0) => rotorDirector.moment(scene, phase)

it('knows the drum, the roller over it and what is left for the drum', () => {
  expect(plan.surfaces.map((s) => [s.feature, s.touch, s.limit, s.called])).toEqual([['drum', 'roller', 0.04, 'developer roller']])
  expect(plan.machine.prints).toBeDefined()
})

describe('a drum while it is edited', () => {
  const share = fc.double({ min: 0, max: 1, noNaN: true })
  const made = fc.record({ 'size drum': fc.double({ min: 29.9, max: 30, noNaN: true }), 'off drum': share, 'taper drum': share, journal: share, wobble: share, hub: share, long: share })
  // The picture may never show a surface outside any of the spaces that the drawing keeps it in.
  it.each([...answers, ['only cylindricity', even(0.03), 'bands'] as const])('is drawn inside every space it has: %s', async (_name, answer) => {
    const part = answerToPart(puzzle, answer)
    await fc.assert(fc.property(made, fc.double({ min: 0, max: 40, noNaN: true }), (as, phase) => {
      const { look } = readRotorLive(part, as, 'drum', plan, phase)
      expect(look.zones.length).toBe(Object.keys(answer).length)
      const drum = look.pieces.find((p) => p.u[0] <= -80 && p.u[1] >= 80)
      if (!drum) throw new Error('Expected a drum')
      for (const { rings } of look.zones) for (const end of [0, 1] as const) {
        const zone = rings.at(end ? -1 : 0)
        if (!zone) throw new Error('Expected a ring')
        // The shaft is built once and then turned. Its spaces are built where they are.
        const at = turned(drum.center[end], phase)
        const off = Math.hypot(at[0] - zone.center[0], at[1] - zone.center[1])
        expect(drum.radius[end] + off).toBeLessThanOrEqual(zone.outer + 1e-6)
        expect(drum.radius[end] - off).toBeGreaterThanOrEqual(zone.inner - 1e-6)
      }
    }), { numRuns: 150, seed: 15 })
  })

  it('says what its page looks like, and why', () => {
    const says = (answer: Answer, chosen: Record<string, number>) => { const part = answerToPart(puzzle, answer); return act.desk(part, 'drum', chosen, false).notes[1] }
    expect(says(total(0.04), {})).toMatchObject({ head: 'Its page is clean', about: 'print' })
    expect(says(circular(0.04), { 'off drum': 0.5, 'taper drum': 1 })?.head).toBe('Its page is pale on one side')
    expect(says(circular(0.04), { 'off drum': 0.5, 'taper drum': 1 })?.body).toBe('This drum moves 0.02 at every ring, and its radius changes by 0.05 from end to end. The thinner end prints paler.')
    expect(says(circular(0.2), { 'off drum': 1, 'taper drum': 0 })?.head).toBe('Its page has bands')
    for (const answer of [{}, even(0.04)]) expect(says(answer, {})?.body).toMatch(/^Nothing holds this drum to the axis of its journals\./)
    // The page may show what happens. It never says how much is allowed.
    for (const [, answer] of answers) expect(says(answer, { 'off drum': 0.35 })?.body).not.toContain('allow')
  })

  it('has a page in front of it in its own view only, and the lens then waits above it', () => {
    const at = (view: string) => { const part = answerToPart(puzzle, total(0.04)); return lookAt(act.desk(part, view, usualRotor(part, plan), false).scene as RotorScene) }
    expect([at('drum').look.page !== undefined, at('drum').low]).toEqual([true, true])
    expect([at(REST).look.page, at(REST).low]).toEqual([undefined, false])
  })

  it('keeps the dial on the surface', () => {
    for (const answer of [...answers.map(([, a]) => a), even(0.03), {}]) for (const chosen of [{}, { 'off drum': 1, 'taper drum': 1 }, { 'off drum': 0, 'taper drum': 1 }]) {
      const scene = act.desk(answerToPart(puzzle, answer), 'drum', chosen, false).scene as RotorScene
      const scenery = rotorDirector.scenery(plan)
      for (let phase = 0; phase < 6.3; phase += 0.3) {
        const gap = gapUnderDial(scenery, lookAt(scene, phase).look)
        expect([phase.toFixed(1), gap !== undefined && Math.abs(gap) < 0.05 ? 'touches' : gap]).toEqual([phase.toFixed(1), 'touches'])
      }
    }
  })
})

describe('a drum that goes into the printer', () => {
  it.each(answers)('prints what is wrong with it: %s', (_name, answer, fate) => {
    const { film, sceneAt, verdict } = release(answer)
    const last = sceneAt(film.duration)
    expect(fateOf(last.needs, plan.machine)).toBe(fate)
    expect(verdict.outcome === 'jams').toBe(fate !== 'works')
    // More than one turn of the drum is on the page before the printer is cut open.
    const works = film.stops.find((s) => s.step.kind === 'work')
    const page = lookAt(sceneAt((works?.at ?? 0) - 0.05)).look.page
    expect(page?.fed).toBeGreaterThan(1.2 * (plan.machine.prints?.round ?? Infinity))
    expect(lookAt(sceneAt(1)).look.page).toBeUndefined()
    for (const { step } of film.stops) expect(act.step(step)).toMatch(/\.$/)
  })

  it.each(answers)('is checked for every frame with the dial on it: %s', (_name, answer) => {
    const { film, sceneAt } = release(answer)
    const checks = film.stops.filter((s) => s.step.kind === 'indicate')
    expect(checks).toHaveLength(Object.keys(answer).length)
    const scenery = rotorDirector.scenery(plan)
    let from = 0
    for (const { at, step } of checks) {
      const needles: number[] = []
      for (let t = from; t <= at; t += 1 / 30) {
        const { look } = lookAt(sceneAt(t))
        const [gap, probe] = [gapUnderDial(scenery, look), look.probe?.at]
        if (gap === undefined || !probe || probe.aside !== 0) continue
        if (probe.lift === 0) { needles.push(probe.needle); expect([t.toFixed(2), Math.abs(gap) < 0.05 ? 'touches' : gap]).toEqual([t.toFixed(2), 'touches']) } else expect([t.toFixed(2), gap > -0.05 ? 'clear' : gap]).toEqual([t.toFixed(2), 'clear'])
      }
      from = at + 1 / 30
      if (step.kind !== 'indicate') continue
      expect(needles.length).toBeGreaterThan(25)
      expect(((Math.max(...needles) - Math.min(...needles)) * 180) / Math.PI / 120).toBeCloseTo(step.reading / step.allowed, 1)
    }
  })

  it('has its space drawn only over the drum, where the developer roller is', () => {
    const { film, sceneAt } = release(circular(0.04))
    expect(lookAt(sceneAt(film.duration - 0.05)).look.bands.map((b) => b.above)).toEqual([true])
  })
})

describe('what the shop writes about a drum', () => {
  it('names the page, and how wobble and taper add up', () => {
    const pale = release(circular(0.04)).note
    expect([pale.title, pale.lines[1]]).toEqual(['One side is pale', 'The drum moves 0.04 at every ring, and its radius changes by 0.05 from end to end. Together that makes 0.09, and the developer roller allows 0.04.'])
    const bands = release(total(0.2)).note
    expect([bands.title, bands.lines[1]]).toEqual(['A band at every turn', 'The drum moves 0.2 against the developer roller, which allows 0.04.'])
    expect(release(total(0.05)).note.lines[1]).toBe('The drum turns about its own axis, but its radius changes by 0.05 from end to end. The developer roller allows 0.04.')
    const { title, lines } = release(total(0.04)).note
    expect([title, lines[1]]).toEqual(['Every page is clean', 'That is no more than it may, and no good drum unit is wasted.'])
  })

  it('shows under the lens how much thinner that end is, where nothing moves', () => {
    const { film, sceneAt } = release(total(0.04))
    expect(lookAt(sceneAt(film.duration - 0.05)).lens(1)?.caption).toBe('0.040 lower')
  })

  it('says why a good drum was scrapped', () => {
    const { title, lines } = release({ ...circular(0.02), ...even(0.02) }).note
    expect(title).toBe(plan.machine.wasteful)
    expect(lines[1]).toMatch(/On this one the drum moves 0\.0\d+, which is fine for the developer roller, but you allow only 0\.02\.$/)
    const uneven = release({ ...circular(0.03), ...even(0.01) }).note
    expect(uneven.lines[1]).toMatch(/On this one the drum moves 0\.0\d+ in all, which is fine for the developer roller\. But (one ring of it moves 0\.0\d+, and you allow 0\.03|its size alone changes the radius by 0\.0\d+, and you allow 0\.01)\.$/)
  })

  it('sends a cylinder without an axis back, and says that it is not controlled', () => {
    const drawing = answerToPart(puzzle, even(0.04))
    expect(act.verdict(createJudge(puzzle.problem)(drawing), drawing).lines[0]).toMatch(/^The (surface|drum) is not fully controlled/)
  })
})
