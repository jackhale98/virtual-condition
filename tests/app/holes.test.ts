import { describe, expect, it } from 'vitest'
import { holesAct } from '../../src/app/acts/holes'
import { holesDirector } from '../../src/app/acts/holes-bench'
import type { HolesScene } from '../../src/app/acts/types'
import { entries } from '../../src/app/puzzles'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const at = (value: number, modifier?: 'M'): Answer => ({ count: 4, position: { value, datums: [{ letter: 'A' }], ...(modifier && { modifier }) } })

describe('the lens and the slider', () => {
  // A quarter off a zone of 0.25 is 0.125, which the two once rounded differently.
  it.each<[string, Answer]>([['p08-dowel-cover', at(0.25)], ['p08-dowel-cover', at(0.2, 'M')], ['p11-room-to-drill', { ...at(0, 'M'), size: { min: 10.1, max: 10.6 } }]])('give the same number: %s', (id, answer) => {
    const puzzle = entries.find((e) => e.puzzle.id === id)?.puzzle
    if (!puzzle) throw new Error(`No puzzle ${id}`)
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
