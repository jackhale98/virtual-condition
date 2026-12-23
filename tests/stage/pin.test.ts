import { describe, expect, it } from 'vitest'
import { pinDirector } from '../../src/app/acts/pin-bench'
import { bendAt } from '../../src/stage/pin-scenery'
import { loosePin } from '../../src/parts/pins'

describe('the pin that shows Rule #1', () => {
  // The page says the pin may bend by as much as it has shrunk, and that it never leaves its envelope.
  it.each([19.8, 19.87, 19.95, 20])('at ⌀%d it bends until it touches its envelope, and no further', (size) => {
    const { look } = pinDirector.moment({ kind: 'pin', mode: 'live', part: loosePin({ min: 19.8, max: 20 }), plan: { largest: 20, factor: 40 }, size }, 0)
    const reach = [0, 0.25, 0.5, 0.75, 1].map((share) => look.radius + Math.abs(bendAt(look.bend, share)))
    expect(Math.max(...reach)).toBeCloseTo(look.envelope, 9)
    expect(look.bend / 40).toBeCloseTo(20 - size, 9)
    expect((2 * (look.envelope - look.radius)) / 40).toBeCloseTo(20 - size, 9)
  })
})
