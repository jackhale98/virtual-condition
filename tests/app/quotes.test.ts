import { describe, expect, it } from 'vitest'
import { actFor } from '../../src/app/acts'
import { entries } from '../../src/app/puzzles'
import { type Claim, complete, evidence, type Order, orderedFrom, orderNote, orderWords, stamp, stillThere } from '../../src/app/quotes'
import { createJudge } from '../../src/engine'
import { answerToPart, type Puzzle, type Quote } from '../../src/puzzle/load'

/*
 * Every puzzle that asks the player to choose between finished drawings. The player says of each shop what its
 * drawing does, and shows a part for the two that they would not order from.
 */
const played = entries.flatMap(({ puzzle }) => (puzzle.quotes ? [{ puzzle, quotes: puzzle.quotes }] : []))
const CLAIMS = { solved: 'order', jams: 'unsafe', wasteful: 'wasteful', 'sent-back': 'order' } as const

it('has a puzzle to look at', () => { expect(played.length).toBeGreaterThanOrEqual(1) })

describe.each(played.map((p) => [p.puzzle.id, p] as const))('the quotes of %s', (_id, { puzzle, quotes }) => {
  const act = actFor(puzzle)
  const judge = createJudge(puzzle.problem)
  const verdictOf = ({ answer }: Quote) => judge(answerToPart(puzzle, answer))
  const claimOf = (quote: Quote): Claim => CLAIMS[verdictOf(quote).outcome]
  const by = (claim: Claim) => { const found = quotes.find((q) => claimOf(q) === claim); if (!found) throw new Error(`No quote is ${claim}`); return found }
  const [best, unsafe, wasteful] = [by('order'), by('unsafe'), by('wasteful')]

  /** Every part that the player can make with the sliders, in steps that take a moment. */
  const madeOn = (quote: Quote) => {
    const { sliders } = act.desk(answerToPart(puzzle, quote.answer), act.views[0]?.id ?? '', {}, false)
    return sliders.reduce<Record<string, number>[]>((all, { key, min, max, step }) => all.flatMap((made) => {
      const steps = Math.round((max - min) / step)
      return Array.from({ length: Math.min(steps, 60) + 1 }, (_, i) => ({ ...made, [key]: Number((min + Math.round((i * steps) / Math.min(steps, 60)) * step).toFixed(6)) }))
    }), [{}])
  }
  const proofOf = (quote: Quote, claim: Claim) => {
    const found = madeOn(quote).find((made) => evidence(puzzle, act, quote, { claim, made }).holds)
    if (!found) throw new Error(`No slider shows that ${quote.from} is ${claim}`)
    return found
  }
  const right: Order = { [best.from]: { claim: 'order' }, [unsafe.from]: { claim: 'unsafe', made: proofOf(unsafe, 'unsafe') }, [wasteful.from]: { claim: 'wasteful', made: proofOf(wasteful, 'wasteful') } }

  it('can be shown for what they are with the sliders, and never for what they are not', () => {
    for (const quote of quotes) for (const claim of ['unsafe', 'wasteful'] as const) {
      const shown = madeOn(quote).some((made) => evidence(puzzle, act, quote, { claim, made }).holds)
      // A drawing that lets bad parts through may turn good ones down as well.
      if (claim === claimOf(quote)) expect(shown).toBe(true)
      else if (quote !== unsafe) expect(shown).toBe(false)
    }
  })

  it('are only shown by a part on the bench', () => {
    expect(evidence(puzzle, act, unsafe, { claim: 'unsafe' }).holds).toBe(false)
    expect(evidence(puzzle, act, best, { claim: 'order' }).holds).toBe(true)
  })

  it('says what is wrong with every part that shows nothing', () => {
    const said = new Set<string>()
    for (const quote of quotes) for (const claim of ['unsafe', 'wasteful'] as const) for (const made of madeOn(quote)) {
      const { holds, words } = evidence(puzzle, act, quote, { claim, made })
      expect(words === undefined).toBe(holds)
      if (!words) continue
      expect(words).toMatch(/^[A-Z].*\.$/)
      expect(words).toContain(quote.from)
      expect(words).not.toMatch(/undefined|NaN|\s\s/)
      expect(words.length).toBeLessThan(140)
      said.add(words.replace(/[\d.]+/g, '#'))
    }
    // All the ways for a part to be no proof, for either claim, by each of the shops.
    expect(said.size).toBeGreaterThanOrEqual(6)
  })

  it('solve the puzzle only with the right shop and a proof about both others', () => {
    const { solved, note } = orderNote(puzzle, act, right, verdictOf(best))
    expect(solved).toBe(true)
    expect(note.tone).toBe('good')
    const wrong: Order = { ...right, [unsafe.from]: { claim: 'unsafe', made: {} } }
    const told = orderNote(puzzle, act, wrong, verdictOf(best))
    expect(told).toMatchObject({ solved: false, note: { tone: 'fair', title: 'Right shop, wrong reason' } })
    expect(told.note.lines.join(' ')).toContain(unsafe.from)
    // The two others mixed up: both are explained.
    const mixed: Order = { [best.from]: { claim: 'order' }, [unsafe.from]: { claim: 'wasteful', made: right[wasteful.from]?.made }, [wasteful.from]: { claim: 'unsafe', made: right[unsafe.from]?.made } }
    const both = orderNote(puzzle, act, mixed, verdictOf(best))
    expect(both.solved).toBe(false)
    expect(both.note.lines.join(' ')).toContain(wasteful.from)
  })

  it('say what came of an order from the wrong shop, whatever was said of the others', () => {
    for (const [quote, tone] of [[unsafe, 'bad'], [wasteful, 'fair']] as const) {
      const order: Order = { ...stamp(right, quote.from, { claim: 'order' }), [best.from]: { claim: claimOf(quote), made: right[quote.from]?.made } }
      const { solved, note } = orderNote(puzzle, act, order, verdictOf(quote))
      expect([solved, note.tone]).toEqual([false, tone])
      expect(note.lines[0]).toContain(quote.from)
    }
  })

  it('are written on one line for the list of tries', () => {
    const words = orderWords(puzzle, act, right)
    for (const q of quotes) expect(words).toContain(q.from)
    expect(words.length).toBeLessThan(200)
  })

  it('forget whatever a save says about a shop that is gone, or twice', () => {
    expect(stillThere(right, quotes)).toEqual(right)
    expect(stillThere({ ...right, Elsewhere: { claim: 'unsafe', made: {} } }, quotes)).toEqual(right)
    expect(Object.keys(stillThere({ [best.from]: { claim: 'order' }, [unsafe.from]: { claim: 'order' } }, quotes))).toHaveLength(1)
    expect(stillThere(undefined, quotes)).toEqual({})
  })
})

describe('stamping', () => {
  const quotes = ['North', 'Harbor', 'Hill'].map((from) => ({ from, answer: {} })) as unknown as NonNullable<Puzzle['quotes']>

  it('puts each stamp on one drawing only, so that three stamps are three answers', () => {
    let order: Order = stamp({}, 'North', { claim: 'order' })
    order = stamp(order, 'Hill', { claim: 'order' })
    expect(order).toEqual({ Hill: { claim: 'order' } })
    expect([complete(order, quotes), orderedFrom(order)]).toEqual([false, 'Hill'])
    order = stamp(stamp(order, 'North', { claim: 'unsafe', made: { size: 1 } }), 'Harbor', { claim: 'wasteful', made: { size: 2 } })
    expect([complete(order, quotes), orderedFrom(order)]).toEqual([true, 'Hill'])
  })

  it('takes a stamp away again, and trades one part for another', () => {
    const one = stamp({}, 'North', { claim: 'unsafe', made: { size: 1 } })
    expect(stamp(one, 'North', { claim: 'unsafe', made: { size: 1 } })).toEqual({})
    expect(stamp(one, 'North', { claim: 'unsafe', made: { size: 2 } })).toEqual({ North: { claim: 'unsafe', made: { size: 2 } } })
    expect(stamp(one, 'North', { claim: 'wasteful', made: { size: 1 } })).toEqual({ North: { claim: 'wasteful', made: { size: 1 } } })
  })
})
