import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../src/engine'
import { bow, curvedPlate, lathe, pin, plate, slab, type Solid, together } from '../../src/stage/solids'
import { volume } from './volume'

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

  it('follows a hole that leans along the cut', () => {
    const cut = { through: [40, 0] as Vec2, toward: [0, -1] as Vec2 }
    const leaning = [{ top: [43, 0] as Vec2, bottom: [38, 0] as Vec2, radius: 8 }, { top: [-41, 0] as Vec2, bottom: [-40, 0] as Vec2, radius: 8 }]
    const solid = plate(square, leaning, 0, 10, cut)
    // Leaning over does not change how much of the plate a hole takes.
    expect(volume(solid)).toBeCloseTo(10 * (7200 - disc(8)), -1)
    const at = solid.section?.getAttribute('position')
    const edges = (z: number) => Array.from({ length: at?.count ?? 0 }, (_, i) => i).filter((i) => at?.getZ(i) === z).map((i) => at?.getX(i) ?? 0)
    expect(edges(10).some((x) => Math.abs(x - 35) < 1e-4) && edges(0).some((x) => Math.abs(x - 30) < 1e-4)).toBe(true)
  })

  it('bows the underside up, or the top down', () => {
    const heights = (top: boolean) => {
      const at = bow(square, [], 2, 10, 3, top).body.getAttribute('position')
      const found = Array.from({ length: at.count }, (_, i): Vec2 => [at.getX(i), at.getZ(i)])
      return (x: number) => [...new Set(found.filter((p) => Math.abs(p[0] - x) < 1e-4).map((p) => Number(p[1].toFixed(3))))].sort((p, q) => p - q)
    }
    const [under, over] = [heights(false), heights(true)]
    expect([under(60), under(0)]).toEqual([[2, 12], [5, 12]])
    expect([over(60), over(0)]).toEqual([[2, 12], [2, 9]])
  })

  it('cuts off centre', () => {
    const solid = plate(square, [straight(0, 3, 8)], 0, 10, { through: [0, 0], toward: [0, 1] })
    // The hole's centre is 3 past the cut, so less than half of it is left behind.
    const segment = 64 * Math.acos(3 / 8) - 3 * Math.sqrt(64 - 9)
    expect(volume(solid)).toBeCloseTo(10 * (7200 - segment), -1)
  })

  // Whatever overlaps is shown on the cut face, so a tinted shape needs a wall there too.
  it('closes a tinted shape where it is cut', () => {
    const half = slab(square, 2, 10, { through: [0, 0], toward: [0, -1] })
    if (!half) throw new Error('Nothing left')
    expect(volume({ body: half })).toBeCloseTo(10 * 7200, 2)
    expect(slab(square, 2, 10, { through: [0, 61], toward: [0, -1] })).toBeUndefined()
  })

  it('halves a pin on the cut, keeps one behind it and removes one in front', () => {
    const cut = { through: [0, 0] as Vec2, toward: [1, 0] as Vec2 }
    const at = (x: number) => pin([x, 0], 5, 0, 10, cut)
    expect(volume(at(0) as Solid)).toBeCloseTo(5 * disc(5), 3)
    expect(volume(at(-20) as Solid)).toBeCloseTo(10 * disc(5), 3)
    expect(at(20)).toBeUndefined()
  })
})

describe('what is turned about an upright axis', () => {
  // A tube with a wall from 8 to 10, 20 high, and a ball of 10 on the axis.
  const tube: Vec2[] = [[8, 0], [10, 0], [10, 20], [8, 20]]
  const ball: Vec2[] = Array.from({ length: 49 }, (_, i) => { const a = ((i / 48) * 180 - 90) * (Math.PI / 180); return [10 * Math.max(0, Math.cos(a)), 10 * Math.sin(a)] })
  const cut = { through: [30, 0] as Vec2, toward: [0, -1] as Vec2 }
  const area = (s: Solid) => { const p = s.section?.getAttribute('position'); let sum = 0; for (let i = 0; p && i < p.count; i += 3) sum += Math.abs((p.getX(i + 1) - p.getX(i)) * (p.getZ(i + 2) - p.getZ(i)) - (p.getX(i + 2) - p.getX(i)) * (p.getZ(i + 1) - p.getZ(i))) / 2; return sum }

  it('is closed, hollow or not', () => {
    expect(volume(lathe(tube, [30, 0]))).toBeCloseTo(20 * (disc(10) - disc(8)), 2)
    expect(volume(lathe(ball, [0, 0])) / ((4 / 3) * Math.PI * 1000)).toBeCloseTo(1, 2)
  })

  it('shows both walls where it is cut open, and nothing of the nearer half', () => {
    const half = lathe(tube, [30, 0], cut, 0.1)
    expect(area(half)).toBeCloseTo(2 * 2 * 20, 4)
    const at = half.body.getAttribute('position')
    for (let i = 0; i < at.count; i++) expect(at.getY(i)).toBeGreaterThanOrEqual(-1e-4)
    // The face lies a hair further back than the cut.
    expect(half.section?.getAttribute('position').getY(0)).toBeCloseTo(0.1, 5)
  })

  it('takes several solids for one', () => {
    const both = together([lathe(tube, [30, 0], cut), lathe(ball, [30, 0], cut)])
    expect(area(both)).toBeCloseTo(80 + area(lathe(ball, [30, 0], cut)), 4)
    expect(together([lathe(tube, [0, 0])]).section).toBeUndefined()
  })
})
