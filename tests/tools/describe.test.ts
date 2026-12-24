import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { loadPuzzle } from '../../src/puzzle/load'
import { describeDrawn } from '../../tools/describe'

const read = (id: string) => loadPuzzle(readFileSync(join(import.meta.dirname, `../../puzzles/${id}/puzzle.yaml`), 'utf8'))

it('only says that there is no frame where the player could have drawn one', () => {
  const size = { min: 25.95, max: 26.05 }
  // The cell takes no frame at all. The end plate needs one.
  expect(describeDrawn(read('p17-battery-module'), { face: { size } })).toBe('cell: 25.95–26.05 thick, end plate: no frame')
  const bucket = read('p01-bucket-pin')
  expect(describeDrawn(bucket, bucket.reference)).toBe('⌀39.95–40.10 no frame')
})
