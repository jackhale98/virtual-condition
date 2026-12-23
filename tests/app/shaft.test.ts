import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { liveFactor, shaftAct, shaftSliders } from '../../src/app/acts/shaft'
import { readShaftLive } from '../../src/app/acts/shaft-live'
import { shaftNotes, shaftStepWords, shaftVerdict } from '../../src/app/acts/shaft-words'
import { entries } from '../../src/app/puzzles'
import { createJudge, releaseSteps } from '../../src/engine'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { shaftPlan } from '../../src/stage/shaft-example'
import { shaftShape } from '../../src/stage/shaft-shape'

const puzzleOf = (id: string) => {
  const found = entries.find((e) => e.puzzle.id === id)?.puzzle
  if (!found) throw new Error(`No puzzle ${id}`)
  return found
}
const [wiped, sealed] = [puzzleOf('p15-wiped-roller'), puzzleOf('p16-seal-line')]
const axis = (value: number) => ({ value, datums: [{ letter: 'A-B' }] })
const share = fc.double({ min: 0, max: 1, noNaN: true })
const made = fc.record({ size: fc.double({ min: 29.9, max: 30, noNaN: true }), off: share, taper: share, journal: share, wobble: share, long: share, ends: share })

describe('the live shaft', () => {
  const answers: [string, Answer][] = [
    ['total runout', { 'total-runout': axis(0.05) }],
    ['circular runout', { 'circular-runout': axis(0.08) }],
    ['a wide total runout', { 'total-runout': axis(0.6) }],
  ]
  // The picture may never show a surface outside the space that the drawing keeps it in.
  it.each(answers)('is drawn inside its zone, however it is made and turned: %s', async (_name, answer) => {
    const part = answerToPart(wiped, answer)
    const shape = shaftShape(shaftPlan(part, 'roller', 'blade'), liveFactor(part, 'roller'))
    await fc.assert(fc.property(made, fc.double({ min: 0, max: 40, noNaN: true }), fc.constantFrom('surface', 'journals'), (as, phase, view) => {
      for (const { body, zone } of readShaftLive(part, 'roller', as, view, shape, phase).rings) {
        if (!zone) continue
        const off = Math.hypot(body.center[0] - zone.center[0], body.center[1] - zone.center[1])
        expect(body.radius + off).toBeLessThanOrEqual(zone.outer + 1e-6)
        expect(body.radius - off).toBeGreaterThanOrEqual(zone.inner - 1e-6)
      }
    }), { numRuns: 200, seed: 4 })
  })

  it('has no zone and wanders when nothing controls it', () => {
    const { reference } = wiped.problem
    const part = answerToPart(wiped, {})
    const shape = shaftShape(shaftPlan(reference, 'roller', 'blade'), liveFactor(part, 'roller'))
    const at = (phase: number) => readShaftLive(part, 'roller', { size: 29.95, off: 0, taper: 0, journal: 0.5, wobble: 0, long: 0.5, ends: 0.5 }, 'surface', shape, phase)
    expect(at(0).rings.every((r) => r.zone === undefined)).toBe(true)
    expect(at(0).rings[0]?.body.center).not.toEqual(at(1).rings[0]?.body.center)
  })

  it('lets every size on the drawing be tried, and says what the wobble is', () => {
    const part = answerToPart(wiped, { 'total-runout': axis(0.05) })
    const all = { size: 29.95, off: 1, taper: 1, journal: 1, wobble: 1, long: 0, ends: 1 }
    const readouts = (['surface', 'journals', 'lengths'] as const).flatMap((view) => shaftSliders(view, part, 'roller', all, false).map((s) => s.readout))
    expect(readouts).toEqual(['⌀29.95', '0.050', '0.000', '⌀20.000', '0.010', '79.80', '15.10'])
  })
})

describe('what the bench says about a shaft', () => {
  const heads = (answer: Answer) => shaftNotes(answerToPart(wiped, answer), 'roller').map((n) => n.head)
  it('names the space, and what it is measured from', () => {
    expect(heads({})).toEqual(['Loose surface'])
    expect(heads({ 'total-runout': axis(0.05) })).toEqual(['Moves 0.05 at most', 'Turns about A-B'])
    expect(heads({ 'circular-runout': axis(0.05) })).toEqual(['Each ring moves 0.05', 'Turns about A-B'])
    expect(heads({ 'total-runout': { value: 0.05, datums: [] } })).toEqual(['Moves 0.05 at most', 'Held to nothing'])
    expect(heads({ concentricity: axis(0.05) })).toEqual(['Nothing to check'])
  })
})

describe('what the shop writes about a shaft', () => {
  const back = (puzzle: typeof wiped, answer: Answer) => {
    const drawing = answerToPart(puzzle, answer)
    const verdict = createJudge(puzzle.problem)(drawing)
    return { drawing, verdict, note: shaftVerdict(verdict, drawing, 'roller', puzzle.names) }
  }

  it('says that taper is what failed, when no single ring moves too far', () => {
    const { title, lines } = back(wiped, { 'circular-runout': axis(0.05) }).note
    expect(title).toBe('Fails by 0.05')
    expect(lines.join(' ')).toContain('one end is larger than the other')
    expect(back(wiped, { 'circular-runout': axis(0.08) }).note.lines.join(' ')).not.toContain('one end is larger')
  })

  it('says how a scrapped shaft missed the drawing', () => {
    expect(back(sealed, { 'total-runout': axis(0.05) }).note.lines[1]).toMatch(/^But inspection scrapped \d+ of every 100 good ones\. This one moves 0\.0\d+ at the seal, but 0\.\d+ over its whole length, and you allow 0\.05\.$/)
    expect(back(sealed, { 'circular-runout': axis(0.02) }).note.lines[1]).toMatch(/This one moves 0\.0\d+, which is fine for the seal, but you allow only 0\.02\.$/)
  })

  it('has a line for every step of every release', () => {
    for (const puzzle of [wiped, sealed]) {
      const act = shaftAct(puzzle)
      for (const answer of [puzzle.reference, { 'total-runout': axis(0.02) }, { 'circular-runout': axis(0.07) }] as Answer[]) {
        const { drawing, verdict } = back(puzzle, answer)
        for (const step of releaseSteps(drawing, 'roller', verdict)) expect(shaftStepWords(step, puzzle.names)).toMatch(/\.$/)
        expect(act.film(drawing, verdict)?.stops.length).toBeGreaterThanOrEqual(4)
      }
    }
  })
})
