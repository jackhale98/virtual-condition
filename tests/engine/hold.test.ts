import { describe, expect, it } from 'vitest'
import { checkDrawing, edgeHold, patternHold, turnedHold } from '../../src/engine'
import type { Control, Part } from '../../src/engine'
import { curvedPlate, frame, plate, shaft } from '../../src/engine/rules/examples'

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

const profile = (...letters: string[]) => frame('profile-of-a-surface', { value: 0.4, datums: datums(...letters) })
const edges: [string, Control[], ReturnType<typeof edgeHold>][] = [
  ['nothing on the drawing', [], { zoned: false, free: ['x', 'y', 'u', 'v', 'w'] }],
  ['profile to A, B, C', [profile('A', 'B', 'C')], { zoned: true, free: [] }],
  ['profile with no datum', [profile()], { zoned: true, free: ['x', 'y', 'u', 'v', 'w'] }],
  // A alone keeps the band square to the face. It can still slide both ways and turn.
  ['profile to A', [profile('A')], { zoned: true, free: ['x', 'y', 'w'] }],
  ['profile to A, B', [profile('A', 'B')], { zoned: true, free: ['x'] }],
  ['profile to A, C', [profile('A', 'C')], { zoned: true, free: ['y'] }],
  ['profile to B, C', [profile('B', 'C')], { zoned: true, free: [] }],
  ['a datum that is not on the drawing', [profile('A', 'B', 'D')], { zoned: true, free: ['x'] }],
  ['a frame that makes no band', [frame('position', { datums: datums('A', 'B', 'C') })], { zoned: false, free: ['x', 'y', 'u', 'v', 'w'] }],
]

describe('what holds an edge', () => {
  it.each(edges)('%s', (_name, controls, expected) => {
    expect(edgeHold(curvedPlate(controls), 'tested')).toEqual(expected)
  })

  it.each(edges)('agrees with the drawing check: %s', (_name, controls, { zoned, free }) => {
    const hits = checkDrawing(curvedPlate(controls))
    if (zoned && !free.length) expect(hits.filter((h) => h.kind === 'incomplete')).toEqual([])
    else expect(hits).not.toEqual([])
  })
})

const loose = ['x', 'y', 'u', 'v'] as const
const runout = (kind: 'circular-runout' | 'total-runout', value: number, ...letters: string[]) => frame(kind, { value, datums: datums(...letters) })
const surfaces: [string, Control[], Omit<ReturnType<typeof turnedHold>, 'form'>][] = [
  ['nothing on the drawing', [], { ring: undefined, whole: undefined, free: [...loose] }],
  ['total runout to A-B', [runout('total-runout', 0.05, 'A-B')], { ring: undefined, whole: 0.05, free: [] }],
  ['circular runout to A-B', [runout('circular-runout', 0.05, 'A-B')], { ring: 0.05, whole: undefined, free: [] }],
  ['both', [runout('circular-runout', 0.02, 'A-B'), runout('total-runout', 0.05, 'A-B')], { ring: 0.02, whole: 0.05, free: [] }],
  ['total runout with no datum', [runout('total-runout', 0.05)], { ring: undefined, whole: 0.05, free: [...loose] }],
  ['a datum that is not on the drawing', [runout('total-runout', 0.05, 'C')], { ring: undefined, whole: 0.05, free: [...loose] }],
  // It was taken out of the standard, so it holds nothing here.
  ['concentricity', [frame('concentricity', { datums: datums('A-B') })], { ring: undefined, whole: undefined, free: [...loose] }],
]

describe('what holds a surface that turns', () => {
  it.each(surfaces)('%s', (_name, controls, expected) => {
    expect(turnedHold(shaft(controls), 'tested')).toEqual({ form: undefined, ...expected })
  })

  it.each(surfaces)('agrees with the drawing check: %s', (_name, controls, { ring, whole, free }) => {
    const hits = checkDrawing(shaft(controls))
    if ((ring !== undefined || whole !== undefined) && !free.length) expect(hits).toEqual([])
    else expect(hits).not.toEqual([])
  })

  const itself = frame('cylindricity', { attach: 'surface', diameter: false, datums: [], value: 0.02 })
  it('cylindricity holds its shape, and ties it to nothing', () => {
    expect(turnedHold(shaft([itself]), 'tested')).toEqual({ ring: undefined, whole: undefined, form: 0.02, free: [...loose] })
    expect(checkDrawing(shaft([itself])).map((h) => h.rule)).toEqual(['uncontrolled'])
    expect(turnedHold(shaft([itself, runout('circular-runout', 0.05, 'A-B')]), 'tested')).toEqual({ ring: 0.05, whole: undefined, form: 0.02, free: [] })
    expect(checkDrawing(shaft([itself, runout('circular-runout', 0.05, 'A-B')]))).toEqual([])
  })

  it.each([
    ['a datum', { datums: datums('A-B') }, 'form-no-datums'],
    ['a diameter symbol', { diameter: true }, 'no-diameter-symbol'],
    ['a modifier', { modifier: 'M' }, 'modifier-needs-size'],
    ['a modifier on the size dimension', { modifier: 'M', attach: 'size' }, 'judged-yet'],
  ] as const)('cylindricity takes no %s', (_name, wrong, rule) => {
    const own = frame('cylindricity', { attach: 'surface', diameter: false, datums: [], value: 0.02, ...wrong } as Parameters<typeof frame>[1])
    expect(checkDrawing(shaft([own, runout('total-runout', 0.05, 'A-B')])).map((h) => h.rule)).toContain(rule)
  })
})
