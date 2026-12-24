import { describe, expect, it } from 'vitest'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { shapeOf } from '../../src/drawing/PartDrawing'
import { layoutSlab } from '../../src/drawing/slab-layout'
import type { Control, Part } from '../../src/engine'
import { frame } from '../../src/engine/rules/examples'
import { roundCover, roundSpacer } from '../../src/parts/discs'

const on = (feature: string, controls: Control[]) => controls.map((c, i) => ({ ...c, id: `f${i}`, target: { ...c.target, feature } }))
const flat = (attach: 'surface' | 'size' = 'surface') => frame('flatness', { value: 0.125, diameter: false, attach, datums: [], ...(attach === 'size' && { modifier: 'M' }) })
const parallel = frame('parallelism', { value: 0.125, diameter: false, attach: 'surface' })
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [540, 300], [430, 270], [420, 330]] as const
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const cover = (controls: Control[]) => roundCover({ id: 'cover', size: { min: 7.8, max: 8.2 }, controls: on('face', controls) })
const spacer = (controls: Control[]) => roundSpacer({ id: 'spacer', size: { min: 24.9, max: 25.1 }, controls: on('top', controls) })
const disc = (controls: Control[]) => roundSpacer({ id: 'disc', size: { min: 7.9, max: 8.1 }, across: 210, holes: [{ count: 1, on: 0, size: 60 }, { count: 6, on: 90, size: 9 }, { count: 12, on: 170, size: 8 }], controls: on('top', controls) })
const parts: [string, Part][] = [
  ['disc with no frames', disc([])], ['disc with parallelism', disc([parallel])], ['disc with two frames', disc([parallel, flat()])], ['disc with one on each', disc([parallel, flat('size')])],
  ['cover with no frames', cover([])], ['cover with flatness', cover([flat()])], ['cover with flatness on the thickness', cover([flat('size')])], ['cover with both', cover([flat(), flat('size')])],
  ['spacer with no frames', spacer([])], ['spacer with parallelism', spacer([parallel])], ['spacer with two frames', spacer([parallel, flat()])], ['spacer with one on each', spacer([parallel, flat('size')])],
]

describe.each(parts.flatMap(([what, part]) => sizes.map(([w, h]) => [`${what} at ${w} × ${h}`, part, w, h] as const)))('%s', (_name, part, width, height) => {
  const { boxes, leads } = layoutSlab(part, width, height)
  const named = Object.entries(boxes)

  it('keeps everything on the sheet, clear of the rest, with leaders that are easy to tell apart', () => {
    expect(named.filter(([, b]) => b.x < 0 || b.y < 0 || b.x + b.width > width || b.y + b.height > height)).toEqual([])
    expect(named.flatMap(([a, box], i) => named.slice(i + 1).filter(([, b]) => overlap(box, b)).map(([b]) => `${a} on ${b}`))).toEqual([])
    expect(crowded(leads)).toEqual([])
  })

  it('has a place for every frame', () => {
    for (const { id } of part.controls.filter((c) => c.id.startsWith('f'))) expect(boxes[id]).toBeDefined()
  })
})

describe('a wide thin disc', () => {
  it.each(sizes)('is broken off on both sides, so that it is thick enough to pick, at %i × %i', (width, height) => {
    const { own, breaks, across, note, boxes } = layoutSlab(disc([parallel]), width, height)
    expect(own.box.height).toBeGreaterThan(20)
    expect(breaks).toHaveLength(4)
    expect(across.text).toBe('⌀210 ±0.3')
    expect(note?.lines).toHaveLength(2)
    // The holes are measured from the face and from the middle of the disc.
    expect(note?.frame?.control.segments[0]?.datums.map((d) => d.letter)).toEqual(['A', 'B'])
    expect(boxes['datum B']).toBeDefined()
  })

  it.each([[512, 400], [560, 560], [700, 420]] as const)('has a view of its face with every hole, at the same scale both ways, at %i × %i', (width, height) => {
    const { face, scale } = layoutSlab(disc([parallel]), width, height)
    expect(face?.holes).toHaveLength(19)
    const [share, words] = [face?.share ?? 0, face?.words ?? '']
    expect(Number.isInteger(share)).toBe(true)
    expect(words).toContain(`1:${share}`)
    expect(face?.radius).toBeCloseTo((105 * scale) / share, 6)
  })

  it.each([[512, 400], [470, 236], [390, 260]] as const)('keeps the view of its face where it is when the first frame comes, at %i × %i', (width, height) => {
    const [before, after] = [disc([]), disc([parallel])].map((part) => layoutSlab(part, width, height).face)
    expect(before).toEqual(after)
  })

  it('leaves a plain spacer in one piece', () => {
    const { breaks, face, note } = layoutSlab(spacer([]), 512, 480)
    expect([breaks, face, note]).toEqual([[], undefined, undefined])
  })
})

it('draws a cover and a spacer as flat round plates', () => {
  expect([shapeOf(cover([])), shapeOf(spacer([]))]).toEqual(['slab', 'slab'])
})
