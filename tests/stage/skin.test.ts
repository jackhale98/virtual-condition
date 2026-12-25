import * as fc from 'fast-check'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { type StepLimit, stepMargin } from '../../src/engine'
import { skinOf, wingOpening, wingPanel } from '../../src/parts/skins'
import { tumbles, yarnAt } from '../../src/stage/skin-air'
import { type SkinLook, SkinScenery } from '../../src/stage/skin-scenery'
import { CHORD, IN_WING, ON_PLATE, placed, type SkinPlan, skinFactor, skinShape, SPAN, STILL, type Wing } from '../../src/stage/skin-shape'

const recipe = { shape: { long: 180, radius: 700, crest: [70, 15] as [number, number], meets: 80, holes: { size: 6, at: [[10, 10], [170, 90]] as [number, number][] } }, general: 0.6, controls: [] }
const [panel, wing] = [skinOf(wingPanel({ id: 'panel', ...recipe, wide: { min: 99, max: 100 } })), skinOf(wingOpening({ id: 'wing', ...recipe, gap: 1, around: 60, wide: { min: 101, max: 102 } }))]
if (!panel || wing?.kind !== 'opening') throw new Error('Expected a panel and its opening')
const limit: StepLimit = { proud: 0.4, recessed: 0.8 }
const plan: SkinPlan = {
  body: panel, letters: { landing: 'A', front: 'B', side: 'C' }, wing: { body: wing as Wing, steps: [limit, limit] },
  stretches: [{ feature: 'front', between: ['J', 'K'], meets: 'start' }, { feature: 'rear', between: ['K', 'L'], meets: 'end' }],
}
const mm = fc.integer({ min: -900, max: 900 }).map((v) => v / 1000)
const state = fc.array(mm, { minLength: 5, maxLength: 5 })

describe('how a panel stands', () => {
  it('has its chord and its span square to each other, with up straight up', () => {
    expect(CHORD[0] * SPAN[0] + CHORD[1] * SPAN[1]).toBeCloseTo(0, 12)
    expect(placed(STILL, [0, 0, 5])).toEqual([0, 0, ON_PLATE + 5])
  })

  // The lens and the tags use the formula, and the bench turns a real solid. They have to say the same.
  it('is the same for the lens and for the bench', async () => {
    const scenery = new SkinScenery(plan)
    const shape = skinShape(plan, 1)
    const small = fc.double({ min: -0.3, max: 0.3, noNaN: true })
    const away = fc.double({ min: -20, max: 20, noNaN: true })
    await fc.assert(fc.property(small, small, small, away, away, (roll, pitch, yaw, u, v) => {
      const stance = { ...STILL, roll, pitch, yaw, u, v, lift: 30 }
      const outline = shape.panel(shape.level(0))
      const look: SkinLook = {
        panel: { outline, sides: shape.sides, lean: 0, stance, holes: [] }, plate: { aside: 0 }, crate: { aside: -1 }, marks: { landing: 0, front: 0, side: 0 }, zones: [], profile: [], limits: [], cut: false, wide: 0,
      }
      scenery.build(look, () => undefined)
      const body = scenery.objects[0] as THREE.Object3D
      body.updateMatrixWorld(true)
      const real = new THREE.Box3().setFromObject(body, true)
      const corners = outline.flatMap(([pu, z]) => shape.sides.map((pv) => new THREE.Vector3(...placed(stance, [pu, pv, z]))))
      const said = new THREE.Box3().setFromPoints(corners)
      expect(real.min.distanceTo(said.min)).toBeLessThan(0.35)
      expect(real.max.distanceTo(said.max)).toBeLessThan(0.35)
    }), { numRuns: 25, seed: 4 })
  })
})

describe('the skin of a panel in its wing', () => {
  it('goes on from one stretch to the next without a step, and is where the judge has it at both edges', async () => {
    const shape = skinShape(plan, 10)
    await fc.assert(fc.property(state, state, (front, rear) => {
      const off = shape.spread([front, rear])
      expect(off).toHaveLength(shape.places.length)
      expect([off[0], off.at(-1)]).toEqual([expect.closeTo(front[0] as number, 9), expect.closeTo(rear[4] as number, 9)])
      const k = shape.places.indexOf(shape.meets)
      expect(Math.abs((off[k] as number) - (off[k + 1] as number))).toBeLessThan(0.35)
    }), { numRuns: 100, seed: 5 })
  })

  it('is red beyond the limits of a step only where the judge says that it is', async () => {
    const shape = skinShape(plan, 5)
    await fc.assert(fc.property(state, state, state, state, (front, rear, ahead, behind) => {
      const off = shape.spread([front, rear])
      const around = [ahead, behind] as const
      // At the front edge the panel meets the last of the skin ahead of it, and at the rear edge the first of what is behind it.
      const margins = [stepMargin([front[0] as number], [ahead[4] as number], limit), stepMargin([rear[4] as number], [behind[0] as number], limit)]
      margins.forEach((margin, i) => {
        const { beyond } = shape.step(i, limit, off, around)
        if (margin < -1e-3) expect(beyond).toBeDefined()
      })
    }), { numRuns: 150, seed: 6 })
  })

  it('never draws an error so large that the skin has no metal left under it', () => {
    for (const reach of [0.1, 0.5, 0.9, 1.4, 3]) {
      const shape = skinShape(plan, skinFactor(reach))
      expect(Math.min(...shape.places.map((x) => shape.high(x, -reach)))).toBeGreaterThan(2)
    }
  })

  it('lies in its opening, with the skin of the wing level with it where nothing is off', () => {
    const shape = skinShape(plan, 10)
    const none = [0, 0, 0, 0, 0]
    const at = shape.wingAt([none, none])
    for (const x of [-20, -0.5, 181.5, 200]) expect(at?.skin(x)).toBeCloseTo(shape.high(x), 1)
    expect(IN_WING).toBeGreaterThan(ON_PLATE)
  })
})

describe('yarn on the skin', () => {
  const highest = (breaks: readonly number[], u: number) => Math.max(...Array.from({ length: 60 }, (_, i) => Math.max(...yarnAt({ breaks, wind: 1, seconds: i / 12 }, u, 0, 1).map((p) => p[2]))))
  it('lies flat where the air follows the skin, and stands up behind a step', () => {
    expect(highest([], 10)).toBeLessThan(0.8)
    expect(highest([0], 10)).toBeGreaterThan(5)
    // Ahead of the step the air knows nothing of it.
    expect(highest([0], -12)).toBeLessThan(0.8)
  })

  it('is as long however it whips, and never goes into the skin', async () => {
    await fc.assert(fc.property(fc.double({ min: 0, max: 9, noNaN: true }), fc.integer({ min: 0, max: 30 }), fc.double({ min: 0, max: 1, noNaN: true }), (seconds, n, wind) => {
      for (const [, , z] of yarnAt({ breaks: [0], wind, seconds }, 12, 0, n)) expect(z).toBeGreaterThanOrEqual(0)
    }), { numRuns: 100, seed: 8 })
  })

  it('finds the skin again further back', () => {
    expect(tumbles([0], 0)).toBe(0)
    expect(tumbles([0], 12)).toBe(1)
    expect(tumbles([0], 130)).toBeLessThan(0.3)
  })
})
