import { describe, expect, it } from 'vitest'
import { layoutKit } from '../../src/drawing/kit-layout'
import { entries } from '../../src/app/puzzles'
import type { Box } from '../../src/drawing/layout'
import { aileronKit, bucketKit, discBrakeKit, elevatorKit, feedPumpKit, isKit, reactorKit } from '../../src/parts/machines'

/** The machines of the puzzles as they are in the game, under the names that the player sees. */
const played = Object.fromEntries(entries.flatMap(({ puzzle: { id, machine } }) => (machine && isKit(machine) ? [[`${machine.name} in ${id}`, machine] as const] : [])))

const kits = {
  ...played,
  bucket: bucketKit({ pin: { size: 36, length: 105 }, bushing: { radius: 25, collar: 6, length: 62 }, play: 0.3 }),
  reactor: reactorKit({ tube: 14.2, length: 400 }),
  wing: aileronKit({ outline: [[-16, 16], [-16, -18], [104, -30], [104, 16]], ledge: 16, spar: 104, straight: 104, high: 24, pin: 12, cut: [{ u: [-16, -6], z: [0, 24] }, { u: [6, 104], z: [0, 24] }] }),
  shaft: elevatorKit({
    outlines: [[[-40, -30], [50, -30], [50, 30], [-40, 30]]], high: 60, cut: [{ u: [-40, -12], z: [0, 60] }, { u: [12, 50], z: [0, 60] }],
    bore: 24, distance: 30000, within: 35,
  }),
  brake: discBrakeKit({ radius: 100, from: 11.9, to: 12.1, even: 0.03 }),
  pump: feedPumpKit({ shaft: [{ long: 40, across: 40 }, { long: 36, across: 45 }, { long: 124, across: 55 }, { long: 90, across: 70 }, { long: 40, across: 40 }], seal: { feature: 'seat', limit: 0.05 }, drum: { feature: 'drum', limit: 0.08 } }),
}
const SHEETS: [number, number][] = [[330, 250], [346, 330], [390, 260], [420, 300], [512, 400], [560, 420], [600, 560], [700, 400], [900, 640]]
const apart = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

describe.each(Object.entries(kits))('the sheet of a %s', (_name, kit) => {
  it.each(SHEETS)('fits everything on %i by %i, with nothing over anything else', (width, height) => {
    const { boxes, text, scale } = layoutKit(kit, width, height)
    for (const [name, { x, y, width: w, height: h }] of Object.entries(boxes)) {
      expect(Math.min(x, y), name).toBeGreaterThanOrEqual(0)
      expect(x + w, name).toBeLessThanOrEqual(width)
      expect(y + h, name).toBeLessThanOrEqual(height)
    }
    const list = Object.entries(boxes)
    for (const [i, [name, a]] of list.entries()) for (const [other, b] of list.slice(i + 1)) expect(apart(a, b), `${name} and ${other}`).toBe(true)
    expect(text).toBeGreaterThanOrEqual(12)
    expect(scale).toBeGreaterThan(0.2)
  })

  it('names everything it promises, and says everything the machine needs', () => {
    const { names, notes, front } = layoutKit(kit, 560, 420)
    expect(names.map((n) => n.lines.join(' ')).sort()).toEqual(kit.sheet.names.map((n) => n.text).sort())
    expect(notes.lines.join(' ')).toBe(kit.sheet.notes.join(' '))
    expect(front.mine).toHaveLength(kit.sheet.mine.length)
  })
})

it('keeps the view from above on a small sheet where that has names of its own', () => {
  expect(layoutKit(kits.wing, 440, 340).above).toBeDefined()
  expect(layoutKit(kits.wing, 440, 340).names.map((n) => n.lines.join(' '))).toEqual(expect.arrayContaining(['Ledge', 'Spar']))
  // Too small to see anything in, so its names go with it.
  const { above, names } = layoutKit(kits.wing, 330, 170)
  expect(above).toBeUndefined()
  expect(names.map((n) => n.lines.join(' '))).not.toContain('Ledge')
})
