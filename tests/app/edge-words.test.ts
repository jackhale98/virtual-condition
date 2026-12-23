import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createJudge, releaseSteps } from '../../src/engine'
import { lettersOn } from '../../src/app/acts/edge'
import { edgeNotes, edgeStepWords, edgeVerdict } from '../../src/app/acts/edge-words'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const load = (folder: string) => loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles', folder, 'puzzle.yaml'), 'utf8'))
const flush = load('p13-flush-edge')
const proud = load('p14-never-proud')
const profile = (value: number, letters = 'ABC', unequal?: number): Answer =>
  ({ 'profile-of-a-surface': { value, datums: [...letters].map((letter) => ({ letter })), ...(unequal !== undefined && { unequal }) } })

const notes = (answer: Answer) => {
  const part = answerToPart(flush, answer)
  return edgeNotes(part, 'edge', lettersOn(part)).map((n) => n.head)
}
const played = (puzzle: typeof flush, answer: Answer) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  return { note: edgeVerdict(verdict, drawing, 'edge', puzzle.names), steps: releaseSteps(drawing, 'edge', verdict).map((s) => edgeStepWords(s, puzzle.names)) }
}

describe('what the bench says about an edge', () => {
  it('calls the other part by its own name', () => { expect(flush.names).toEqual({ part: 'cover', mate: 'housing' }) })

  it.each([
    ['no frame', {}, ['Loose edge']],
    ['the full frame', profile(0.4), ['0.2 in or out', 'Held in place']],
    ['a zone that is all inside', profile(0.4, 'ABC', 0), ['0 out, 0.4 in', 'Held in place']],
    ['no datums', profile(0.4, ''), ['0.2 in or out', 'Held to nothing']],
    ['one datum', profile(0.4, 'A'), ['0.2 in or out', 'Can slide and turn']],
    ['two datums', profile(0.4, 'AB'), ['0.2 in or out', 'Can slide along B']],
    ['position, which cannot act on an edge', { position: { value: 0.4, datums: [] } }, ['Nothing to act on']],
  ] satisfies [string, Answer, string[]][])('%s', (_name, answer, heads) => { expect(notes(answer)).toEqual(heads) })
})

describe('what the shop says about an edge', () => {
  it('names the step when it is too large', () => {
    const { note, steps } = played(flush, profile(0.6))
    expect(note.title).toBe('Fails by 0.1')
    expect(note.lines.join(' ')).toContain('only 0.3 is allowed')
    expect(steps.at(-1)).toContain('0.1 too large')
  })

  it('says when nothing is left over', () => {
    const { note, steps } = played(flush, profile(0.4))
    expect(note).toMatchObject({ title: 'They all match', tone: 'good' })
    expect(note.lines.join(' ')).toContain('That is all that is allowed')
    expect(steps.at(-1)).toContain('exactly as large as allowed')
  })

  it('shows a good part that a tight drawing throws away', () => {
    const { note } = played(flush, profile(0.2))
    expect(note.title).toBe('Matches, but wasteful')
  })

  it('names the direction that matters when only one is tight', () => {
    expect(played(proud, profile(0.4)).note.lines.join(' ')).toContain('proud')
    expect(played(proud, profile(0.4, 'ABC', 0)).note.title).toBe('They all match')
  })
})
