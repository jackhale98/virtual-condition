import { describe, expect, it } from 'vitest'
import type { CylinderState, Vec2 } from '../../src/engine'
import { roomNeeded } from '../../src/engine/judge/round'
import { howFarIn, plugFactor, sizeReach } from '../../src/stage/plug-shape'
import { column } from '../../src/stage/solids'
import { volume } from './volume'

const made = (size: number, { lean = 0, bow = 0 }: { lean?: number; bow?: number } = {}): CylinderState => ({ size, ends: [[lean / 2, 0], [-lean / 2, 0]], bow })

describe('how far a part goes in before it binds', () => {
  it.each<[string, CylinderState, number]>([
    ['a straight one that fits', made(9.9), 1], ['one that just fits', made(10), 1], ['a straight one that is too large', made(10.01), 0],
    ['one that leans exactly as much as there is room', made(9.8, { lean: 0.2 }), 1],
    // Half of the lean is half of the length.
    ['one that leans twice as much', made(9.8, { lean: 0.4 }), 0.5],
    // A bend grows with the square of the length, so four times the bend goes half of the way in.
    ['one that bends four times as much', made(9.9, { bow: 0.4 }), 0.5], ['one that bends exactly as much', made(9.9, { bow: 0.1 }), 1],
  ])('%s', (_name, state, share) => { expect(howFarIn(state, 10, true)).toBeCloseTo(share, 9) })

  // The engine decides what fits. The film may only stop a part that the engine says does not.
  it('goes all the way in exactly when the engine says that it fits', () => {
    for (const size of [9.8, 9.9, 9.95, 10]) for (const bow of [0, 0.03, 0.05, 0.1, 0.2, 0.3]) {
      const state = made(size, { bow })
      const fits = roomNeeded(state, false) <= 10 + 1e-9
      expect(howFarIn(state, 10, false) >= 1 - 1e-9, `${size} bent by ${bow}`).toBe(fits)
    }
  })
})

describe('how much the errors are drawn larger', () => {
  it('leaves the part looking like itself, and never draws anything smaller', () => {
    expect([0.02, 0.1, 0.2, 0.45, 2, 40].map((reach) => plugFactor(reach))).toEqual([100, 20, 20, 10, 2, 1])
    // A thicker part has room for larger errors, but less than in proportion.
    expect([plugFactor(0.4, 40), plugFactor(0.4, 10), plugFactor(0.4, 3)]).toEqual([20, 10, 10])
    expect(sizeReach({ min: 9.9, max: 10.1 }, { min: 10, max: 10.05 })).toBeCloseTo(0.1, 9)
  })
})

describe('an upright solid drawn from rings', () => {
  // A whole circle is drawn with 72 sides, and so is the half that a cut leaves.
  const [disc, half] = [36 * 25 * Math.sin(Math.PI / 36), 36 * 25 * Math.sin(Math.PI / 72)]
  const rings = (bend: (z: number) => Vec2) => Array.from({ length: 11 }, (_, i) => ({ at: bend(i / 10), radius: 5, z: 2 * i }))
  it('is closed, whether it is straight, leans or bends', () => {
    // Moving slices sideways does not change a volume.
    for (const bend of [() => [0, 0] as Vec2, (u: number) => [4 * u, u] as Vec2, (u: number) => [3 * u * (1 - u), 0] as Vec2]) expect(volume(column(rings(bend)))).toBeCloseTo(20 * disc, 1)
  })
  it('is cut in half where it is opened', () => {
    const cut = { through: [0, 0] as Vec2, toward: [0, 1] as Vec2 }
    const left = column(rings((u) => [3 * u, 0]), cut)
    expect(left.section).toBeDefined()
    expect(volume(left)).toBeCloseTo(20 * half, 1)
  })
})
