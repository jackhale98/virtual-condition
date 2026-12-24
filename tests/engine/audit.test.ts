import { describe, expect, it } from 'vitest'
import { checkDrawing, findLoose } from '../../src/engine'
import type { Feature, Part } from '../../src/engine'
import { curvedPlate, frame, located, plate, shaft, spacer } from '../../src/engine/rules/examples'
import { roundSpacer } from '../../src/parts/discs'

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
      { kind: 'turned', id: 'extra', size: { min: 1, max: 2 }, length: { min: 4.9, max: 5.1 } },
      { kind: 'cylinders', id: 'extra', material: 'internal', centers: [[0, 0]], size: { min: 1, max: 2 }, statedCount: 1, squareTo: 'face' },
    ]
    for (const extra of extras) expect(looseFeatures({ ...part, features: [...part.features, extra] })).toEqual(['extra'])
  })
})

describe('the sizes that no frame gives', () => {
  const plates: [string, Part][] = [['holes', plate([located])], ['a curved edge', curvedPlate([frame('profile-of-a-surface')])]]

  it.each(plates)('a plate with %s must say how thick it is', (_name, part) => {
    const { thickness, ...without } = part
    expect(thickness).toBeDefined()
    expect(findLoose(without)).toEqual([{ feature: 'face', detail: 'Nothing says how thick the part is.' }])
    expect(checkDrawing(without).map((h) => h.rule)).toEqual(['uncontrolled'])
  })

  it('pins must say how far they stand out', () => {
    const part = plate([located])
    const pins = (height?: { min: number; max: number }): Part => ({
      ...part, features: part.features.map((f) => (f.kind === 'cylinders' ? { ...f, material: 'external' as const, ...(height && { height }) } : f)),
    })
    expect(findLoose(pins())).toEqual([{ feature: 'tested', detail: 'Nothing says how far it stands out.' }])
    expect(findLoose(pins({ min: 25.5, max: 26.5 }))).toEqual([])
  })

  it('every surface that turns must say how long it is', () => {
    const part = shaft([frame('total-runout')])
    const without = (id: string): Part => ({ ...part, features: part.features.map((f) => {
      if (f.id !== id || f.kind !== 'turned') return f
      const { length, ...rest } = f
      expect(length).toBeDefined()
      return rest
    }) })
    for (const { id } of part.features) {
      expect(findLoose(without(id))).toEqual([{ feature: id, detail: 'Nothing says how long it is.' }])
      expect(checkDrawing(without(id)).map((h) => h.rule)).toEqual(['uncontrolled'])
    }
  })

  it('lengths must be in order too', () => {
    const part = shaft([frame('total-runout')])
    const wrong = { ...part, features: part.features.map((f) => (f.kind === 'turned' && f.id === 'tested' ? { ...f, length: { min: 80, max: 79 } } : f)) }
    expect(checkDrawing(wrong)).toMatchObject([{ rule: 'size-limits-in-order', feature: 'tested' }])
  })

  it('limits must be in order there too', () => {
    for (const thickness of [{ min: 14, max: 14 }, { min: 14.2, max: 13.8 }, { min: 0, max: 14 }]) {
      expect(checkDrawing({ ...plate([located]), thickness }).map((h) => h.rule)).toContain('size-limits-in-order')
    }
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

describe('holes that are only drawn, and placed by a general profile', () => {
  const drilled = { ...spacer([]), looks: { general: 0.5, holes: [{ at: [0, 0] as const, radius: 9 }] } }
  const axis = { letter: 'B', feature: 'outside', attach: 'size' } as const

  it('are loose while no datum says where they are across the part', () => {
    expect(findLoose(drilled)).toEqual([{ feature: 'holes', detail: 'Nothing on the drawing controls where they are.' }])
    expect(checkDrawing(drilled).map((h) => h.rule)).toContain('uncontrolled')
  })

  it('are held once the outside is a datum too', () => {
    expect(findLoose({ ...drilled, datumFeatures: [...drilled.datumFeatures, axis] })).toEqual([])
  })

  it('are held on every disc that comes with holes, and a plain spacer keeps its one datum', () => {
    const made = (holes?: { count: number; on: number; size: number }[]) => roundSpacer({ id: 'disc', size: { min: 9, max: 9.5 }, holes, controls: [] })
    const [disc, plain] = [made([{ count: 6, on: 30, size: 4 }]), made()]
    expect([findLoose(disc), findLoose(plain)]).toEqual([[], []])
    expect([disc, plain].map((p) => p.datumFeatures.map((d) => d.letter).join(''))).toEqual(['AB', 'A'])
  })
})
