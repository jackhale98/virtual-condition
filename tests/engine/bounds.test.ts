import { describe, expect, it } from 'vitest'
import { featureBounds, zoneDiameter } from '../../src/engine'
import type { CylinderPattern, Segment } from '../../src/engine'

const hole: CylinderPattern = { kind: 'cylinders', id: 'h', material: 'internal', centers: [[0, 0]], size: { min: 10.3, max: 10.5 }, statedCount: 1, squareTo: 'face' }
const pin: CylinderPattern = { ...hole, id: 'p', material: 'external', size: { min: 9.8, max: 10.0 } }
const frame = (value: number, modifier?: 'M' | 'L'): Segment => ({ value, diameter: true, datums: [{ letter: 'A' }], ...(modifier && { modifier }) })

// Every expected number below is worked by hand from the size limits and the stated tolerance.
describe('boundaries', () => {
  it.each([
    // feature, frame,          inner,                          outer
    ['hole at MMC', hole, frame(0.2, 'M'), 10.1, 'virtual condition', 10.9, 'resultant condition'],
    ['hole at LMC', hole, frame(0.2, 'L'), 9.9, 'resultant condition', 10.7, 'virtual condition'],
    ['hole RFS', hole, frame(0.2), 10.1, 'inner boundary', 10.7, 'outer boundary'],
    ['pin at MMC', pin, frame(0.1, 'M'), 9.5, 'resultant condition', 10.1, 'virtual condition'],
    ['pin at LMC', pin, frame(0.1, 'L'), 9.7, 'virtual condition', 10.3, 'resultant condition'],
    ['pin RFS', pin, frame(0.1), 9.7, 'inner boundary', 10.1, 'outer boundary'],
  ] as const)('%s', (_name, feature, segment, inner, innerName, outer, outerName) => {
    const b = featureBounds(feature, segment)
    expect(b.inner.diameter).toBeCloseTo(inner, 9)
    expect(b.inner.name).toBe(innerName)
    expect(b.outer.diameter).toBeCloseTo(outer, 9)
    expect(b.outer.name).toBe(outerName)
  })

  it('grows the zone by the departure from the stated material condition', () => {
    expect(zoneDiameter(hole, frame(0.2, 'M'), 10.3)).toBeCloseTo(0.2, 9)
    expect(zoneDiameter(hole, frame(0.2, 'M'), 10.4)).toBeCloseTo(0.3, 9)
    expect(zoneDiameter(hole, frame(0.2, 'L'), 10.3)).toBeCloseTo(0.4, 9)
    expect(zoneDiameter(hole, frame(0.2), 10.5)).toBeCloseTo(0.2, 9)
    expect(zoneDiameter(pin, frame(0.1, 'M'), 9.8)).toBeCloseTo(0.3, 9)
    expect(zoneDiameter(pin, frame(0.1, 'L'), 10.0)).toBeCloseTo(0.3, 9)
  })
})
