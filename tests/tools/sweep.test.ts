import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadPuzzle } from '../../src/puzzle/load'
import { explain } from '../../tools/explain'
import { followed, sweep } from '../../tools/sweep'
import { createJudge } from '../../src/engine'
import { answerToPart, answerToParts } from '../../src/puzzle/load'

const load = (id: string) => loadPuzzle(readFileSync(join(import.meta.dirname, id.startsWith('p') ? `../../puzzles/${id}/puzzle.yaml` : `../fixtures/${id}.yaml`), 'utf8'))

describe('sweep', () => {
  const dowels = sweep(load('p08-dowel-cover'))

  it('finds the reference answer among those that solve the puzzle', () => {
    expect(dowels.forms.filter((f) => f.solved).map((f) => f.words)).toContain('4X position ⌀v Ⓜ A')
  })

  it('finds where each kind of answer stops working', () => {
    const at = (words: string) => dowels.forms.find((f) => f.words === words)
    expect(at('4X position ⌀v Ⓜ A')?.solved?.max).toBe(0.2)
    expect(at('4X position ⌀v A')).toMatchObject({ solved: undefined, wasteful: { max: 0.2 } })
  })

  // Wasteful at one step and jamming at the next, with everything that solves the puzzle in between.
  it('follows every change between two steps, not only the first that it meets', () => {
    const outcome = (value: number) => (value < 0.0755 ? 'wasteful' : value < 0.0805 ? 'solved' : 'jams')
    const found = followed([0, 0.05, 0.075, 0.1, 0.125], (value) => ({ value, outcome: outcome(value) }))
    const solved = found.filter((f) => f.outcome === 'solved').map((f) => f.value)
    expect([Math.min(...solved), Math.max(...solved)]).toEqual([0.076, 0.08])
    expect(Math.min(...found.filter((f) => f.outcome === 'jams').map((f) => f.value))).toBe(0.081)
    expect(found.length).toBeLessThan(20)
  })

  it('tries mistakes too, and says which rule stops them', () => {
    expect(dowels.sentBack.map((s) => s.rule)).toEqual(expect.arrayContaining(['count-matches', 'uncontrolled', 'position-on-size', 'zero-needs-modifier']))
    expect(dowels.tried).toBeGreaterThan(1000)
  })

  it('tries two frames together', () => {
    expect(dowels.forms.some((f) => f.words.includes(' + '))).toBe(true)
  })

  it('finds no answer that beats the reference', () => {
    expect(dowels.better).toEqual([])
  })
})

describe('a sweep where only the datums can be changed', () => {
  const hinge = sweep(load('p04-aileron-hinge'))
  it('tries every order of the letters and nothing else', () => {
    // None, one of three, two of them and all three, in every order.
    expect(hinge.tried).toBe(1 + 3 + 6 + 6)
    expect(hinge.sentBack.every((s) => s.rule === 'uncontrolled')).toBe(true)
  })
  it('finds one order that works', () => {
    expect(hinge.forms).toHaveLength(1)
    expect(hinge.forms[0]?.example.position?.datums.map((d) => d.letter)).toEqual(['A', 'C', 'B'])
    expect(hinge.better).toEqual([])
  })
})

describe('a sweep of quotes', () => {
  it('tries those and nothing else, because the player cannot draw', () => {
    const { tried, forms, better } = sweep(load('p12-fuel-rail'))
    expect([tried, better]).toEqual([3, []])
    expect(forms.map((f) => [f.words, f.solved ? 'solved' : 'wasteful'])).toEqual([['position ⌀0.6 Ⓛ A', 'solved'], ['position ⌀0.5 A', 'wasteful']])
  })
})

describe('the calculation in the packet', () => {
  it.each(['p04-aileron-hinge', 'p05-survey-laser', 'p08-dowel-cover', 'p12-fuel-rail', 'p13-wing-panel', 'flush-edge', 'never-proud', 'p15-printer-drum', 'p16-feed-pump', 'p17-battery-module', 'p18-turbocharger'])('ends with the margin the judge gives: %s', (id) => {
    const puzzle = load(id)
    const judge = createJudge(puzzle.problem)
    for (const answer of [puzzle.reference, ...puzzle.expect.map((e) => e.answer)]) {
      const parts = answerToParts(puzzle, answer)
      const verdict = judge(...parts)
      if (verdict.margin === undefined) continue
      // How a bracket lies is found by pushing a real one against real stops, which leaves less than a millionth of a micron.
      expect(Math.min(...explain(puzzle.problem, ...parts).map((c) => c.margin))).toBeCloseTo(verdict.margin, id === 'p04-aileron-hinge' ? 8 : 9)
    }
  })

  it('says which surface each part of it is about, where there are several', () => {
    const asks = (id: string) => { const puzzle = load(id); return explain(puzzle.problem, answerToPart(puzzle, puzzle.reference)).map((c) => c.asks) }
    expect(asks('p16-feed-pump')).toEqual(['The seal seat may move 0.05 at most, at any one ring.', 'The drum may move 0.08 at most, over its whole length.'])
    expect(asks('p15-printer-drum')).toEqual(['The surface may move 0.04 at most, over its whole length.'])
  })

  it('shows its working', () => {
    const puzzle = load('p08-dowel-cover')
    const [calculation] = explain(puzzle.problem, puzzle.problem.reference)
    expect(calculation?.steps.map((s) => s.sum)).toEqual(['10 + 0.1 = 10.1', '10.3 − 0.2 = 10.1', '10.1 − 10.1 = 0'])
  })
})
