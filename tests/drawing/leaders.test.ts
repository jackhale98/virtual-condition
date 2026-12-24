import { describe, expect, it } from 'vitest'
import { chooseLeads, crowded, together } from '../../src/drawing/leaders'
import type { Vec2 } from '../../src/engine'

const down = (x: number): Vec2[] => [[x, 0], [x, 100]]

describe('leaders', () => {
  it('measures how far two of them run side by side', () => {
    expect(together(down(0), down(5))).toBeGreaterThan(95)
    expect(together(down(0), down(20))).toBe(0)
    // Two that cross are close only where they cross.
    expect(together(down(50), [[0, 50], [100, 50]])).toBeLessThan(35)
    expect(crowded({ a: down(0), b: down(5), c: down(40) })).toEqual(['a beside b for 100'])
  })

  it('keeps the first way that is clear', () => {
    expect(chooseLeads({ a: [down(0)], b: [down(5), down(30), down(60)] }, [])).toEqual({ a: down(0), b: down(30) })
    expect(chooseLeads({ a: [down(0)], b: [down(5), down(30), down(60)] }, [{ x: 25, y: 40, width: 10, height: 10 }]).b).toEqual(down(60))
  })

  it('still draws a leader that has no clear way', () => {
    expect(chooseLeads({ a: [down(0)], b: [down(3)] }, [])).toEqual({ a: down(0), b: down(3) })
  })
})
