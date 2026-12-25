import * as fc from 'fast-check'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Vec2, WorstGap } from '../../src/engine'
import { type Casing, cutFaces, filled, type Turn, windAt } from '../../src/parts/casing'
import { cased } from '../../src/stage/casing'
import { onePart, putTogether } from '../../src/stage/turbo-film'
import { onTurbo, wheelAt } from '../../src/stage/turbo-scenery'
import { volume } from './volume'

const bed = { along: [1, 0] as Vec2, side: [0, 1] as Vec2, axis: 60 }
const tube = (...list: [number, number][]): Turn[] => list.map(([u, r]) => ({ u, r }))
/** A bush with a flange, bored through in two sizes. */
const bush: Casing = { outside: tube([0, 30], [8, 30], [8, 20], [40, 20]), inside: tube([0, 12], [25, 12], [25, 6], [40, 6]) }
const area = Math.PI * (30 ** 2 * 8 + 20 ** 2 * 32 - 12 ** 2 * 25 - 6 ** 2 * 15)
const round = (72 * Math.sin((2 * Math.PI) / 72)) / (2 * Math.PI)
const faces = (list: readonly (readonly [Vec2, Vec2, Vec2, Vec2])[]) => list.reduce((sum, quad) => sum + Math.abs(quad.reduce((s, [x, y], i) => { const [a, b] = quad[(i + 1) % 4] as Vec2; return s + x * b - a * y }, 0)) / 2, 0)

describe('a housing on the bench', () => {
  it('is closed, and half of it is left where it is cut open', () => {
    expect(volume(cased(bush, bed))).toBeCloseTo(area * round, 0)
    expect(volume(cased(bush, bed, true))).toBeCloseTo((area * round) / 2, 0)
  })

  it('has a cut face that is solid wherever it is, and nowhere else', () => {
    const { solid, open } = cutFaces(bush)
    // Above the axis and below it.
    expect(faces(filled(solid, open))).toBeCloseTo(2 * (30 * 8 + 20 * 32 - 12 * 25 - 6 * 15), 3)
  })

  it('has a channel around it that gets wider all the way, on the side that is asked for', () => {
    const winds = { low: 10, inside: 40, size: [9, 13] as Vec2, wall: 3, out: 60 }
    const all = Array.from({ length: 9 }, (_, i) => windAt(winds, (i / 8) * Math.PI)).flatMap((w) => (w ? [w] : []))
    expect(all).toHaveLength(9)
    all.slice(1).forEach(({ size }, i) => { expect(size).toBeGreaterThan(all[i]?.size ?? Infinity) })
    for (const { r, size } of all) expect(r - size).toBeGreaterThanOrEqual(40 - 9)
    // It is cut away from the metal around it.
    const casing: Casing = { outside: tube([0, 70], [30, 70]), inside: tube([0, 30], [30, 30]), scroll: winds }
    const [without, within] = [{ outside: casing.outside, inside: casing.inside }, casing].map((c) => { const { solid, open } = cutFaces(c); return faces(filled(solid, open)) })
    expect(within).not.toBeCloseTo(without ?? 0, 0)
  })
})

describe('the wheel on its shaft', () => {
  // The numbers and the lens use one formula, and the bench turns a real solid. They have to say the same.
  it('is where a turn of the whole rotor takes it', async () => {
    const number = fc.double({ min: -5, max: 5, noNaN: true })
    const [zero, along] = [new THREE.Vector3(...onTurbo(0, [0, 0], 0)), new THREE.Vector3(...onTurbo(1, [0, 0], 0))]
    const axis = along.sub(zero).normalize()
    await fc.assert(fc.property(number, number, fc.double({ min: 0, max: 20, noNaN: true }), (side, up, turn) => {
      const real = new THREE.Vector3(...onTurbo(0, [side, up], 0)).sub(zero).applyAxisAngle(axis, turn).add(zero)
      expect(real.distanceTo(new THREE.Vector3(...onTurbo(0, wheelAt([side, up], turn), 0)))).toBeLessThan(1e-6)
    }), { numRuns: 100, seed: 18 })
  })
})

describe('the three as the engine put them together', () => {
  const feature = (id: string) => ({ id, size: { min: 1, max: 2 } })
  const fit = { bore: feature('bore'), spigot: feature('spigot'), register: feature('register'), throat: feature('throat'), wheel: feature('wheel') }
  const turnedBy = (a: number, [x, y]: Vec2): Vec2 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
  const state = (id: string, size: number, at: Vec2) => ({ [id]: { kind: 'cylinders' as const, cylinders: [{ size, ends: [at, at] as const }] } })

  it('are turned so that the gap is narrowest at the top, whichever way they were off', async () => {
    await fc.assert(fc.property(fc.double({ min: 0, max: 6.28, noNaN: true }), fc.double({ min: 0.01, max: 0.3, noNaN: true }), fc.double({ min: 0, max: 0.2, noNaN: true }), (way, spigot, throat) => {
      const off = (by: number) => turnedBy(way, [by, 0])
      const worst: Pick<WorstGap, 'links' | 'play' | 'wheel'> = {
        play: off(-0.05), wheel: { size: 52, offset: off(-0.04) },
        links: [{ part: 'housing', made: state('spigot', 90, off(spigot)), size: 16, shift: [0, 0], carries: off(spigot), carried: 90 }, { part: 'cover', made: state('throat', 53, off(throat)), size: 90.02, shift: off(0.01), carries: off(throat), carried: 53 }],
      }
      const { wheel, cover, at } = putTogether(worst, fit)
      const middle: Vec2 = [at.cover[0] + (cover['throat']?.off?.[0] ?? 0), at.cover[1] + (cover['throat']?.off?.[1] ?? 0)]
      // Straight down, by all that is off, with the axis of the shaft pushed the other way.
      expect(middle[0] - at.rotor[0]).toBeCloseTo(0, 9)
      expect(middle[1] - at.rotor[1]).toBeCloseTo(-(spigot + 0.01 + throat + 0.05), 9)
      expect(wheel.offset).toEqual([0, expect.closeTo(0.04, 9) as number])
    }), { numRuns: 60, seed: 19 })
  })

  it('go into the crate one at a time, with what is off about them at the top', () => {
    const [housing, cover, rotor] = [
      onePart(fit, 'spigot', { kind: 'cylinders', cylinders: [{ size: 89.94, ends: [[0.09, -0.12], [0.09, -0.12]] }] }),
      onePart(fit, 'throat', { kind: 'cylinders', cylinders: [{ size: 53, ends: [[0, 0], [0, 0]] }] }),
      onePart(fit, 'wheel', { kind: 'turned', sections: [{ size: 52, offset: [0.01, 0] }, { size: 52.02, offset: [0.03, 0.04] }] }),
    ]
    expect(housing).toEqual({ part: 'housing', made: { spigot: { size: 89.94, off: [expect.closeTo(0, 9), expect.closeTo(0.15, 9)] } } })
    expect(cover).toEqual({ part: 'cover', made: { throat: { size: 53, off: [0, 0] } } })
    expect(rotor).toEqual({ part: 'rotor', size: 52.02, offset: [0, expect.closeTo(0.05, 9)] })
    // Of an axis that leans, the end that is further off what it is measured from counts.
    const leans = onePart(fit, 'spigot', { kind: 'cylinders', cylinders: [{ size: 89.94, ends: [[0.05, 0], [0.04, 0]] }], others: { bore: { size: 16, ends: [[0.05, 0], [-0.06, 0]] } } }, 'bore')
    expect(leans).toMatchObject({ made: { spigot: { off: [expect.closeTo(0, 9), expect.closeTo(0.04, 9)] }, bore: { off: [expect.closeTo(0, 9), expect.closeTo(-0.06, 9)] } } })
    expect(() => onePart(fit, 'throat', { kind: 'turned', sections: [] })).toThrow('not round')
  })
})
