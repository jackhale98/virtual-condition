import { describe, expect, it } from 'vitest'
import { layoutBore } from '../../src/drawing/bore-layout'
import type { Box } from '../../src/drawing/layout'
import { shapeOf } from '../../src/drawing/PartDrawing'
import { layoutRod } from '../../src/drawing/rod-layout'
import type { Control, Vec2 } from '../../src/engine'
import { frame } from '../../src/engine/rules/examples'
import { bossWithBore } from '../../src/parts/bores'
import { plateWithBoss, roundRod } from '../../src/parts/rods'
import { crowded } from '../../src/drawing/leaders'

const on = (feature: string, controls: Control[]) => controls.map((c) => ({ ...c, target: { ...c.target, feature } }))
const surface = (c: Control): Control => ({ ...c, target: { ...c.target, attach: 'surface' } })
const straight = frame('straightness', { value: 0.125, modifier: 'M', attach: 'size', diameter: true, datums: [] })
const square = frame('perpendicularity', { value: 0.125, modifier: 'M' })
const place = frame('position', { value: 0.125, modifier: 'M', datums: [...'ABC'].map((letter) => ({ letter, boundary: 'M' as const })) })
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [540, 300], [430, 270], [420, 330]] as const
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = ([x, y]: Vec2, b: Box) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height

type Laid = { name: string; width: number; height: number; boxes: Record<string, Box>; leads: Record<string, Vec2[]>; view: Box; over: readonly string[] }
const rods = ([['no frames', []], ['straightness', [straight]], ['straightness on the surface', [surface(straight)]], ['one on each', [straight, surface({ ...straight, id: 'second' })]], ['two frames', [straight, square]]] as [string, Control[]][])
  .flatMap(([what, controls]) => sizes.map(([width, height]): Laid => {
    const { boxes, leads, own } = layoutRod(roundRod({ id: 'rod', size: { min: 9.95, max: 10.05 }, controls: on('outside', controls) }), width, height)
    return { name: `rod with ${what} at ${width} × ${height}`, width, height, boxes, leads, view: own.box, over: [] }
  }))
const bosses = ([['no frames', []], ['perpendicularity', [square]], ['two frames', [place, square]], ['a frame on the surface', [surface(square)]]] as [string, Control[]][])
  .flatMap(([what, controls]) => sizes.map(([width, height]): Laid => {
    const { boxes, leads, front, onSurface } = layoutBore(plateWithBoss({ id: 'plate', boss: { min: 11.9, max: 12.05 }, controls: on('boss', controls) }), width, height)
    // On a narrow sheet, frames that point at the boss itself sit over the view, as they do for a bore.
    const over = onSurface.filter((f) => overlap(boxes[f.control.id] as Box, front)).map((f) => f.control.id)
    return { name: `boss with ${what} at ${width} × ${height}`, width, height, boxes, leads, view: front, over }
  }))

describe.each([...rods, ...bosses].map((l) => [l.name, l] as const))('%s', (_name, { width, height, boxes, leads, view, over }) => {
  const named = Object.entries(boxes).filter(([name]) => !over.includes(name))

  it('keeps everything on the sheet', () => {
    const out = Object.entries(boxes).filter(([, b]) => b.x < 0 || b.y < 0 || b.x + b.width > width || b.y + b.height > height)
    expect(out).toEqual([])
  })

  it('keeps callouts clear of each other and of the part', () => {
    expect(named.flatMap(([a, box], i) => named.slice(i + 1).filter(([, b]) => overlap(box, b)).map(([b]) => `${a} on ${b}`))).toEqual([])
  })

  it('runs every leader clear of the callouts', () => {
    const words = named.filter(([, b]) => b !== view && !(b.x === view.x && b.y === view.y))
    for (const [name, points] of Object.entries(leads)) {
      const hits = new Set<string>()
      for (const [i, b] of points.entries()) {
        const a = points[i - 1] ?? b
        for (let u = 0; u <= 1; u += 0.04) for (const [n, box] of words) if (inside([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], box)) hits.add(n)
      }
      expect([name, [...hits]]).toEqual([name, []])
    }
  })
})

describe('leaders on the sheets of rods and bosses', () => {
  it.each([...rods, ...bosses].map((l) => [l.name, l] as const))('are easy to tell apart: %s', (_name, { leads }) => { expect(crowded(leads)).toEqual([]) })
})

describe('choosing a drawing', () => {
  it('tells a rod, a boss and a bore apart', () => {
    const size = { min: 10, max: 10.1 }
    expect(shapeOf(roundRod({ id: 'rod', size, controls: [] }))).toBe('rod')
    expect(shapeOf(plateWithBoss({ id: 'plate', boss: size, controls: [] }))).toBe('boss')
    expect(shapeOf(bossWithBore({ id: 'bushing', boss: { min: 20, max: 20.2 }, bore: size, controls: [] }))).toBe('bore')
  })
})
