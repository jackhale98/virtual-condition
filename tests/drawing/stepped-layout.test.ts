import { describe, expect, it } from 'vitest'
import type { Control, Part } from '../../src/engine'
import { frame } from '../../src/engine/rules/examples'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { shapeOf } from '../../src/drawing/PartDrawing'
import { through } from '../../src/drawing/place'
import { layoutStepped } from '../../src/drawing/stepped-layout'
import { steppedShaft } from '../../src/parts/shafts'

const axis = [{ letter: 'A-B' }]
const on = (feature: string, attach: 'size' | 'surface', characteristic: 'total-runout' | 'circular-runout' = 'total-runout'): Control => {
  const made = frame(characteristic, { value: 0.05, attach, diameter: false, datums: axis })
  return { ...made, id: `${characteristic}-${feature}`, target: { feature, attach } }
}
const long = (feature: string, attach: 'size' | 'surface'): Control => {
  const made = frame('circular-runout', { value: 0.125, modifier: 'M', attach, diameter: true, datums: [...axis, { letter: 'A' }, { letter: 'B' }] })
  return { ...made, id: `long-${feature}`, target: { feature, attach } }
}
const make = (...controls: Control[]): Part => steppedShaft({
  id: 'pump-shaft', profile: 0.5, journals: { size: { min: 39.98, max: 40 }, long: 40, runout: 0.01 },
  steps: [{ id: 'seal-seat', size: { min: 44.84, max: 45 }, long: 36 }, { across: 55, long: 124 }, { id: 'drum', size: { min: 69.9, max: 70 }, long: 90 }],
  controls,
})
/** A shaft between two wheels with blades, both of them beyond its journals. */
const rotor = (...controls: Control[]): Part => steppedShaft({
  id: 'rotor', profile: 0.3, journals: { size: { min: 11.99, max: 12 }, long: 12, runout: 0.005 }, steps: [{ across: 11, long: 20 }],
  beyond: { left: [{ across: 50, long: 10, blades: true }, { across: [46, 20], long: 12, blades: true }], right: [{ across: 11, long: 10 }, { across: [24, 60], long: 14, blades: true }, { id: 'wheel', size: { min: 59.94, max: 60.06 }, long: 12, blades: true }] }, controls,
})
const parts: [string, Part][] = [
  ['two wheels and no frames', rotor()],
  ['two wheels and a frame on the blades', rotor(on('wheel', 'surface', 'circular-runout'))],
  ['two wheels and two frames on the size', rotor(on('wheel', 'size', 'circular-runout'), on('wheel', 'size'))],
  ['no frames', make()],
  ['one on each surface', make(on('seal-seat', 'surface'), on('drum', 'surface'))],
  ['one on each size', make(on('seal-seat', 'size'), on('drum', 'size'))],
  ['two on each', make(on('seal-seat', 'size'), on('seal-seat', 'surface', 'circular-runout'), on('drum', 'size'), on('drum', 'size', 'circular-runout'))],
  ['long ones', make(long('seal-seat', 'surface'), long('drum', 'size'))],
]
const sizes = [[512, 480], [512, 385], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [860, 560], [1100, 700]] as const
const all = parts.flatMap(([name, part]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, part, w, h] as const))
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6 && a.y < b.y + b.height && b.y < a.y + a.height

describe('the sheet of a shaft with steps', () => {
  it('is the one that such a part gets', () => { expect(shapeOf(make())).toBe('stepped') })

  it.each(all)('keeps everything on it, clear of the rest: %s', (_name, part, width, height) => {
    const { boxes, leads, width: w, height: h } = layoutStepped(part, width, height)
    expect(width / w).toBeGreaterThan(0.45)
    const names = Object.keys(boxes)
    for (const name of names) {
      const b = boxes[name] as Box
      expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w + 0.5, b.y + b.height <= h + 0.5]).toEqual([name, true, true, true, true])
    }
    expect(names.flatMap((a, i) => names.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    const words = names.filter((n) => !n.startsWith('step '))
    for (const [name, points] of Object.entries(leads)) {
      const hits = words.filter((n) => points.slice(1).some((p, i) => through(points[i] as readonly [number, number], p, boxes[n] as Box)))
      expect([name, hits]).toEqual([name, []])
    }
    expect(crowded(leads)).toEqual([])
  })

  it.each(all)('runs every line to the surface it is for, and over no other: %s', (_name, part, width, height) => {
    const { sizes: placed, steps } = layoutStepped(part, width, height)
    for (const { box, line, leader } of placed) {
      for (const points of [line, ...(leader ? [leader] : [])]) {
        const [x, y] = points.at(-1) as readonly [number, number]
        expect([x > box.x + 3, x < box.x + box.width - 3]).toEqual([true, true])
        expect(Math.min(Math.abs(y - box.y), Math.abs(y - box.y - box.height))).toBeLessThan(1e-6)
        expect(steps.filter((s) => points.slice(1).some((p, i) => through(points[i] as readonly [number, number], p, s)))).toHaveLength(points === leader ? 0 : 1)
      }
    }
  })

  it('draws the blades within the wheels that have them, and only there', () => {
    const { wheels } = layoutStepped(rotor(), 700, 400)
    expect(wheels).toHaveLength(2)
    for (const { outline, blades } of wheels) {
      const [xs, ys] = [outline.map((p) => p[0]), outline.map((p) => p[1])]
      expect(blades.length).toBeGreaterThan(6)
      for (const [x, y] of blades.flat()) {
        expect([x >= Math.min(...xs) - 0.01, x <= Math.max(...xs) + 0.01]).toEqual([true, true])
        expect([y >= Math.min(...ys) - 0.01, y <= Math.max(...ys) + 0.01]).toEqual([true, true])
      }
    }
    expect(layoutStepped(make(), 700, 400).wheels).toEqual([])
  })

  it('moves nothing when a frame is added, and names what the player has', () => {
    for (const [w, h] of sizes) {
      const [none, one] = [make(), make(on('seal-seat', 'surface'))].map((p) => layoutStepped(p, w, h))
      expect(one?.steps).toEqual(none?.steps)
      expect(one?.sizes.map((s) => [s.at, s.line])).toEqual(none?.sizes.map((s) => [s.at, s.line]))
    }
    const { sizes: placed, datums } = layoutStepped(make(), 700, 400)
    expect(placed.map((s) => [s.name?.text, s.words])).toEqual([['seal seat', '⌀44.84–45.00'], ['drum', '⌀69.9–70.0'], [undefined, '⌀39.98–40.00'], [undefined, '⌀39.98–40.00']])
    expect(datums.map((d) => d.letter)).toEqual(['A', 'B'])
  })
})
