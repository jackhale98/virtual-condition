import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../src/engine'
import { curvedPlate, pin, plate, type Solid } from '../../src/stage/solids'

/** Volume from the surface alone. It is only right when the surface is closed and faces outward. */
function volume({ body, section }: Solid): number {
  let sum = 0
  for (const g of section ? [body, section] : [body]) {
    const p = g.getAttribute('position')
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i)
    for (let i = 0; i < p.count; i += 3) sum += at(i).dot(at(i + 1).cross(at(i + 2))) / 6
  }
  return sum
}

const square: Vec2[] = [[-60, -60], [60, -60], [60, 60], [-60, 60]]
const straight = (x: number, y: number, radius: number) => ({ top: [x, y] as Vec2, bottom: [x, y] as Vec2, radius })
const four = [straight(40, 40, 8), straight(-40, 40, 8), straight(-40, -40, 8), straight(40, -40, 8)]
const disc = (r: number) => 36 * r * r * Math.sin(Math.PI / 36) // the 72-sided polygon that is drawn

describe('solid shapes', () => {
  it('makes a closed plate with holes', () => {
    expect(volume(plate(square, four, 0, 10))).toBeCloseTo(10 * (120 * 120 - 4 * disc(8)), 2)
  })

  it('makes a closed plate with leaning holes', () => {
    const leaning = [{ top: [2, 0] as Vec2, bottom: [-2, 0] as Vec2, radius: 8 }]
    const v = volume(plate(square, leaning, 0, 10))
    expect(v).toBeGreaterThan(10 * (120 * 120 - disc(8)) - 40)
    expect(v).toBeLessThan(10 * 120 * 120)
  })

  it('makes a closed plate whose walls lean', () => {
    const under = square.map(([x, y]): Vec2 => [x + 3, y])
    expect(volume(curvedPlate(square, 0, 10))).toBeCloseTo(10 * 120 * 120, 2)
    // Leaning over does not change the volume between two faces of the same size.
    expect(volume(curvedPlate(square, 0, 10, { under }))).toBeCloseTo(10 * 120 * 120, 2)
    expect(() => curvedPlate(square, 0, 10, { under: under.slice(1) })).toThrow(/same number/)
  })

  // Half the plate remains: two whole half-holes on the diagonal and one full hole behind it.
  it('cuts a plate along a diagonal through two holes', () => {
    const cut = { through: [40, 40] as Vec2, toward: [Math.SQRT1_2, -Math.SQRT1_2] as Vec2 }
    const solid = plate(square, four, 0, 10, cut)
    expect(volume(solid)).toBeCloseTo(10 * (7200 - 2 * disc(8)), -1)
    expect(solid.section).toBeDefined()
  })

  it('cuts off centre', () => {
    const solid = plate(square, [straight(0, 3, 8)], 0, 10, { through: [0, 0], toward: [0, 1] })
    // The hole's centre is 3 past the cut, so less than half of it is left behind.
    const segment = 64 * Math.acos(3 / 8) - 3 * Math.sqrt(64 - 9)
    expect(volume(solid)).toBeCloseTo(10 * (7200 - segment), -1)
  })

  it('halves a pin on the cut, keeps one behind it and removes one in front', () => {
    const cut = { through: [0, 0] as Vec2, toward: [1, 0] as Vec2 }
    const at = (x: number) => pin([x, 0], 5, 0, 10, cut)
    expect(volume(at(0) as Solid)).toBeCloseTo(5 * disc(5), 3)
    expect(volume(at(-20) as Solid)).toBeCloseTo(10 * disc(5), 3)
    expect(at(20)).toBeUndefined()
  })
})
