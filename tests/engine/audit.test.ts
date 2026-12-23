import { describe, expect, it } from 'vitest'
import { checkDrawing, findLoose } from '../../src/engine'
import type { Feature, Part } from '../../src/engine'
import { curvedPlate, frame, located, plate, shaft } from '../../src/engine/rules/examples'

const complete: [string, Part][] = [
  ['plate with holes', plate([located])],
  ['plate with a curved edge', curvedPlate([frame('profile-of-a-surface')])],
  ['shaft', shaft([frame('total-runout')])],
]
const looseFeatures = (part: Part) => findLoose(part).map((l) => l.feature)

describe.each(complete)('under-control audit: %s', (_name, part) => {
  it('finds nothing loose on a complete drawing', () => {
    expect(findLoose(part)).toEqual([])
    expect(checkDrawing(part)).toEqual([])
  })

  it('finds every feature that loses its controls, one at a time', () => {
    for (const feature of part.features) {
      const without = { ...part, controls: part.controls.filter((c) => c.target.feature !== feature.id) }
      expect(looseFeatures(without)).toContain(feature.id)
      expect(checkDrawing(without).map((h) => h.rule)).toContain('uncontrolled')
    }
  })

  it('finds any extra feature that nobody has controlled', () => {
    const extras: Feature[] = [
      { kind: 'plane', id: 'extra', normal: 'x' },
      { kind: 'edge', id: 'extra', stations: [[0, 0]], squareTo: 'face' },
      { kind: 'turned', id: 'extra', size: { min: 1, max: 2 }, length: 5 },
      { kind: 'cylinders', id: 'extra', material: 'internal', centers: [[0, 0]], size: { min: 1, max: 2 }, statedCount: 1, squareTo: 'face' },
    ]
    for (const extra of extras) expect(looseFeatures({ ...part, features: [...part.features, extra] })).toEqual(['extra'])
  })
})

describe('what is still free', () => {
  const detail = (part: Part) => findLoose(part).map((l) => l.detail)
  const datums = (...names: string[]) => names.map((letter) => ({ letter }))

  it.each([
    [[], 'It could still slide or tilt or turn.'],
    [['A'], 'It could still slide or turn.'],
    [['A', 'B'], 'It could still slide.'],
    [['A', 'C'], 'It could still slide.'],
  ])('a curved edge measured from %j', (names, expected) => {
    expect(detail(curvedPlate([frame('profile-of-a-surface', { datums: datums(...names) })]))).toEqual([expected])
  })

  it('two square stops hold an edge without the seating face, though the order is not one the game can judge', () => {
    const part = curvedPlate([frame('profile-of-a-surface', { datums: datums('B', 'C') })])
    expect(detail(part)).toEqual([])
    expect(checkDrawing(part).map((h) => h.rule)).toEqual(['judged-yet'])
  })

  it('a form control on its own holds nothing in place', () => {
    expect(detail(shaft([frame('cylindricity', { datums: [] })]))).toEqual(['It could still slide or tilt.'])
  })

  it('journals that share a common datum must be held to it, not only be round', () => {
    const part = shaft([frame('total-runout')])
    const controls = part.controls.map((c) =>
      c.target.feature === 'left-journal' ? frame('cylindricity', { feature: 'left-journal', datums: [] }) : c)
    expect(findLoose({ ...part, controls })).toEqual([{ feature: 'left-journal', detail: 'It could still slide or tilt.' }])
  })

  it('orientation alone does not locate', () => {
    const square = frame('perpendicularity', { attach: 'surface', diameter: false, datums: datums('A', 'B', 'C') })
    expect(detail(curvedPlate([square]))).toEqual(['It could still slide.'])
  })
})
