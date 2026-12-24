import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, type Control, createJudge, findLoose, flatWidth, inspect, type Part, releaseSteps, requireFeature, type Requirement, slabFrames, slabHold, slabRoom, type SlabState } from '../../src/engine'
import { frame, seal, spacer } from '../../src/engine/rules/examples'
import { prepareCheck } from '../../src/engine/judge/requirements'

const flat = (value: number, on: 'surface' | 'size' = 'surface', modifier?: 'M'): Control => frame('flatness', { value, attach: on, datums: [], ...(modifier && { modifier }) })
const parallel = (value: number): Control => frame('parallelism', { value })
const check = (part: Part, type: 'max-gap' | 'max-variation', limit: number) => {
  const requirement: Requirement = { type, part: part.id, feature: 'tested', limit }
  return prepareCheck(requirement, new Map([[part.id, part]]))
}
const accepts = (part: Part, state: SlabState) => inspect(part, 'tested', { kind: 'slab', ...state })
/** A cover on its sealing face, arched by `bow` and as thick as `size` everywhere. */
const arched = (size: number, bow: number): SlabState => {
  const face = [0, 0.75, 1, 0.75, 0].map((u) => bow * u)
  return { face, back: face.map((h) => h + size) }
}
/** A spacer on a flat face, thicker toward one side by `tilt`. */
const wedge = (size: number, tilt: number): SlabState => ({ face: [-1, -0.5, 0, 0.5, 1].map((u) => size + (tilt * u) / 2), back: [0, 0, 0, 0, 0] })

const value = fc.double({ min: 0.001, max: 0.8, noNaN: true })
const thickness = fc.tuple(fc.double({ min: 3, max: 30, noNaN: true }), fc.double({ min: 0.01, max: 0.6, noNaN: true })).map(([min, more]) => ({ min, max: min + more }))
const nothing = fc.constant<Control[]>([])

describe('how flat a face is', () => {
  it.each<[string, number[], number]>([
    ['level', [3, 3, 3, 3, 3], 0], ['tilted', [0, 1, 2, 3, 4], 0], ['arched', [0, 3, 4, 3, 0], 4],
    // The two planes may tilt to lie as close together as they can.
    ['arched and tilted', [0, 4, 6, 6, 4], 4], ['one corner up', [0, 0, 0, 0, 2], 1.5],
  ])('%s', (_name, heights, width) => { expect(flatWidth(heights)).toBeCloseTo(width, 9) })

  it('never changes when the whole face is moved or tilted', async () => {
    const height = fc.double({ min: -1, max: 1, noNaN: true })
    await fc.assert(fc.property(fc.array(height, { minLength: 5, maxLength: 5 }), height, height, (heights, up, tilt) => {
      expect(flatWidth(heights.map((h, i) => h + up + tilt * i))).toBeCloseTo(flatWidth(heights), 9)
    }), { numRuns: 200, seed: 3 })
  })
})

describe('Rule #1 on a thickness', () => {
  it('lets a cover arch only by as much as it is under its largest size', () => {
    const plain = seal([])
    expect(accepts(plain, arched(8.2, 0))).toBe(true)
    expect(accepts(plain, arched(8.2, 0.001))).toBe(false)
    expect(accepts(plain, arched(7.8, 0.4))).toBe(true)
    expect(accepts(plain, arched(7.8, 0.401))).toBe(false)
    expect(accepts(plain, arched(7.79, 0))).toBe(false)
  })

  it('still applies when flatness points at a face, and gives way when it is on the dimension', () => {
    expect(accepts(seal([flat(0.05)]), arched(8.2, 0.05))).toBe(false)
    expect(accepts(seal([flat(0.05)]), arched(8, 0.05))).toBe(true)
    expect(accepts(seal([flat(0.05)]), arched(8, 0.051))).toBe(false)
    expect(accepts(seal([flat(0.05, 'size')]), arched(8.2, 0.05))).toBe(true)
    expect(accepts(seal([flat(0.05, 'size')]), arched(7.8, 0.051))).toBe(false)
    // At MMC the room for bending grows as the cover gets thinner.
    expect(accepts(seal([flat(0.05, 'size', 'M')]), arched(7.8, 0.45))).toBe(true)
    expect(accepts(seal([flat(0.05, 'size', 'M')]), arched(7.8, 0.451))).toBe(false)
  })

  it('lets a spacer be a wedge within its size, unless a frame holds it parallel', () => {
    expect(accepts(spacer([]), wedge(25, 0.2))).toBe(true)
    expect(accepts(spacer([]), wedge(25, 0.21))).toBe(false)
    // A wedge is perfectly flat.
    expect(accepts(spacer([flat(0.01)]), wedge(25, 0.2))).toBe(true)
    expect(accepts(spacer([parallel(0.04)]), wedge(25, 0.04))).toBe(true)
    expect(accepts(spacer([parallel(0.04)]), wedge(25, 0.041))).toBe(false)
  })
})

describe('the worst face that a drawing allows', () => {
  it.each<[string, Part, 'max-gap' | 'max-variation', number]>([
    // 8.2 less 7.8, by Rule #1.
    ['a cover with only its thickness', seal([]), 'max-gap', 0.4],
    ['flatness on the sealing face', seal([flat(0.05)]), 'max-gap', 0.05],
    ['flatness on that face looser than its size', seal([flat(0.6)]), 'max-gap', 0.4],
    // The middle plane stays within 0.05, and each side of it can be anywhere from 3.9 to 4.1 thick.
    ['flatness on the thickness', seal([flat(0.05, 'size')]), 'max-gap', 0.25],
    ['flatness on the thickness at MMC', seal([flat(0.05, 'size', 'M')]), 'max-gap', 0.45],
    ['a spacer with only its thickness', spacer([]), 'max-variation', 0.2],
    ['a flat spacer', spacer([flat(0.04)]), 'max-variation', 0.2],
    ['a parallel spacer', spacer([parallel(0.04)]), 'max-variation', 0.04],
    ['a spacer less parallel than its size', spacer([parallel(0.3)]), 'max-variation', 0.2],
    ['a flat and parallel spacer', spacer([parallel(0.04), flat(0.01)]), 'max-variation', 0.04],
    ['a spacer flat on its thickness', spacer([flat(0.04, 'size')]), 'max-variation', 0.2],
  ])('%s', (_name, part, type, worst) => {
    expect(check(part, type, worst).closedForm()).toBeCloseTo(0, 9)
    expect(check(part, type, 0.01).closedForm()).toBeCloseTo(0.01 - worst, 9)
  })

  const drawings = fc.oneof(
    fc.tuple(fc.constant('max-gap' as const), thickness, fc.oneof(nothing, value.map((v) => [flat(v)]), value.map((v) => [flat(v, 'size')]), value.map((v) => [flat(v, 'size', 'M')]))),
    fc.tuple(fc.constant('max-variation' as const), thickness, fc.oneof(nothing, value.map((v) => [flat(v)]), value.map((v) => [flat(v, 'size')]), value.map((v) => [parallel(v)]), fc.tuple(value, value).map(([a, b]) => [parallel(a), flat(b)]))),
  )

  it('is found by search and by formula alike, and is legal', async () => {
    await fc.assert(fc.property(drawings, ([type, size, controls]) => {
      const part = (type === 'max-gap' ? seal : spacer)(controls, size)
      const { closedForm, search } = check(part, type, 0.05)
      const worst = search()
      expect(Math.abs(closedForm() - worst.margin)).toBeLessThan(2e-6)
      if (worst.type !== 'max-gap' && worst.type !== 'max-variation') throw new Error('The wrong kind of worst case')
      expect(accepts(part, worst.state)).toBe(true)
    }), { numRuns: 200, seed: 21 })
  })

  it('no random legal part is worse', async () => {
    const wave = fc.array(fc.double({ min: -0.5, max: 0.5, noNaN: true }), { minLength: 5, maxLength: 5 })
    await fc.assert(fc.property(drawings, wave, wave, fc.double({ min: 0, max: 1, noNaN: true }), ([type, size, controls], one, two, share) => {
      const part = (type === 'max-gap' ? seal : spacer)(controls, size)
      const at = size.min + share * (size.max - size.min)
      const make = (k: number): SlabState => {
        const face = one.map((h) => k * h)
        return type === 'max-gap' ? { face, back: face.map((h, i) => h + at + k * (two[i] ?? 0)) } : { face: face.map((h) => h + at), back: one.map(() => 0) }
      }
      let k = 1
      while (!accepts(part, make(k)) && k > 1e-6) k *= 0.8
      const state = make(k)
      if (!accepts(part, state)) return
      const { closedForm, works } = check(part, type, 0.05)
      const reach = type === 'max-gap' ? flatWidth(state.face) : Math.max(...state.face) - Math.min(...state.face)
      expect(reach).toBeLessThanOrEqual(0.05 - closedForm() + 2e-6)
      expect(works({ kind: 'slab', ...state })).toBe(reach <= 0.05 + 1e-6)
    }), { numRuns: 400, seed: 22 })
  })
})

// A brake disc has to go into its caliper, and may not be so thin that the pads run out of travel.
describe('a thickness that has to stay between two others', () => {
  const within = (part: Part, from = 24.9, to = 25.1) => prepareCheck({ type: 'thickness-within', part: part.id, feature: 'tested', from, to }, new Map([[part.id, part]]))
  it.each<[string, Part, number]>([
    ['exactly what is allowed', spacer([]), 0],
    ['too thick', spacer([], { min: 24.9, max: 25.13 }), -0.03],
    ['too thin', spacer([], { min: 24.85, max: 25.1 }), -0.05],
    ['room at both ends', spacer([], { min: 24.96, max: 25.08 }), 0.02],
    // No frame on the face makes the part any thinner or thicker than its limits.
    ['with a frame on the face', spacer([parallel(0.04)]), 0], ['with flatness on the thickness', spacer([flat(0.04, 'size')]), 0],
  ])('%s', (_name, part, margin) => {
    const { closedForm, search } = within(part)
    expect(closedForm()).toBeCloseTo(margin, 9)
    expect(Math.abs(search().margin - margin)).toBeLessThan(2e-6)
  })

  it('is found by search and by formula alike, and is legal', async () => {
    const around = fc.double({ min: -0.3, max: 0.3, noNaN: true })
    await fc.assert(fc.property(thickness, around, around, fc.oneof(nothing, value.map((v) => [flat(v)]), value.map((v) => [parallel(v)]), value.map((v) => [flat(v, 'size')])), (size, low, high, controls) => {
      const part = spacer(controls, size)
      const { closedForm, search } = within(part, size.min + low, size.max + 0.7 + high)
      const worst = search()
      expect(Math.abs(closedForm() - worst.margin)).toBeLessThan(2e-6)
      if (worst.type !== 'thickness-within') throw new Error('The wrong kind of worst case')
      expect(accepts(part, worst.state)).toBe(true)
    }), { numRuns: 120, seed: 31 })
  })

  it('scores each part by its own thickest and thinnest places', () => {
    const { works } = within(spacer([]))
    const at = (state: SlabState) => works({ kind: 'slab', ...state })
    expect([at(wedge(25, 0.2)), at(wedge(25, 0.21)), at(wedge(25.1, 0)), at(wedge(25.05, 0.12))]).toEqual([true, false, true, false])
  })

  it('needs a part that stands on its other face', () => {
    const { closedForm, search } = within(seal([]), 7.8, 8.2)
    expect(closedForm).toThrow('stands on')
    expect(search).toThrow('stands on')
  })
})

describe('the worst face, as it is shown', () => {
  const worst = (part: Part, type: 'max-gap' | 'max-variation') => { const w = check(part, type, 0.01).search(); if (w.type !== type) throw new Error('The wrong kind'); return w.state }
  it('sticks out in its middle, so that the gap is open all round the rim', () => {
    for (const part of [seal([]), seal([flat(0.05)]), seal([flat(0.05, 'size')])]) {
      const { face } = worst(part, 'max-gap')
      expect(face[2]).toBeCloseTo(0, 5)
      expect(face[0]).toBeCloseTo(face[4] ?? NaN, 5)
    }
  })
  it('is a plain wedge on a spacer', () => {
    for (const part of [spacer([]), spacer([flat(0.04)]), spacer([parallel(0.04)])]) {
      const { face } = worst(part, 'max-variation')
      expect(flatWidth(face)).toBeLessThan(1e-5)
    }
  })
})

describe('what a face needs on its drawing', () => {
  const found = (part: Part) => checkDrawing(part).map((h) => h.rule)
  it('takes a cover or a spacer with only its thickness, because that limits its shape too', () => {
    for (const part of [seal([]), spacer([])]) {
      expect(found(part)).toEqual([])
      expect(findLoose(part)).toEqual([])
    }
  })

  it('asks what holds the outside square, but not where it is, since nothing else is measured from it', () => {
    const bare = { ...spacer([]), controls: spacer([]).controls.filter((c) => c.target.feature !== 'outside') }
    expect(found(bare)).toEqual(['uncontrolled'])
    // With a hole in it, the two have to be placed from each other.
    const bored = spacer([])
    expect(findLoose({ ...bored, features: [...bored.features, { kind: 'cylinders', id: 'hole', material: 'internal', centers: [[0, 0]], size: { min: 8, max: 8.1 }, statedCount: 1, squareTo: 'face' }] }).map((l) => l.feature)).toEqual(['outside', 'hole'])
  })

  it.each<[string, Part, string[]]>([
    ['a datum on flatness', spacer([frame('flatness')]), ['form-no-datums']],
    ['parallel to nothing', spacer([frame('parallelism', { datums: [] })]), ['orientation-needs-datum']],
    ['a diameter symbol on a flat face', spacer([frame('parallelism', { diameter: true })]), ['no-diameter-symbol']],
    ['a modifier on a face', spacer([frame('parallelism', { modifier: 'M' })]), ['modifier-needs-size']],
    ['a cover that is parallel to itself', seal([parallel(0.05)]), ['datum-not-itself']],
    ['flatness at LMC', seal([frame('flatness', { attach: 'size', modifier: 'L', datums: [] })]), ['judged-yet']],
    ['parallelism on the thickness', spacer([frame('parallelism', { attach: 'size' })]), ['judged-yet']],
  ])('is sent back: %s', (_name, part, rules) => { expect(found(part)).toEqual(rules) })

  it('tells the live view how far a face may still go', () => {
    const room = (part: Part, at: { size: number; tilt?: number }, way: 1 | -1 = 1) => slabRoom(requireFeature(part, 'tested', 'slab'), slabFrames(part, 'tested'), at, way)
    expect(room(seal([]), { size: 7.9, tilt: 0 }, -1)).toBeCloseTo(0.3, 5)
    expect(room(seal([flat(0.05)]), { size: 7.9, tilt: 0 }, -1)).toBeCloseTo(0.05, 5)
    expect(room(spacer([]), { size: 25 })).toBeCloseTo(0.2, 5)
    expect(room(spacer([parallel(0.04)]), { size: 25 })).toBeCloseTo(0.04, 5)
    // Halfway out, half of the tilt and three quarters of the bow add up: 0.01 + 0.75 × 0.0133 = 0.02.
    expect(room(spacer([parallel(0.04)]), { size: 25, tilt: 0.04 })).toBeCloseTo(0.04 / 3, 5)
  })

  it('tells the live view what holds the face', () => {
    expect(slabHold(seal([]), 'tested')).toEqual({ rule1: true })
    expect(slabHold(seal([flat(0.05)]), 'tested')).toMatchObject({ rule1: true, flat: { value: 0.05 } })
    expect(slabHold(seal([flat(0.05, 'size')]), 'tested')).toMatchObject({ rule1: false, middle: { value: 0.05 } })
    expect(slabHold(spacer([parallel(0.04), flat(0.01)]), 'tested')).toMatchObject({ rule1: true, flat: { value: 0.01 }, parallel: { value: 0.04 } })
  })
})

describe('a spacer and a cover, judged and released', () => {
  const judge = createJudge({
    parts: [spacer([])], player: { part: 'spacer', features: ['tested'] }, requirements: [{ type: 'max-variation', part: 'spacer', feature: 'tested', limit: 0.04 }],
    batch: { tested: { kind: 'slab', seed: 1, count: 500, size: { min: 24.92, max: 25.08 }, bendSpread: 0.004, tiltSpread: 0.02 } }, reference: spacer([parallel(0.04)]), solvedAt: 0.95,
  })
  it('has parallelism as its answer, and flatness as a trap', () => {
    expect(judge(spacer([parallel(0.04)]))).toMatchObject({ outcome: 'solved', margin: expect.closeTo(0, 9) as number })
    expect(judge(spacer([flat(0.04)]))).toMatchObject({ outcome: 'jams', margin: expect.closeTo(-0.16, 9) as number })
    expect(judge(spacer([parallel(0.02)]))).toMatchObject({ outcome: 'wasteful' })
  })

  it('stands on its datum before it is measured', () => {
    const steps = (controls: Control[]) => releaseSteps(spacer(controls), 'tested', judge(spacer(controls)))
    expect(steps([parallel(0.04)]).map((s) => s.kind)).toEqual(['seat', 'sweep', 'sweep-section'])
    expect(steps([parallel(0.02)]).at(-1)?.kind).toBe('scrap')
    expect(steps([flat(0.04)])[1]).toMatchObject({ kind: 'sweep', variation: expect.closeTo(0.2, 6) as number, limit: 0.04 })
    const thick = spacer([], { min: 24.9, max: 25.2 })
    const fit = prepareCheck({ type: 'thickness-within', part: 'spacer', feature: 'tested', from: 24.9, to: 25.1 }, new Map([['spacer', thick]]))
    expect(releaseSteps(thick, 'tested', { outcome: 'jams', rules: [], margin: fit.closedForm(), worst: fit.search() })).toMatchObject([{ kind: 'seat' }, { kind: 'close', thick: expect.closeTo(25.2, 5) as number, from: 24.9, to: 25.1 }, { kind: 'close-section' }])
    const cover = seal([flat(0.1)])
    const { closedForm, search } = check(cover, 'max-gap', 0.05)
    expect(releaseSteps(cover, 'tested', { outcome: 'jams', rules: [], margin: closedForm(), worst: search() }).map((s) => s.kind)).toEqual(['seat', 'gap', 'gap-section'])
  })
})
