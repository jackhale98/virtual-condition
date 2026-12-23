import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { located, plate } from '../../src/engine/rules/examples'
import { exampleThickness } from '../../src/stage/thickness'

const part = plate([located])
const unit = fc.double({ min: 0, max: 1, noNaN: true })

describe('how thick the example plate is', () => {
  it('stays inside both limits, however much the face bows', async () => {
    await fc.assert(fc.property(unit, fc.double({ min: 0, max: 0.4, noNaN: true }), (share, bowed) => {
      const { size } = exampleThickness(part, share, bowed) ?? { size: NaN }
      expect(size).toBeLessThanOrEqual(14.2 + 1e-9)
      expect(size - bowed).toBeGreaterThanOrEqual(13.8 - 1e-9)
    }), { numRuns: 200, seed: 3 })
  })

  it('reaches both limits when the face is flat', () => {
    expect(exampleThickness(part, 0, 0)).toEqual({ size: 13.8, off: expect.closeTo(-0.2, 9) as number, half: expect.closeTo(0.2, 9) as number })
    expect(exampleThickness(part, 1, 0)?.size).toBeCloseTo(14.2, 9)
  })
})
