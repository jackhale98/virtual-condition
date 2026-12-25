import { describe, expect, it } from 'vitest'
import { entries } from '../../src/app/puzzles'
import { hatchedWithout, layoutHousing } from '../../src/drawing/housing-layout'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { shapeOf } from '../../src/drawing/PartDrawing'
import { through } from '../../src/drawing/place'
import type { Vec2 } from '../../src/engine'
import { answerToParts } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const puzzle = entries.map((e) => e.puzzle).find((p) => p.id === 'p18-turbocharger')
if (!puzzle) throw new Error('No turbocharger')
const position = (value: number, letters: string, modifier?: 'M' | 'L') => ({ value, datums: [...letters].map((letter) => ({ letter })), ...(modifier && { modifier }) })
const drawn = (spigot: Answer, throat: Answer) => answerToParts(puzzle, { spigot, throat }).slice(1).map((part, i) => ({ part, own: i ? 'throat' : 'spigot' }))
const answers: [string, Answer][] = [
  ['no frame', {}], ['one frame', { position: position(0.25, 'C') }], ['the longest frame', { count: 1, position: position(0.125, 'ABC', 'M') }],
  ['two frames', { position: position(0.25, 'AB'), perpendicularity: { value: 0.05, datums: [{ letter: 'A' }] } }],
]
const sizes = [[512, 480], [512, 385], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [860, 560], [1100, 700]] as const
const all = answers.flatMap(([name, answer]) => drawn(answer, answer).flatMap(({ part, own }) => sizes.map(([w, h]) => [`the ${part.id} with ${name} at ${w} × ${h}`, part, own, w, h] as const)))
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6 && a.y < b.y + b.height - 1e-6 && b.y < a.y + a.height - 1e-6

describe('the sheet of a round housing', () => {
  it.each(all)('keeps everything on it, clear of the rest: %s', (_name, part, own, width, height) => {
    expect(shapeOf(part)).toBe('housing')
    const { boxes, leads, width: w, height: h, views } = layoutHousing(part, width, height, [own])
    expect(width / w).toBeGreaterThan(0.45)
    const names = Object.keys(boxes)
    for (const name of names) {
      const b = boxes[name] as Box
      expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w + 0.5, b.y + b.height <= h + 0.5]).toEqual([name, true, true, true, true])
    }
    expect(names.flatMap((a, i) => names.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    // Only a datum may touch the part it is on, and nothing else covers any of it.
    expect(names.filter((n) => !n.startsWith('datum') && views.some((v) => overlap(v, boxes[n] as Box)))).toEqual([])
    for (const [name, points] of Object.entries(leads)) expect([name, names.filter((n) => points.slice(1).some((p, i) => through(points[i] as Vec2, p, boxes[n] as Box)))]).toEqual([name, []])
    expect(crowded(leads)).toEqual([])
  })

  it('says everything that is on the drawing', () => {
    for (const { part, own } of drawn({ position: position(0.25, 'C') }, { position: position(0.15, 'AB') })) {
      const { sizes: said, datums, flats, boxes, length } = layoutHousing(part, 512, 480, [own])
      expect(said.map((s) => s.id).sort()).toEqual(part.features.filter((f) => f.kind === 'cylinders').map((f) => f.id).sort())
      expect(datums.map((d) => d.letter).sort()).toEqual(part.datumFeatures.map((d) => d.letter).sort())
      expect(said.reduce((sum, s) => sum + s.frames.length, 0) + flats.length).toBe(part.controls.length)
      expect(Object.keys(boxes)).toContain('note')
      expect(length.text).toMatch(/\d/)
    }
  })

  it('leaves everything where it is once there is a frame', () => {
    const [bare, framed] = [drawn({}, {}), drawn({ position: position(0.25, 'AB', 'M') }, { position: position(0.25, 'AB', 'M') })]
    for (const [w, h] of sizes) bare.forEach(({ part, own }, i) => {
      const [before, after] = [layoutHousing(part, w, h, [own]), layoutHousing(framed[i]?.part ?? part, w, h, [own])]
      expect([after.axis, after.leads, after.sizes.map((s) => [s.box.x, s.box.y])]).toEqual([before.axis, before.leads, before.sizes.map((s) => [s.box.x, s.box.y])])
    })
  })

  it('hatches what is solid and leaves out what is not', () => {
    const block = (x: number, y: number, long: number): Vec2[] => [[x, y], [x + long, y], [x + long, y + long], [x, y + long]]
    const lines = hatchedWithout([block(0, 0, 40)], [block(10, 10, 20)], 4)
    expect(lines.length).toBeGreaterThan(10)
    const inside = ([x, y]: Vec2, from: number, to: number) => x > from + 1e-6 && x < to - 1e-6 && y > from + 1e-6 && y < to - 1e-6
    for (const [a, b] of lines) for (const t of [0.1, 0.5, 0.9]) {
      const at: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      expect([inside(at, 0, 40), inside(at, 10, 30)]).toEqual([true, false])
    }
  })
})
