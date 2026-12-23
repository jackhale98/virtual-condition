import { describe, expect, it } from 'vitest'
import type { Control, Part } from '../../src/engine'
import { frame } from '../../src/engine/rules/examples'
import type { Box } from '../../src/drawing/layout'
import { layoutShaft } from '../../src/drawing/shaft-layout'
import { plateWithHoles } from '../../src/parts/plates'
import { shaftInBearings } from '../../src/parts/shafts'

const make = (controls: Control[]): Part =>
  shaftInBearings({ id: 'shaft', size: { min: 29.9, max: 30 }, controls: controls.map((c) => ({ ...c, target: { ...c.target, feature: 'roller' } })) })
const axis = [{ letter: 'A-B' }]
const total = frame('total-runout', { value: 0.05, attach: 'surface', diameter: false, datums: axis })
const circular = frame('circular-runout', { value: 0.125, attach: 'surface', diameter: false, datums: axis })
const long = { value: 0.125, modifier: 'M', diameter: true, datums: [{ letter: 'A-B' }, { letter: 'A' }, { letter: 'B' }] } as const

const parts: [string, Part][] = [
  ['no frames', make([])],
  ['a frame on the surface', make([total])],
  ['a frame on the size', make([{ ...total, target: { ...total.target, attach: 'size' } }])],
  ['one on each', make([total, { ...circular, target: { ...circular.target, attach: 'size' } }])],
  ['three on the surface', make([total, circular, frame('concentricity', { attach: 'surface', datums: axis })])],
  ['a long frame on the size', make([frame('concentricity', { ...long, attach: 'size', datums: [...long.datums] })])],
  ['a long frame on the surface', make([frame('total-runout', { ...long, attach: 'surface', datums: [...long.datums] })])],
]
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400]] as const
const all = parts.flatMap(([name, part]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, part, w, h] as const))
/** The three parts of the shaft touch, which is not an overlap. */
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6 && a.y < b.y + b.height && b.y < a.y + a.height
const inside = ([x, y]: readonly [number, number], b: Box) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height

describe('layout of a shaft', () => {
  it.each(all)('keeps everything on the sheet: %s', (_name, part, width, height) => {
    for (const [name, box] of Object.entries(layoutShaft(part, width, height).boxes)) {
      expect([name, box.x >= 0, box.y >= 0, box.x + box.width <= width, box.y + box.height <= height]).toEqual([name, true, true, true, true])
    }
  })

  it.each(all)('keeps callouts clear of each other and of the shaft: %s', (_name, part, width, height) => {
    const { boxes } = layoutShaft(part, width, height)
    const names = Object.keys(boxes)
    for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
      expect([a, b, overlap(boxes[a] as Box, boxes[b] as Box)]).toEqual([a, b, false])
    }
  })

  it.each(all)('runs every leader clear of the callouts and on to the surface it is for: %s', (_name, part, width, height) => {
    const { boxes, lines, own, journals } = layoutShaft(part, width, height)
    const words = Object.entries(boxes).filter(([name]) => !['roller', 'left-journal', 'right-journal'].includes(name))
    for (const [name, points] of Object.entries(lines)) {
      for (const [i, b] of points.entries()) {
        const a = points[i - 1] ?? b
        for (let u = 0; u <= 1; u += 0.05) {
          const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] as const
          expect([name, words.filter(([, box]) => inside(p, box)).map(([n]) => n)]).toEqual([name, []])
        }
      }
    }
    for (const line of [lines.size, lines.surface]) {
      if (!line) continue
      const end = line.at(-1) as readonly [number, number]
      expect(end[0]).toBeGreaterThan(own.box.x)
      expect(end[0]).toBeLessThan(own.box.x + own.box.width)
    }
    for (const { box, frame: placed } of journals) {
      const end = lines[`${placed?.control.id ?? ''}`]?.at(-1) as readonly [number, number]
      expect(end[1]).toBeCloseTo(box.y, 6)
      expect(end[0]).toBeGreaterThan(box.x)
      expect(end[0]).toBeLessThan(box.x + box.width)
    }
  })

  it('gives every size and every length, and draws both ways to one scale', () => {
    const { own, journals, lengths, scale, callout } = layoutShaft(make([total]), 512, 480)
    expect(callout.limits).toBe('⌀29.9–30.0')
    expect(journals.map((j) => [j.limits, j.datum?.letter])).toEqual([['⌀19.98–20.00', 'A'], ['⌀19.98–20.00', 'B']])
    expect(lengths.map((s) => s.text)).toEqual(['15 ±0.1', '80 ±0.2', '15 ±0.1'])
    expect(own.box.width / scale).toBeCloseTo(80, 9)
    expect(own.box.height / scale).toBeCloseTo(29.95, 9)
  })

  it('refuses a part that does not turn', () => {
    expect(() => layoutShaft(plateWithHoles({ id: 'p', rect: [80, 80], size: { min: 10, max: 11 }, statedCount: 4, controls: [] }), 500, 500)).toThrow(/turned/)
  })
})
