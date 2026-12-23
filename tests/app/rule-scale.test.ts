import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { drawingMax, ticks } from '../../src/app/rule-scale'

describe('rule scale', () => {
  it('keeps the usual tolerance range until a larger value is typed', () => {
    expect([0, 0.2, 0.6].map(drawingMax)).toEqual([0.6, 0.6, 0.6])
    expect(drawingMax(0.61)).toBe(1.2)
    expect(drawingMax(99.999)).toBe(100)
  })

  it('marks the usual ranges the way a rule is marked', () => {
    const long = (min: number, max: number) => ticks(min, max).filter((t) => t.label).map((t) => t.label)
    expect(long(0, 0.6)).toEqual(['0', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6'])
    expect(long(10.3, 10.5)).toEqual(['10.3', '10.35', '10.4', '10.45', '10.5'])
  })

  it('marks a rule that counts whole things with only those', () => {
    expect(ticks(0, 3, 1).map((t) => t.label)).toEqual(['0', '1', '2', '3'])
  })

  it('always has a few numbers, and no crowd of ticks', async () => {
    await fc.assert(fc.property(fc.double({ min: 0, max: 99.999, noNaN: true }), (value) => {
      const max = drawingMax(value)
      const all = ticks(0, max)
      expect(max).toBeGreaterThanOrEqual(value)
      expect(all.filter((t) => t.label).length).toBeGreaterThanOrEqual(3)
      expect(all.filter((t) => t.label).length).toBeLessThanOrEqual(8)
      expect(all.length).toBeLessThanOrEqual(41)
    }))
  })
})
