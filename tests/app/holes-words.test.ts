import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJudge, releaseSteps } from '../../src/engine'
import type { Note } from '../../src/app/words'
import { boundsNotes, stepWords, verdictNote } from '../../src/app/acts/holes-words'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p08-dowel-cover/puzzle.yaml'), 'utf8'))
const judge = createJudge(puzzle.problem)
const A = [{ letter: 'A' }]
const at = (position: Partial<NonNullable<Answer['position']>>, count: number | undefined = 4): Answer =>
  ({ ...(count && { count }), position: { value: 0.2, datums: A, ...position } })

describe('live notes', () => {
  const notes = (answer: Answer, size = 10.4) => boundsNotes(answerToPart(puzzle, answer), 'holes', size).map((n) => `${n.head} | ${n.body}`)

  it('shows the bonus sum as the hole grows', () => {
    expect(notes(at({ modifier: 'M' }))[0]).toMatch(/^⌀0.3 zone \| 0.2 stated \+ 0.1 bonus/)
    expect(notes(at({ modifier: 'M' }), 10.3)[0]).toMatch(/^⌀0.2 zone \| 0.2 stated.*no bonus/i)
  })

  it('names the boundary the way the standard does for each modifier', () => {
    expect(notes(at({ modifier: 'M' }))[1]).toBe('⌀10.1 always clear | Virtual condition: ⌀10.3 less 0.2.')
    expect(notes(at({}))[1]).toBe('⌀10.1 always clear | Inner boundary: ⌀10.3 less 0.2.')
    expect(notes(at({ modifier: 'L' }))[1]).toBe('⌀9.9 always clear | Resultant condition: ⌀10.3 less 0.4.')
  })

  it.each<[string, Answer, RegExp]>([
    ['nothing on the drawing', {}, /nothing holds/i],
    ['no count', at({ modifier: 'M' }, 0), /only 1 of 4/i],
    ['count too low', at({ modifier: 'M' }, 3), /only 3 of 4/i],
    ['count too high', at({ modifier: 'M' }, 6), /6.*4 holes/i],
    ['no datum', at({ datums: [] }), /lean/i],
    ['no diameter symbol', at({ diameter: false }), /one way/i],
    ['on the surface', at({ attach: 'surface' }), /surface/i],
    ['perpendicularity only', { count: 4, perpendicularity: { value: 0.2, datums: A } }, /within ⌀0.2.*anywhere/i],
    ['perpendicularity with no datum', { count: 4, perpendicularity: { value: 0.5, datums: [] } }, /square to.*lean.*anywhere/i],
    ['perpendicularity with no diameter symbol', { count: 4, perpendicularity: { value: 0.5, datums: A, diameter: false } }, /one way.*anywhere/i],
  ])('says what is loose: %s', (_name, answer, words) => {
    expect(notes(answer).join(' ')).toMatch(words)
  })

  it('never says a hole stays upright when the frame names no datum', () => {
    expect(notes({ count: 4, perpendicularity: { value: 0.5, datums: [], diameter: false } }).join(' ')).not.toMatch(/upright/i)
  })

  it('tells how far a hole may lean', () => {
    const lean = (answer: Answer) => boundsNotes(answerToPart(puzzle, answer), 'holes', 10.4, 'lean').map((n) => `${n.head} | ${n.body}`).join(' ')
    expect(lean(at({ modifier: 'M' }))).toMatch(/both ends/i)
    // 0.1 stated at MMC, plus 0.1 because the hole is 10.4 and not 10.3.
    expect(lean({ ...at({ modifier: 'M' }), perpendicularity: { value: 0.1, modifier: 'M', datums: A } })).toMatch(/lean of 0.2/i)
  })

  it('describes the face and the outline from the locked frames', () => {
    const [[outline], [face]] = (['outline', 'face'] as const).map((view) => boundsNotes(answerToPart(puzzle, at({})), 'holes', 10.4, view)) as [Note[], Note[]]
    expect(outline?.head).toBe('0.5 in or out')
    expect(face?.head).toBe('Flat within 0.05')
  })

  it('says nothing is loose on a complete drawing', () => {
    expect(notes(at({ modifier: 'M' })).join(' ')).not.toMatch(/loose|only|lean|slide|anywhere|nothing holds/i)
  })
})

describe('the note from the shop', () => {
  const note = (answer: Answer) => {
    const drawing = answerToPart(puzzle, answer)
    return verdictNote(judge(drawing), drawing, 'holes', puzzle.names)
  }

  it('says by how much it fails and which part it made', () => {
    const { title, lines } = note(at({ modifier: 'M', value: 0.3 }))
    expect(title).toBe('Fails by 0.1')
    // Smallest holes, each at the edge of its zone: half of 0.3.
    expect(lines.join(' ')).toMatch(/⌀10.3.*0.15/)
  })

  it('keeps the third decimal when the miss is tiny', () => {
    expect(note(at({ modifier: 'M', value: 0.201 })).title).toBe('Fails by 0.001')
  })

  it('names the share of good covers scrapped', () => {
    const { title, lines } = note(at({}))
    expect(title).toBe('Fits, but wasteful')
    expect(lines.join(' ')).toMatch(/7 of every 100/)
  })

  it('says how much room is left when solved', () => {
    expect(note(at({ modifier: 'M' })).lines.join(' ')).toMatch(/just touches/)
  })

  it('gives the reason when sent back, and never blames the player for a limit of the game', () => {
    expect(note(at({ modifier: 'M' }, 0)).lines.join(' ')).toMatch(/covers 1 of 4/)
    const unsupported = note({ ...at({ modifier: 'M' }), perpendicularity: { value: 0.1, datums: [], attach: 'surface' } })
    expect(unsupported.title).toBe('Sent back')
    const limit = note({ ...at({ modifier: 'M' }), perpendicularity: { value: 0.1, datums: A, attach: 'surface' } })
    expect(limit.title).toBe('The game can’t judge this yet')
  })
})

// Nothing but the file should tell one puzzle's words from another's.
describe('a puzzle with other parts', () => {
  const text = readFileSync(join(import.meta.dirname, '../../puzzles/p08-dowel-cover/puzzle.yaml'), 'utf8')
  const other = loadPuzzle(text.replace('called: dowel', 'called: stud').replaceAll(/\bcover\b(?=[:,\]\n])/g, 'motor-plate'))
  const judgeOther = createJudge(other.problem)

  it('is described with its own names throughout', () => {
    expect(other.names).toEqual({ part: 'motor plate', mate: 'stud' })
    for (const answer of [at({ modifier: 'M' }), at({}), at({ modifier: 'M', value: 0.3 }), at({ modifier: 'M' }, 6)]) {
      const drawing = answerToPart(other, answer)
      const verdict = judgeOther(drawing)
      const words = [
        ...verdictNote(verdict, drawing, 'holes', other.names).lines, ...boundsNotes(drawing, 'holes', 10.4).map((n) => n.body),
        ...releaseSteps(drawing, 'holes', verdict).map((step) => stepWords(step, other.names)),
      ].join(' ')
      expect(words).not.toMatch(/dowel|\bcover\b/i)
      if (verdict.outcome === 'jams') expect(words).toMatch(/motor plate.*studs/)
    }
  })
})

describe('the words under each step', () => {
  const words = (answer: Answer) => {
    const drawing = answerToPart(puzzle, answer)
    return releaseSteps(drawing, 'holes', judge(drawing)).map((step) => stepWords(step, puzzle.names))
  }

  it('uses the numbers of this release', () => {
    const jams = words(at({ modifier: 'M', value: 0.3 }))
    expect(jams[0]).toMatch(/datum A.*3 of its 6/)
    expect(jams[1]).toMatch(/⌀10,/)
    expect(jams[2]).toMatch(/stops on top/)
    expect(jams[3]).toMatch(/overlap is 0.1 on diameter/)
  })

  it('says touching, spare or scrapped as each case needs', () => {
    expect(words(at({ modifier: 'M' })).at(-1)).toMatch(/just touch/)
    expect(words(at({ modifier: 'M', value: 0.05 })).join(' ')).toMatch(/0.15 to spare/)
    expect(words(at({})).at(-1)).toMatch(/scrapped/)
  })
})
