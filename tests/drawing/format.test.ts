import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { formatLimits, formatMm, HIGHEST, readCount, readMm } from '../../src/drawing/format'

describe('metric style', () => {
  it.each([[0.2, '0.2'], [0, '0'], [10, '10'], [0.125, '0.125'], [0.1 + 0.2, '0.3'], [99.999, '99.999'], [-0.1, '-0.1']])('writes %d as %s', (value, text) => {
    expect(formatMm(value)).toBe(text)
  })

  it.each([[9.8, 10, '9.8–10.0'], [10.3, 10.5, '10.3–10.5'], [19.98, 20, '19.98–20.00'], [5, 6, '5–6']])('matches decimal places in a pair: %d, %d', (min, max, text) => {
    expect(formatLimits({ min, max })).toBe(text)
  })
})

describe('typed values', () => {
  it.each([['0.2', 0.2], ['.2', 0.2], ['0,2', 0.2], [' ⌀0.2 mm ', 0.2], ['5', 5], ['0', 0], ['99.999', 99.999], ['0.20', 0.2]])('reads "%s"', (text, value) => {
    expect(readMm(text)).toEqual({ value })
  })

  it.each([['', /type a value/i], ['abc', /number/i], ['-1', /0 to 99.999/], ['100', /0 to 99.999/], ['0.0005', /0.001/], ['1.2.3', /number/i]])('explains what is wrong with "%s"', (text, message) => {
    expect(readMm(text)).toEqual({ problem: expect.stringMatching(message) as string })
  })

  it('reads a height that is more than any tolerance', () => {
    expect(readMm('240', HIGHEST)).toEqual({ value: 240 })
    expect(readMm('1000', HIGHEST)).toEqual({ problem: expect.stringMatching(/0 to 999.999/) as string })
  })

  it('reads back every value it writes', async () => {
    await fc.assert(fc.property(fc.integer({ min: 0, max: 99_999 }), (n) => {
      expect(readMm(formatMm(n / 1000))).toEqual({ value: n / 1000 })
    }))
  })

  it.each([['4X', 4], ['4x', 4], ['4', 4], [' 6 X', 6], ['', undefined]])('reads the count "%s"', (text, value) => {
    expect(readCount(text)).toEqual({ value })
  })

  it.each(['0', '-4', '4.5', 'four', '100'])('refuses the count "%s"', (text) => {
    expect(readCount(text)).toHaveProperty('problem')
  })
})
