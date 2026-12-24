import { describe, expect, it } from 'vitest'
import { faceAt, faceThrough, flatAt, slabFactor, slabShape } from '../../src/stage/slab-shape'
import { disc } from '../../src/stage/solids'
import { volume } from './volume'

const places = [-1, -0.5, 0, 0.5, 1]

describe('a face drawn through the heights that the engine measured', () => {
  it.each([[[0, 0, 0, 0, 0]], [[0.4, 0.3, 0, 0.3, 0.4]], [[0, 0.05, 0.1, 0.15, 0.2]], [[0.1, 0.02, 0.05, 0.12, 0.2]], [[0, 0.2, 0.1, 0, 0.2]]])('goes through %s', (heights) => {
    const face = faceThrough(heights)
    places.forEach((u, i) => { expect(face(u, Math.abs(u))).toBeCloseTo(heights[i] ?? NaN, 9) })
  })
})

describe('a disc that turns under an indicator', () => {
  const face = faceThrough([10, 10.1, 10.2, 10.3, 10.4])
  it('has the same height all round when it is only bent, and goes up and down once in a turn when one side is thicker', () => {
    const bowl = faceThrough([0.4, 0.1, 0, 0.1, 0.4])
    for (const turn of [0, 1, 2, 3]) expect(faceAt(bowl, 0.8, turn)).toBeCloseTo(bowl(0.8, 0.8), 9)
    expect(faceAt(face, 1, 0)).toBeCloseTo(10.4, 9)
    expect(faceAt(face, 1, Math.PI / 2)).toBeCloseTo(10.2, 9)
    expect(faceAt(face, 1, Math.PI)).toBeCloseTo(10, 9)
    expect(faceAt(face, 0.5, 2 * Math.PI)).toBeCloseTo(faceAt(face, 0.5, 0), 9)
  })
})

describe('how a cover and a spacer lie on the stage', () => {
  it('rests a cover on the bench, with its own face on top', () => {
    const { faces } = slabShape({ form: 'cover', radius: 40, thickness: 8 }, 20)
    // Seated in the engine: its middle touches and its rim is 0.05 away. The other face stays level.
    const face = [0.05, 0.0125, 0, 0.0125, 0.05]
    const { top, bottom, high } = faces({ face, back: [8, 8, 8, 8, 8] })
    expect([bottom(0, 0), high, top(0, 0)]).toEqual([0, 8, 8])
    expect(high - top(1, 1)).toBeCloseTo(20 * 0.05, 9)
  })

  it('stands a spacer on its bottom', () => {
    const { faces } = slabShape({ form: 'spacer', radius: 20, thickness: 25 }, 50)
    const { top, bottom, high } = faces({ face: [24.98, 24.99, 25, 25.01, 25.02], back: [0, 0, 0, 0, 0] })
    expect([bottom(1, 1), top(0, 0)]).toEqual([0, 25])
    expect(top(1, 1)).toBeCloseTo(26, 9)
    expect(high).toBeCloseTo(26, 9)
  })

  it('never draws an error smaller than it is', () => {
    expect([0.02, 0.1, 0.225, 0.5, 40].map(slabFactor)).toEqual([100, 50, 20, 10, 1])
  })
})

describe('a round plate drawn as a solid', () => {
  const area = 36 * 25 * Math.sin(Math.PI / 36)
  it('is closed, whether it is flat, tilted or bowed', () => {
    const plate = { radius: 5, bottom: flatAt(0) }
    expect(volume(disc({ ...plate, top: flatAt(3) }))).toBeCloseTo(3 * area, 1)
    // A tilt takes from one side what it gives the other.
    expect(volume(disc({ ...plate, top: (u) => 3 + u }))).toBeCloseTo(3 * area, 1)
    expect(volume(disc({ ...plate, top: flatAt(3), lean: [1, 0.5] }))).toBeCloseTo(3 * area, 1)
    // A bowl that rises 1 at the rim holds half of that more.
    expect(Math.abs(volume(disc({ ...plate, top: (_, r) => 3 + r * r })) / area - 3.5)).toBeLessThan(0.02)
  })

  it('is closed with a hole in its middle, and loses what the hole takes', () => {
    const ring = area * (1 - 0.3 ** 2)
    expect(volume(disc({ radius: 5, bore: 1.5, bottom: flatAt(0), top: flatAt(3) }))).toBeCloseTo(3 * ring, 1)
    expect(volume(disc({ radius: 5, bore: 1.5, bottom: flatAt(0), top: (u) => 3 + u }))).toBeCloseTo(3 * ring, 1)
    const half = disc({ radius: 5, bore: 1.5, bottom: flatAt(0), top: flatAt(3) }, { through: [0, 0], toward: [0, 1] })
    expect(Math.abs(volume(half) / ring - 1.5)).toBeLessThan(0.02)
  })

  it('is cut in half where it is opened', () => {
    const cut = { through: [0, 0], toward: [0, 1] } as const
    const half = disc({ radius: 5, bottom: flatAt(0), top: (_, r) => 3 - r * r }, { through: [...cut.through], toward: [...cut.toward] })
    expect(half.section).toBeDefined()
    expect(Math.abs(volume(half) / area - 1.25)).toBeLessThan(0.02)
  })
})
