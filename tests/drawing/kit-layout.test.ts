import { describe, expect, it } from 'vitest'
import { layoutKit } from '../../src/drawing/kit-layout'
import type { Box } from '../../src/drawing/layout'
import { bucketKit, discBrakeKit, reactorKit } from '../../src/parts/machines'

const kits = {
  bucket: bucketKit({ pin: { size: 36, length: 105 }, bushing: { radius: 25, collar: 6, length: 62 }, play: 0.3 }),
  reactor: reactorKit({ tube: 14.2, length: 400 }),
  brake: discBrakeKit({ radius: 100, from: 11.9, to: 12.1, even: 0.03 }),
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
