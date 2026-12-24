import { describe, expect, it } from 'vitest'
import { checkFolder, handbookPages, puzzleFolders } from '../../tools/files'

// The same check as `npm run puzzle:check`. tests/tools/check.test.ts proves that it catches mistakes.
describe('puzzles', () => {
  it.each(puzzleFolders())('%s has nothing to put right', (folder) => {
    expect(checkFolder(folder).problems).toEqual([])
    // The robot wrist tries 106,623 answers, which takes 17 s alone and over 30 s on a busy computer.
  }, 90_000)
})

describe('handbook pages', () => {
  it.each(handbookPages().map((p) => [p.page.id, p] as const))('%s has a sound review record', (_id, { problems }) => {
    expect(problems).toEqual([])
  })
})
