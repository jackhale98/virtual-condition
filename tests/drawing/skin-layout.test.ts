import { describe, expect, it } from 'vitest'
import { entries } from '../../src/app/puzzles'
import { layoutAir } from '../../src/drawing/air-layout'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { shapeOf } from '../../src/drawing/PartDrawing'
import { through } from '../../src/drawing/place'
import { layoutSkin } from '../../src/drawing/skin-layout'
import type { Part } from '../../src/engine'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const wing = entries.map((e) => e.puzzle).find((p) => p.id === 'p13-wing-panel')
if (!wing) throw new Error('No puzzle with the panel of a wing')
const opening = wing.problem.parts.find((p) => p.id === 'wing')
if (!opening) throw new Error('No wing')
const to = (letters: string) => [...letters].map((letter) => ({ letter }))
const on = (value: number, letters: string, unequal?: number): Answer => ({ 'profile-of-a-surface': { value, datums: to(letters), ...(unequal !== undefined && { unequal }) } })
const parts: [string, Part][] = [
  ['no frames', answerToPart(wing, { front: {}, rear: {} })],
  ['one short frame', answerToPart(wing, { front: on(1, 'A'), rear: {} })],
  ['the usual two', answerToPart(wing, { front: on(1, 'ABC', 0.3), rear: on(1, 'ABC', 0.7) })],
  ['two long ones', answerToPart(wing, { front: on(0.875, 'ABC', 0.125), rear: on(0.875, 'ABC', 0.625) })],
  ['the wing', opening],
]
const sizes = [[512, 480], [512, 385], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [860, 560], [1100, 700], [461, 203], [540, 239], [540, 307], [1400, 640]] as const
const all = parts.flatMap(([name, part]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, part, w, h] as const))
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6 && a.y < b.y + b.height && b.y < a.y + a.height
/** Views can have lines and letters on them, but no words. */
const VIEW = /^(panel|plan|section|callout )/

describe('the sheet of a piece of skin', () => {
  it('is the one that both parts get', () => { expect(parts.map(([, p]) => shapeOf(p))).toEqual(parts.map(() => 'skin')) })

  it.each(all)('keeps everything on it, clear of the rest: %s', (_name, part, width, height) => {
    const { boxes, leads, holes, width: w, height: h } = layoutSkin(part, width, height)
    expect(width / w).toBeGreaterThan(0.45)
    const names = Object.keys(boxes)
    for (const name of names) {
      const b = boxes[name] as Box
      expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w + 0.5, b.y + b.height <= h + 0.5]).toEqual([name, true, true, true, true])
    }
    const words = names.filter((n) => !VIEW.test(n))
    expect(words.flatMap((a, i) => words.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    // On the panel nothing is written over a view. The opening is empty, so what holds the panel is written in there.
    const views = part === opening ? ['section'] : ['panel', 'plan']
    expect(words.flatMap((a) => views.filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`)).filter((s) => part !== opening || !s.startsWith('datum A'))).toEqual([])
    for (const [name, points] of Object.entries(leads)) {
      const hits = words.filter((n) => n !== name && points.slice(1).some((p, i) => through(points[i] as readonly [number, number], p, boxes[n] as Box)))
      expect([name, hits]).toEqual([name, []])
    }
    expect(crowded(leads)).toEqual([])
    // No leader ends in a screw hole, or runs through one.
    const inHole = Object.entries(leads).filter(([, points]) => holes.some(({ at, radius }) => points.slice(1).some((p, i) => through(points[i] as readonly [number, number], p, { x: at[0] - radius, y: at[1] - radius, width: 2 * radius, height: 2 * radius }))))
    expect(inHole.map(([name]) => name)).toEqual([])
  })

  it('moves nothing when a frame is added', () => {
    for (const [w, h] of sizes) {
      const [none, two] = [parts[0], parts[2]].map((p) => layoutSkin(p?.[1] as Part, w, h))
      expect(two?.plan).toEqual(none?.plan)
      expect(two?.basics).toEqual(none?.basics)
      expect(two?.stretches.map((s) => s.line)).toEqual(none?.stretches.map((s) => s.line))
    }
  })
})

describe('the sheet of the air', () => {
  const { machine } = wing
  if (!machine || !('use' in machine) || machine.use !== 'wing-in-air') throw new Error('No wing in the air')

  it.each(sizes)('fits at %d × %d', (width, height) => {
    const { boxes, steps, text, width: w, height: h } = layoutAir(machine, width, height)
    // However small the sheet, its words are not drawn smaller than this, in pixels.
    expect((text * width) / w).toBeGreaterThan(9)
    const names = Object.keys(boxes)
    for (const name of names) { const b = boxes[name] as Box; expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w + 0.5, b.y + b.height <= h + 0.5]).toEqual([name, true, true, true, true]) }
    const words = names.filter((n) => n !== 'wing')
    expect(words.flatMap((a, i) => words.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    const notes = boxes.notes as Box
    for (const { skin, size, name } of steps) {
      expect(Math.max(...skin.map((p) => p[1]))).toBeLessThanOrEqual(notes.y)
      expect(Math.max(size.from, size.to) + 20).toBeLessThanOrEqual(notes.y + 2)
      // The words of the size are past the skin, and no arrow of the air runs through the name.
      expect(size.x).toBeGreaterThan(size.at + 6)
      expect(Math.min(size.from, size.to) - 20).toBeGreaterThan(name.at[1] - 16)
    }
  })

  it('says how high a step may be as the air sees it, and draws both to one scale', () => {
    const { steps } = layoutAir(machine, 700, 480)
    expect(steps.map((s) => [s.name.text, s.size.text])).toEqual([['A step up', '0.4 at most'], ['A step down', '0.8 at most']])
    const [up, down] = steps.map((s) => s.size.from - s.size.to) as [number, number]
    expect([up > 0, down < 0]).toEqual([true, true])
    expect(-down / up).toBeCloseTo(2, 9)
  })
})
