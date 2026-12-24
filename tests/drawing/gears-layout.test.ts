import { describe, expect, it } from 'vitest'
import { layoutGears } from '../../src/drawing/gears-layout'
import type { GearPair } from '../../src/parts/machines'

const pair: GearPair = { use: 'gear-pair', module: 2, teeth: [15, 25], distance: 40, limit: 0.05, bearing: { min: 26, max: 26 }, bores: ['input', 'output'], carries: 'gripper' }
const SHEETS: [number, number][] = [[330, 250], [346, 330], [420, 300], [560, 420], [600, 560], [700, 400], [900, 640]]

describe('the sheet of a pair of gears', () => {
  it.each(SHEETS)('fits everything on %i by %i, with nothing over anything else', (width, height) => {
    const { boxes, gears, text } = layoutGears(pair, width, height)
    for (const { x, y, width: w, height: h } of Object.values(boxes)) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
      expect(x + w).toBeLessThanOrEqual(width)
      expect(y + h).toBeLessThanOrEqual(height)
    }
    const list = Object.entries(boxes)
    for (const [i, [name, a]] of list.entries()) for (const [other, b] of list.slice(i + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${name} and ${other}`).toBe(true)
    }
    expect(text).toBeGreaterThanOrEqual(12)
    // Large enough to see that they are gears.
    expect(gears[1]?.pitch ?? 0).toBeGreaterThan(28)
  })

  it('says how far apart the shafts have to be', () => { expect(layoutGears(pair, 560, 420).distance.text).toBe('40 ±0.05') })
})
