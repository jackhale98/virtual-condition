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
const parts: [string, Part][] = [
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

it('draws a cover and a spacer as flat round plates', () => {
  expect([shapeOf(cover([])), shapeOf(spacer([]))]).toEqual(['slab', 'slab'])
})
