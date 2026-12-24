import { describe, expect, it } from 'vitest'
import { around, halfOf, type HalfRecipe, moldedHalf, piecesOf, silhouetteOf } from '../../src/parts/halves'
import { entries } from '../../src/app/puzzles'
import { drillParts, standing } from '../../src/parts/machines/drill'

const recipe: HalfRecipe = {
  id: 'half', thickness: { min: 19.8, max: 20.2 }, profile: 0.5, controls: [],
  half: { barrel: { from: 0, to: 90, wide: 44, round: 6 }, grip: [[24, 16, 0], [24, 0, 4], [82, 0, 4], [82, 16, 0]] },
  cradle: { from: 16, to: 90, at: 38, radius: 12 }, holes: { at: [[53, 8], [8, 38]], size: { min: 5, max: 5.05 }, square: 0.05, apart: 0.1 },
}
const area = (outline: readonly (readonly [number, number])[]) => outline.reduce((sum, [x, y], i) => { const [p, q] = outline[(i + 1) % outline.length] as readonly [number, number]; return sum + (x * q - p * y) / 2 }, 0)

describe('half of a housing', () => {
  it('has a face, two holes and a groove, and only the groove has no frame', () => {
    const part = moldedHalf(recipe)
    expect(part.features.map((f) => f.id)).toEqual(['face', 'first-hole', 'second-hole', 'cradle'])
    expect(part.controls.map((c) => c.target.feature)).toEqual(['face', 'first-hole', 'second-hole'])
    expect(halfOf(part)).toMatchObject({ high: 20, general: 0.5 })
  })

  it('falls apart into pieces that fill its outline once', () => {
    const body = halfOf(moldedHalf(recipe))
    if (!body) throw new Error('No half')
    const { cap, grip } = piecesOf(body)
    const { barrel } = body.half
    expect(area(cap) + area(grip) + (barrel.to - body.cradle.from) * barrel.wide).toBeCloseTo(area(silhouetteOf(body)), 6)
  })

  it.each<[string, Partial<HalfRecipe>, RegExp]>([
    ['a groove through its wall', { cradle: { ...recipe.cradle, radius: 21 } }, /through its wall/],
    ['a groove past its end', { cradle: { ...recipe.cradle, to: 95 } }, /past the end/],
    ['a hole in the groove', { holes: { ...recipe.holes, at: [[53, 8], [40, 38]] } }, /not in the solid part/],
    ['a grip that hangs loose', { half: { ...recipe.half, grip: [[24, 10, 0], [24, 0, 4], [82, 0, 4], [82, 10, 0]] } }, /underside of its barrel/],
  ])('refuses %s', (_name, change, message) => { expect(() => moldedHalf({ ...recipe, ...change })).toThrow(message) })
})

describe('the drill', () => {
  const drills = entries.map((e) => e.puzzle).filter((p) => p.machine && 'use' in p.machine && p.machine.use === 'cordless-drill')
  it.each(drills.map((p) => [p.id, p] as const))('stands on its battery with everything where the housing is: %s', (_id, puzzle) => {
    const body = halfOf(puzzle.problem.reference)
    if (!body) throw new Error('No half')
    const { nose, battery, trigger } = drillParts(body)
    expect(standing(body)).toBeCloseTo(body.cradle.at - battery.y[0], 9)
    // One behind the other, from the open end of the barrel.
    expect(nose[0]?.x[0]).toBeCloseTo(body.half.barrel.to, 9)
    nose.slice(1).forEach((n, i) => { expect(n.x[0]).toBeCloseTo(nose[i]?.x[1] ?? 0, 9) })
    // The trigger is held in the housing, and a finger can reach it.
    const inside = trigger.outline.filter((p) => around(silhouetteOf(body), p)).length
    expect(inside).toBeGreaterThan(0)
    expect(inside).toBeLessThan(trigger.outline.length)
  })
})
