import { describe, expect, it } from 'vitest'
import { gearOutline, meshing, overlap, placed } from '../../src/parts/gears'

describe('gear teeth on the stage', () => {
  /** How much of the two gears is in the same place when the shafts are this far from where they should be. */
  const shared = (off: number, room: number) => {
    const [a, b] = [[0, 0], [40 + off, 0]] as const
    const [ta, tb] = meshing(a, b, 25)
    return overlap(placed(gearOutline(15, 2, room), a, ta), placed(gearOutline(25, 2, room), b, tb), [15, 0], 9).length
  }
  it.each([1, 2.5])('touch just as the shafts get too close, with room for %s', (room) => {
    expect(shared(0, room)).toBe(0)
    expect(shared(room, room)).toBe(0)
    expect(shared(-0.85 * room, room)).toBe(0)
    expect(shared(-1.25 * room, room)).toBeGreaterThan(0)
    expect(shared(-2 * room, room)).toBeGreaterThan(shared(-1.25 * room, room))
  })
  it('go round once, with every tooth alike', () => {
    const outline = gearOutline(15, 2, 1)
    const reach = outline.map(([x, y]) => Math.hypot(x, y))
    expect(Math.max(...reach)).toBeCloseTo(17, 6)
    expect(outline.length % 15).toBe(0)
  })
})
