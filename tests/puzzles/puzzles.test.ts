import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJudge } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'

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
