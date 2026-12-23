import { describe, expect, it } from 'vitest'
import type { Control, Part } from '../../src/engine'
import { frame } from '../../src/engine/rules/examples'
import { layoutEdge } from '../../src/drawing/edge-layout'
import type { Box } from '../../src/drawing/layout'
import { plateWithCurvedEdge, plateWithHoles } from '../../src/parts/plates'

const make = (controls: Control[], size: [number, number] = [100, 80], radius = 50): Part =>
  plateWithCurvedEdge({ id: 'p', size, radius, controls: controls.map((c) => ({ ...c, target: { ...c.target, feature: 'edge' } })) })
const three = ['A', 'B', 'C'].map((letter) => ({ letter }))
const profile = frame('profile-of-a-surface', { value: 0.4 })

const parts: [string, Part][] = [
  ['no frames', make([])],
  ['one frame', make([profile])],
  ['unequally disposed', make([frame('profile-of-a-surface', { value: 0.125, unequal: 0.025, modifier: 'M', datums: three })])],
  ['two frames', make([profile, frame('position', { attach: 'surface', datums: three })])],
  ['a wide plate', make([profile], [120, 60], 40)],
  ['a tall plate', make([profile], [70, 100], 40)],
]
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400]] as const
const all = parts.flatMap(([name, part]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, part, w, h] as const))
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('layout of a plate with a rounded corner', () => {
  it.each(all)('keeps everything on the sheet: %s', (_name, part, width, height) => {
    for (const [name, box] of Object.entries(layoutEdge(part, width, height).boxes)) {
      expect([name, box.x >= 0, box.y >= 0, box.x + box.width <= width, box.y + box.height <= height]).toEqual([name, true, true, true, true])
    }
  })

  it.each(all)('keeps callouts clear of each other and of the plate: %s', (_name, part, width, height) => {
    const { boxes } = layoutEdge(part, width, height)
    const names = Object.keys(boxes).filter((n) => n !== 'callout')
    for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
      expect([a, b, overlap(boxes[a] as Box, boxes[b] as Box)]).toEqual([a, b, false])
    }
  })

  it.each(all)('starts the leader clear of the note, and ends it on the edge: %s', (_name, part, width, height) => {
    const { lead, boxes, round, scale } = layoutEdge(part, width, height)
    const note = boxes.note as Box
    expect(lead.from[0]).toBeGreaterThan(note.x + note.width + 4)
    expect(Math.hypot(lead.to[0] - round.at[0], lead.to[1] - round.at[1])).toBeCloseTo(round.radius * scale, 3)
  })

  it('gives the width, the height and the thickness', () => {
    const { boxes, sizes } = layoutEdge(make([profile]), 512, 480)
    expect(Object.keys(boxes)).toEqual(expect.arrayContaining(['width', 'height', 'thickness']))
    expect(sizes.map((s) => s.text)).toEqual(['14 ±0.2'])
  })

  it('finds the radius and draws both ways to one scale', () => {
    const { round, front, side, scale } = layoutEdge(make([profile]), 512, 480)
    expect(round.radius).toBeCloseTo(50, 9)
    expect([front.width / scale, front.height / scale, side.height]).toEqual([expect.closeTo(100, 9), expect.closeTo(80, 9), front.height])
  })

  it('refuses a part without a rounded corner', () => {
    expect(() => layoutEdge(plateWithHoles({ id: 'p', rect: [80, 80], size: { min: 10, max: 11 }, statedCount: 4, controls: [] }), 500, 500)).toThrow(/rounded corner/)
  })
})
