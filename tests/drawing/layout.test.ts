import { describe, expect, it } from 'vitest'
import { frame, located, plate as testPlate } from '../../src/engine/rules/examples'
import type { Control, Part, Vec2 } from '../../src/engine'
import { type Box, layoutPlate } from '../../src/drawing/layout'
import { plateWithHoles, plateWithPins } from '../../src/parts/plates'

const make = (controls: Control[], kind = plateWithHoles, rect: Vec2 = [80, 80]): Part =>
  kind({ id: 'p', rect, size: { min: 10.3, max: 10.5 }, statedCount: 4, controls: controls.map((c) => ({ ...c, target: { ...c.target, feature: kind === plateWithHoles ? 'holes' : 'pins' } })) })
const three = ['A', 'B', 'C'].map((letter) => ({ letter, boundary: 'M' as const }))
const wide = frame('position', { value: 0.125, modifier: 'M', datums: three })

const parts: [string, Part][] = [
  ['no frames', make([])],
  ['one frame', make([located])],
  ['two frames', make([located, frame('perpendicularity', { value: 0.05 })])],
  ['a long frame', make([wide])],
  ['frames on the surface', make([frame('position', { attach: 'surface' }), frame('perpendicularity', { attach: 'surface' })])],
  ['pins', make([located], plateWithPins)],
  ['a wide plate', make([located], plateWithHoles, [96, 44])],
  ['a tall plate', make([located], plateWithHoles, [44, 96])],
  ['wide, with pins', make([located], plateWithPins, [96, 44])],
]
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 330], [460, 344]] as const
const all = parts.flatMap(([name, part]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, part, w, h] as const))

const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('drawing layout', () => {
  it.each(all)('draws the plate and its holes to the same scale both ways: %s', (_name, part, width, height) => {
    const { front, side, holes, scale } = layoutPlate(part, width, height)
    const edge = part.features.find((f) => f.kind === 'edge')
    const [x, y] = edge?.stations[0] as Vec2
    expect(front.width).toBeCloseTo(2 * x * scale, 6)
    expect(front.height).toBeCloseTo(2 * y * scale, 6)
    expect(side.height).toBe(front.height)
    const xs = holes.map((h) => h[0])
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(front.x + front.width / 2, 6)
  })

  it.each(all)('keeps everything on the sheet: %s', (_name, part, width, height) => {
    const { boxes } = layoutPlate(part, width, height)
    for (const box of Object.values(boxes)) {
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(box.y + box.height).toBeLessThanOrEqual(height)
    }
  })

  it.each(all)('keeps callouts clear of each other: %s', (_name, part, width, height) => {
    const { boxes } = layoutPlate(part, width, height)
    const names = Object.keys(boxes).filter((n) => n !== 'plate')
    for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
      expect([a, b, overlap(boxes[a] as Box, boxes[b] as Box)]).toEqual([a, b, false])
    }
  })

  it.each(all)('runs the profile leader clear of its frame and of the holes: %s', (_name, part, width, height) => {
    const { profile, holes, front, pattern, scale } = layoutPlate(part, width, height)
    if (!profile) return
    const nearest = Math.min(...holes.map(([x]) => Math.abs(x - profile.lead)))
    expect(profile.lead).toBeGreaterThan(profile.x + profile.shape.width + 12)
    expect(profile.lead).toBeLessThan(front.x + front.width)
    expect(nearest).toBeGreaterThan((pattern.size.max / 2) * scale + 4)
  })

  // The outline's profile frame means nothing without them, and nothing else limits the thickness.
  it.each(parts)('gives every size a real drawing needs: %s', (_name, part) => {
    const { boxes, sizes, outer } = layoutPlate(part, 512, 480)
    expect(Object.keys(boxes)).toEqual(expect.arrayContaining(['across holes', 'up holes', 'width', 'height', 'thickness']))
    const edge = part.features.find((f) => f.kind === 'edge')?.stations[0] as Vec2
    expect([outer.across, outer.up]).toEqual([2 * edge[0], 2 * edge[1]])
    const pins = part.features.some((f) => f.kind === 'cylinders' && f.material === 'external')
    expect(sizes.map((s) => s.text)).toEqual(pins ? ['26 ±0.5', '16 ±0.2'] : ['14 ±0.2'])
  })

  it('draws the views to one scale', () => {
    const { front, side, scale } = layoutPlate(make([located]), 512, 480)
    expect(front.width / scale).toBeCloseTo(120, 9)
    expect(front.height).toBeCloseTo(side.height, 9)
  })

  it('refuses a part it cannot draw', () => {
    expect(() => layoutPlate(testPlate([located]), 500, 500)).toThrow(/outline/)
  })
})
