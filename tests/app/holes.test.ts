import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { holesAct } from '../../src/app/acts/holes'
import { holesDirector } from '../../src/app/acts/holes-bench'
import type { HolesScene } from '../../src/app/acts/types'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const at = (value: number, modifier?: 'M'): Answer => ({ count: 4, position: { value, datums: [{ letter: 'A' }], ...(modifier && { modifier }) } })

describe('the lens and the slider', () => {
  // A quarter off a zone of 0.25 is 0.125, which the two once rounded differently.
  it.each<[string, Answer]>([['puzzles/p08-dowel-cover/puzzle', at(0.25)], ['puzzles/p08-dowel-cover/puzzle', at(0.2, 'M')], ['tests/fixtures/room-to-drill', { ...at(0, 'M'), size: { min: 10.1, max: 10.6 } }]])('give the same number: %s', (file, answer) => {
    const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, `../../${file}.yaml`), 'utf8'))
    const act = holesAct(puzzle)
    const part = answerToPart(puzzle, answer)
    for (let reach = 0; reach <= 1.001; reach += 0.05) {
      const { scene, sliders } = act.desk(part, 'place', { reach }, false)
      const read = sliders.find((s) => s.key === 'reach')?.readout
      const lens = holesDirector.moment(scene as HolesScene, 0.3).lens(0)
      const number = (words: string | undefined) => Number(/\d+(\.\d+)?/.exec(words ?? '')?.[0])
      expect(number(lens?.caption)).toBe(number(read))
    }
  })
})
