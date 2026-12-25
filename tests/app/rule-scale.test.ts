import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { drawingMax, heightScale, stepScale, ticks } from '../../src/app/rule-scale'

describe('rule scale', () => {
  it('keeps the usual tolerance range until a larger value is typed', () => {
    expect([0, 0.2, 0.6].map(drawingMax)).toEqual([0.6, 0.6, 0.6])
    expect(drawingMax(0.61)).toBe(1.2)
    expect(drawingMax(99.999)).toBe(100)
  })

  it('slides the height of a zone as far as the part is large', () => {
    expect(heightScale(16.2)).toEqual({ max: 24, step: 0.5, first: 5 })
    expect(heightScale(200)).toEqual({ max: 300, step: 5, first: 50 })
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

describe('the release bar', () => {
  const stops = [1.4, 1.8, 2.1, 4, 7, 7.6, 12].map((at) => ({ at }))
  it('gives every step room for its name, on a tablet too', () => {
    for (const width of [360, 420, 900]) {
      const { place } = stepScale(stops, 12, width)
      const ends = [0, ...stops.map((s) => (place(s.at) / 12) * width)]
      ends.slice(1).forEach((end, i) => { expect(end - (ends[i] ?? 0)).toBeGreaterThanOrEqual(50 - 1e-6) })
      expect(ends.at(-1)).toBeCloseTo(width, 6)
    }
  })

  it('shares out a bar that is too small for that, and one that is not drawn yet', () => {
    for (const width of [-48, 0, 200]) expect(stepScale(stops, 12, width).place(1.4)).toBeCloseTo(12 / 7, 6)
  })

  it('finds the moment again that a place on the bar stands for', async () => {
    const { place, time } = stepScale(stops, 12, 420)
    await fc.assert(fc.property(fc.double({ min: 0, max: 12, noNaN: true }), fc.double({ min: 0, max: 12, noNaN: true }), (a, b) => {
      expect(time(place(a))).toBeCloseTo(a, 6)
      if (a < b) expect(place(a)).toBeLessThanOrEqual(place(b))
    }))
  })
})
