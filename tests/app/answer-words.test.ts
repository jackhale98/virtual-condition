import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerWords } from '../../src/app/answer-words'
import { loadPuzzle } from '../../src/puzzle/load'

const seal = loadPuzzle(readFileSync(join(import.meta.dirname, '../fixtures/sealing-cover.yaml'), 'utf8'))
const placeName = (attach: 'size' | 'surface') => (attach === 'size' ? 'thickness' : 'face A')

it('says where a frame is when that is not where it usually goes, so that two tries can be told apart', () => {
  const flat = { value: 0.05, datums: [] }
  expect(answerWords(seal, { face: { flatness: flat } }, false, placeName)).toBe('Flatness 0.05, no datums')
  expect(answerWords(seal, { face: { flatness: { ...flat, attach: 'surface' } } }, false, placeName)).toBe('Flatness 0.05, no datums')
  expect(answerWords(seal, { face: { flatness: { ...flat, attach: 'size' } } }, false, placeName)).toBe('Flatness 0.05, no datums, on the thickness')
  expect(answerWords(seal, {}, false, placeName)).toBe('No frame')
})
