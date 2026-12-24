import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerWords } from '../../src/app/answer-words'
import { loadPuzzle } from '../../src/puzzle/load'

const seal = loadPuzzle(readFileSync(join(import.meta.dirname, '../fixtures/sealing-cover.yaml'), 'utf8'))
const placeName = (attach: 'size' | 'surface') => (attach === 'size' ? 'thickness' : 'face A')

it('says which part each answer is on, where the player has several', () => {
  const module = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p17-battery-module/puzzle.yaml'), 'utf8'))
  const position = { value: 0.25, datums: ['A', 'D', 'C'].map((letter) => ({ letter })) }
  expect(answerWords(module, { face: { size: { min: 25.95, max: 26.05 } }, 'bolt-hole': { position } })).toBe('Cell: 25.95–26.05 thick. End plate: position diameter 0.25 to A, D, C')
  // The cells have no frame to leave out, and the plates have no size to set.
  expect(answerWords(module, {})).toBe('Cell: as it was. End plate: no frame')
  expect(answerWords(module, { 'bolt-hole': { position } })).toBe('Cell: as it was. End plate: position diameter 0.25 to A, D, C')
})

it('says where a frame is when that is not where it usually goes, so that two tries can be told apart', () => {
  const flat = { value: 0.05, datums: [] }
  expect(answerWords(seal, { face: { flatness: flat } }, false, placeName)).toBe('Flatness 0.05, no datums')
  expect(answerWords(seal, { face: { flatness: { ...flat, attach: 'surface' } } }, false, placeName)).toBe('Flatness 0.05, no datums')
  expect(answerWords(seal, { face: { flatness: { ...flat, attach: 'size' } } }, false, placeName)).toBe('Flatness 0.05, no datums, on the thickness')
  expect(answerWords(seal, {}, false, placeName)).toBe('No frame')
})
