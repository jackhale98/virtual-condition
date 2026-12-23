import { describe, expect, it } from 'vitest'
import { checkDrawing, patternHold } from '../../src/engine'
import type { Control, Part } from '../../src/engine'
import { frame, plate } from '../../src/engine/rules/examples'

const datums = (...names: string[]) => names.map((letter) => ({ letter }))
const position = (options = {}) => frame('position', { value: 0.2, modifier: 'M', ...options })
const square = frame('perpendicularity', { value: 0.2 })

const cases: [string, Control[], number, ReturnType<typeof patternHold>][] = [
  ['nothing on the drawing', [], 4, { covered: 4, located: 'no', square: 'no' }],
  ['position to A', [position()], 4, { covered: 4, located: 'round', square: 'round' }],
  ['no count', [position()], 1, { covered: 1, located: 'round', square: 'round' }],
  ['a count that is too high', [position()], 6, { covered: 4, located: 'round', square: 'round' }],
  ['no datum', [position({ datums: [] })], 4, { covered: 4, located: 'round', square: 'no' }],
  ['a datum that is not on the drawing', [position({ datums: datums('D') })], 4, { covered: 4, located: 'round', square: 'no' }],
  ['itself as datum', [position({ datums: datums('B') })], 4, { covered: 4, located: 'round', square: 'no' }],
  ['no diameter symbol', [position({ diameter: false })], 4, { covered: 4, located: 'one-way', square: 'one-way' }],
  ['perpendicularity only', [square], 4, { covered: 4, located: 'no', square: 'round' }],
  ['perpendicularity with no datum to be square to', [frame('perpendicularity', { value: 0.5, datums: [] })], 4, { covered: 4, located: 'no', square: 'no' }],
  ['perpendicularity with no diameter symbol', [frame('perpendicularity', { value: 0.2, diameter: false })], 4, { covered: 4, located: 'no', square: 'one-way' }],
  ['position without a datum, plus perpendicularity', [position({ datums: [] }), square], 4, { covered: 4, located: 'round', square: 'round' }],
  ['attached to the surface', [position({ attach: 'surface' })], 4, { covered: 4, located: 'no', square: 'no' }],
]

describe('what holds each member of a pattern', () => {
  it.each(cases)('%s', (_name, controls, count, expected) => {
    expect(patternHold(plate(controls, { count }), 'tested')).toEqual(expected)
  })

  // The live view and the audit must never tell the player different things.
  it.each(cases)('agrees with the drawing check: %s', (_name, controls, count, hold) => {
    const part: Part = plate(controls, { count })
    const complete = hold.covered === 4 && count <= 4 && hold.located === 'round' && hold.square === 'round'
    if (complete) expect(checkDrawing(part).filter((h) => h.kind === 'incomplete')).toEqual([])
    else expect(checkDrawing(part)).not.toEqual([])
  })

  it('refuses a feature that is not a pattern', () => {
    expect(() => patternHold(plate([]), 'face')).toThrow(/no cylinders/)
  })
})
