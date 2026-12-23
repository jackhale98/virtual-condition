import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJudge, findLoose } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

/** The answer with one thing missing at a time: a frame, a datum reference or the count. */
function weakened(answer: Answer): [string, Answer][] {
  const { count, ...frames } = answer
  const found: [string, Answer][] = count === undefined ? [] : [['no count', { ...frames }]]
  for (const [name, frame] of Object.entries(frames)) {
    if (!frame) continue
    found.push([`no ${name}`, { ...answer, [name]: undefined }])
    frame.datums.forEach((datum, i) => {
      found.push([`${name} without datum ${datum.letter}`, { ...answer, [name]: { ...frame, datums: frame.datums.filter((_, j) => j !== i) } }])
    })
  }
  return found
}

const root = join(import.meta.dirname, '../../puzzles')

for (const folder of readdirSync(root)) {
  const puzzle = loadPuzzle(readFileSync(join(root, folder, 'puzzle.yaml'), 'utf8'))
  const judge = createJudge(puzzle.problem)

  describe(puzzle.id, () => {
    it('lives in a folder with its own name and has a review record', () => {
      expect(puzzle.id).toBe(folder)
      expect(existsSync(join(root, folder, 'review.yaml'))).toBe(true)
    })

    it('is solved by its reference answer, with a full score', () => {
      const verdict = judge(answerToPart(puzzle, puzzle.reference))
      expect(verdict.outcome).toBe('solved')
      expect(verdict.score).toBe(1)
    })

    it('gives the player a complete drawing apart from their own feature', () => {
      const open = puzzle.problem.parts.flatMap((part) => findLoose(part).map((l) => `${part.id}/${l.feature}`))
      expect(open).toEqual([`${puzzle.player.part}/${puzzle.player.feature}`])
    })

    // Every frame, datum and count in a reference answer is there because the part needs it.
    it.each(weakened(puzzle.reference))('never passes when under-controlled: %s', (_name, answer) => {
      const verdict = judge(answerToPart(puzzle, answer))
      expect(verdict.outcome).toBe('sent-back')
      expect(verdict.score).toBeUndefined()
    })

    it.each(puzzle.expect.map((e) => [JSON.stringify(e.answer), e] as const))('%s', (_name, expected) => {
      const verdict = judge(answerToPart(puzzle, expected.answer))
      expect(verdict.outcome).toBe(expected.outcome)
      if (expected.rule) expect(verdict.rules.map((r) => r.rule)).toContain(expected.rule)
      if (expected.margin !== undefined) expect(verdict.margin).toBeCloseTo(expected.margin, 6)
      expect(verdict.score ?? 0).toBeLessThanOrEqual(1)
      expect(Boolean(verdict.worst)).toBe(expected.outcome !== 'sent-back')
    })
  })
}
