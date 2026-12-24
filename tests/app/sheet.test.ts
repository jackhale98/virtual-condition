import { describe, expect, it } from 'vitest'
import { sheetSize } from '../../src/app/Sheet'

describe('the size a drawing is laid out for', () => {
  it('is the space it has, until the sheet is enlarged', () => { expect(sheetSize(461, 259, false)).toEqual({ width: 461, height: 259, zoom: 1 }) })

  it.each([[1392, 672], [976, 566], [820, 924], [700, 300], [2400, 1300]])('fills %i by %i exactly when it is, and never shrinks what is on it', (width, height) => {
    const paper = sheetSize(width, height, 'fits')
    expect(paper.width * paper.zoom).toBeCloseTo(width, 6)
    expect(paper.height * paper.zoom).toBeCloseTo(height, 6)
    expect(paper.zoom).toBeGreaterThanOrEqual(1)
    expect(paper.zoom).toBeLessThanOrEqual(1.6)
  })

  it('is larger than a phone, which can move it', () => {
    const paper = sheetSize(390, 571, 'scrolls')
    expect(paper.width).toBeGreaterThan(390)
    expect(paper.height).toBeGreaterThanOrEqual(571)
  })
})
