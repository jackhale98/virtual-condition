import { describe, expect, it } from 'vitest'
import { shellsAct, shellsPlan } from '../../src/app/acts/shells'
import { closing, takenBack } from '../../src/app/acts/shells-live'
import { shellsStepWords } from '../../src/app/acts/shells-words'
import { entries } from '../../src/app/puzzles'
import { createJudge, shellWorks } from '../../src/engine'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const puzzle = entries.map((e) => e.puzzle).find((p) => p.problem.requirements.some((r) => r.type === 'closes-on'))
const need = puzzle?.problem.requirements.find((r) => r.type === 'closes-on')
if (!puzzle || !need) throw new Error('No puzzle with two halves')
const [feature] = puzzle.problem.player.features
const act = shellsAct(puzzle)
const judge = createJudge(puzzle.problem)
const plan = { ...shellsPlan(puzzle.problem.reference), motor: need.size, play: need.play, rejects: puzzle.rejects }
const answer = (value: number, unequal?: number, letters = 'ABC'): Answer => ({ 'profile-of-a-surface': { value, ...(unequal !== undefined && { unequal }), datums: [...letters].map((letter) => ({ letter })) } })
const drawn = (a: Answer) => answerToPart(puzzle, a)
const said = (a: Answer) => { const part = drawn(a); const { title, lines } = act.verdict(judge(part), part); return [title, ...lines].join(' ') }

describe('the pallet', () => {
  it('starts with every half turned down', () => {
    if (!puzzle.startsFrom) throw new Error('Nothing to start from')
    expect(takenBack(drawn(puzzle.startsFrom), feature, plan)).not.toContain(true)
    expect(act.desk(drawn(puzzle.startsFrom), 'pallet', {}, false).notes[0]?.head).toBe('All 12 turned down')
  })

  it('gets back just the halves that work', () => {
    const { radius } = plan.body.cradle
    const works = (puzzle.rejects ?? []).map((d) => shellWorks({ radius, holds: need.size, play: need.play }, [d], 1e-9))
    expect(takenBack(drawn(puzzle.reference), feature, plan)).toEqual(works)
  })

  it('sorts nothing with a zone that is not held still', () => {
    for (const a of [{}, answer(0.2, 0.05, ''), answer(0.2, 0.05, 'A'), answer(0.2, 0.05, 'AB')]) {
      expect(takenBack(drawn(a), feature, plan)).not.toContain(true)
      expect(act.desk(drawn(a), 'pallet', {}, false).notes.map((n) => n.head)).toEqual(['Nothing can be sorted'])
    }
  })

  it('never says before the release which halves are bad', () => {
    for (let half = 1; half <= 12; half++) {
      const { notes, sliders } = act.desk(drawn(answer(0.3, 0.1)), 'pallet', { half }, false)
      expect([...notes.map((n) => `${n.head} ${n.body}`), sliders[0]?.readout].join(' ')).not.toMatch(/really|rattle|too deep|no good/i)
    }
  })
})

describe('two halves on the bench', () => {
  it('leave as much room as the engine says', () => {
    // 0.1 shallower on both is 0.2 less room, and a motor that is 0.1 too large holds them much further apart.
    expect(closing(plan, 0.1, 36).room).toBeCloseTo(35.9, 9)
    expect(closing(plan, 0.1, 36).open).toBeCloseTo(2 * Math.sqrt(18 ** 2 - 17.95 ** 2), 9)
    expect(closing(plan, -0.15, 35.95).play).toBeCloseTo(0.45, 9)
  })

  it('say so on the paper tags', () => {
    const heads = (a: Answer, chosen: Record<string, number>) => act.desk(drawn(a), 'closed', chosen, false).notes.map((n) => n.head)
    expect(heads(answer(0.2), { place: 1, motor: 1 })).toEqual(['Stays 2.681 open'])
    expect(heads(puzzle.reference, { place: 1, motor: 1 })).toEqual(['The halves meet', 'No room to spare'])
    expect(heads(puzzle.reference, { place: -1, motor: 0 })).toEqual(['The halves meet', '0.45 of room'])
    expect(heads(answer(0.2, 0.05, 'AB'), {})).toEqual(['Can turn'])
    expect(heads({}, {})).toEqual(['Loose groove'])
  })

  it.each(['groove', 'closed', 'face', 'holes', 'outline', 'pallet'])('have words for every slider: %s', (view) => {
    for (const small of [false, true]) for (const a of [{}, answer(0.1), puzzle.reference]) {
      const { sliders, scale } = act.desk(drawn(a), view, {}, small)
      expect(sliders.length).toBeGreaterThan(0)
      for (const s of sliders) expect(`${s.label} ${s.readout} ${s.spoken} ${scale}`).not.toMatch(/NaN|undefined| in$| out$/)
    }
  })
})

describe('what the shop writes', () => {
  it('about halves that stay apart', () => { expect(said(answer(0.2))).toMatch(/^Stays 2\.681 open .*leaves ⌀35\.9 for a motor of ⌀36\./) })
  it('about a motor that rattles', () => { expect(said(answer(0.3, 0.05))).toMatch(/^The motor rattles .*⌀35\.95 then has 0\.65 of room, and it may only have 0\.45\./) })
  it('about a drawing that still scraps good halves', () => { expect(said(answer(0.12, 0.02))).toMatch(/wasteful .*of every 100 good ones\. You got \d of the 12 back, and \d more would have been fine\./) })
  it('about the best drawing', () => { expect(said(puzzle.reference)).toMatch(/^Closed, and quiet .*You got 8 of the 12 back\. The other 4 really are no good\./) })

  it('has a line for every step of the film', () => {
    for (const a of [puzzle.reference, answer(0.12, 0.02), answer(0.2), answer(0.3, 0.05)]) {
      const part = drawn(a)
      const film = act.film(part, judge(part))
      expect(film?.stops.length).toBeGreaterThan(5)
      for (const { step } of film?.stops ?? []) expect(shellsStepWords(step, puzzle.names, plan)).toMatch(/^[A-Z].*\.$/)
    }
  })
})
