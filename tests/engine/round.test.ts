import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, type Control, createJudge, type CylinderState, findLoose, inspect, type Part, releaseSteps, type Requirement, type SizeLimits, straightHold } from '../../src/engine'
import { bossPlate, frame, housing, locatedFrom, rod } from '../../src/engine/rules/examples'
import { prepareCheck } from '../../src/engine/judge/requirements'

const straight = (value: number, modifier?: 'M' | 'L', attach: 'size' | 'surface' = 'size'): Control =>
  frame('straightness', { value, attach, diameter: attach === 'size', datums: [], ...(modifier && { modifier }) })
const square = (value: number, modifier?: 'M' | 'L'): Control => frame('perpendicularity', { value, ...(modifier && { modifier }) })
const check = (part: Part, opening: number) => {
  const requirement: Requirement = { type: 'passes-through', part: part.id, feature: 'tested', opening }
  return prepareCheck(requirement, new Map([[part.id, part]]))
}
const accepts = (part: Part, state: CylinderState) => inspect(part, 'tested', { kind: 'cylinders', cylinders: [state] })
const bent = (size: number, bow: number): CylinderState => ({ size, ends: [[0, 0], [0, 0]], bow })
const leaning = (size: number, lean: number, bow = 0): CylinderState => ({ size, ends: [[lean / 2, 0], [-lean / 2, 0]], bow })

describe('Rule #1 on a rod', () => {
  const plain = rod([], { min: 9.9, max: 10 })
  it('lets a rod bend only by as much as it is under its largest size', () => {
    expect(accepts(plain, bent(10, 0))).toBe(true)
    expect(accepts(plain, bent(10, 0.001))).toBe(false)
    expect(accepts(plain, bent(9.93, 0.07))).toBe(true)
    expect(accepts(plain, bent(9.93, 0.071))).toBe(false)
  })

  it('still applies when straightness points at the surface, which can only ask for more', () => {
    const surface = rod([straight(0.06, undefined, 'surface')], { min: 9.9, max: 10 })
    expect(accepts(surface, bent(10, 0.02))).toBe(false)
    expect(accepts(surface, bent(9.9, 0.06))).toBe(true)
    expect(accepts(surface, bent(9.9, 0.061))).toBe(false)
  })

  it('gives way when straightness is on the size dimension', () => {
    const onSize = rod([straight(0.06)], { min: 9.9, max: 10 })
    expect(accepts(onSize, bent(10, 0.06))).toBe(true)
    expect(accepts(onSize, bent(9.9, 0.061))).toBe(false)
    const bonus = rod([straight(0.06, 'M')], { min: 9.9, max: 10 })
    expect(accepts(bonus, bent(9.9, 0.16))).toBe(true)
    expect(accepts(bonus, bent(9.9, 0.161))).toBe(false)
  })
})

describe('passing through a round opening', () => {
  it.each<[string, Part, number]>([
    ['size alone, by Rule #1', rod([], { min: 9.9, max: 10 }), 10],
    ['straightness on the surface', rod([straight(0.06, undefined, 'surface')], { min: 9.9, max: 10 }), 10],
    ['straightness on the size, RFS', rod([straight(0.06)], { min: 9.9, max: 10 }), 10.06],
    ['straightness on the size, MMC', rod([straight(0.06, 'M')], { min: 9.9, max: 10 }), 10.06],
    ['straightness on the size, LMC', rod([straight(0.06, 'L')], { min: 9.9, max: 10 }), 10.16],
    ['a boss square within 0.1 at MMC', bossPlate([square(0.1, 'M')], { min: 11.9, max: 12 }), 12.1],
    ['a boss square within 0.1 at LMC', bossPlate([square(0.1, 'L')], { min: 11.9, max: 12 }), 12.2],
  ])('needs an opening of the right size: %s', (_name, part, needs) => {
    expect(check(part, needs).closedForm()).toBeCloseTo(0, 9)
    expect(check(part, needs - 0.01).closedForm()).toBeCloseTo(-0.01, 9)
  })

  const limits = fc.tuple(fc.double({ min: 5, max: 30, noNaN: true }), fc.double({ min: 0.01, max: 0.5, noNaN: true })).map(([min, more]): SizeLimits => ({ min, max: min + more }))
  const frames = fc.record({
    kind: fc.constantFrom('none', 'surface', 'straight', 'square'), value: fc.double({ min: 0.001, max: 0.6, noNaN: true }),
    modifier: fc.constantFrom(undefined, 'M', 'L') as fc.Arbitrary<'M' | 'L' | undefined>,
  })
  const drawn = ({ kind, value, modifier }: { kind: string; value: number; modifier: 'M' | 'L' | undefined }, size: SizeLimits): Part =>
    kind === 'none' ? rod([], size) : kind === 'surface' ? rod([straight(value, undefined, 'surface')], size)
      : kind === 'straight' ? rod([straight(value, modifier)], size) : bossPlate([square(value, modifier)], size)

  it('search and formula agree, and the worst one is legal', async () => {
    await fc.assert(fc.property(limits, frames, fc.double({ min: 5, max: 31, noNaN: true }), (size, how, opening) => {
      const part = drawn(how, size)
      const { closedForm, search } = check(part, opening)
      const worst = search()
      expect(Math.abs(closedForm() - worst.margin)).toBeLessThan(2e-6)
      if (worst.type !== 'passes-through') throw new Error('The wrong kind of worst case')
      expect(accepts(part, worst.state)).toBe(true)
      expect(worst.needs).toBeCloseTo(opening - worst.margin, 9)
    }), { numRuns: 150, seed: 11 })
  })

  it('no random legal part needs more room than the worst one', async () => {
    const share = fc.double({ min: 0, max: 1, noNaN: true })
    await fc.assert(fc.property(limits, frames, share, share, share, (size, how, s, b, l) => {
      const part = drawn(how, size)
      const [at, bow, lean] = [size.min + s * (size.max - size.min), b * 1.2, how.kind === 'square' ? l * 1.2 : 0]
      // Shrinks a random part until inspection takes it.
      let state = leaning(at, lean, bow)
      for (let k = 1; !accepts(part, state) && k > 1e-6; k *= 0.8) state = leaning(at, lean * k, bow * k)
      if (!accepts(part, state)) return
      expect(at + (state.bow ?? 0) + Math.hypot(state.ends[0][0] - state.ends[1][0], 0)).toBeLessThanOrEqual(check(part, 10).search().margin * -1 + 10 + 2e-6)
    }), { numRuns: 300, seed: 12 })
  })

  it('says whether one manufactured part goes through', () => {
    const { works } = check(rod([]), 10.06)
    const through = (state: CylinderState) => works({ kind: 'cylinders', cylinders: [state] })
    expect([through(bent(9.95, 0.11)), through(bent(9.95, 0.12)), through(bent(10.06, 0))]).toEqual([true, false, true])
    // A boss has to be square as well, because its face must come to rest.
    const boss = check(bossPlate([square(0.1, 'M')]), 12.1)
    expect(boss.works({ kind: 'cylinders', cylinders: [leaning(12, 0.09)] })).toBe(true)
    expect(boss.works({ kind: 'cylinders', cylinders: [leaning(12, 0.11)] })).toBe(false)
  })
})

describe('what a round feature needs on its drawing', () => {
  const found = (part: Part) => checkDrawing(part).map((h) => h.rule)
  it('takes a rod with nothing but its size, because Rule #1 holds its shape', () => {
    expect(found(rod([]))).toEqual([])
    expect(findLoose(rod([]))).toEqual([])
  })

  it.each<[string, Part, string[]]>([
    ['no diameter symbol on the size', rod([frame('straightness', { attach: 'size', diameter: false, datums: [] })]), ['axis-needs-round-zone']],
    ['a diameter symbol on the surface', rod([frame('straightness', { attach: 'surface', diameter: true, datums: [] })]), ['no-diameter-symbol']],
    ['a modifier on the surface', rod([straight(0.06, 'M', 'surface')]), ['modifier-needs-size']],
    ['a datum on a form control', rod([frame('straightness', { attach: 'size', diameter: true })]), ['form-no-datums', 'datum-not-itself']],
    ['a boss with nothing on it', bossPlate([]), ['uncontrolled']],
    ['a boss held one way only', bossPlate([frame('perpendicularity', { diameter: false })]), ['axis-needs-round-zone']],
    ['a boss held square to nothing', bossPlate([frame('perpendicularity', { datums: [] })]), ['orientation-needs-datum', 'uncontrolled']],
    ['a boss that is only straight', bossPlate([straight(0.05)]), ['uncontrolled']],
    ['a boss positioned from a face that gives it no place', bossPlate([frame('position')]), ['position-needs-a-place']],
  ])('is sent back: %s', (_name, part, rules) => { expect(found(part)).toEqual(rules) })

  it('leaves a bore alone whose lean is only refined one way, since position already holds it', () => {
    const refined = housing([locatedFrom('A', 'B', 'C'), frame('perpendicularity', { diameter: false })])
    expect(found(refined)).not.toContain('axis-needs-round-zone')
  })

  it('says it cannot judge a boss that is held square and straight at once', () => {
    expect(found(bossPlate([square(0.1, 'M'), straight(0.05)]))).toEqual(['judged-yet'])
  })

  it('tells the live view what limits the bend', () => {
    expect(straightHold(rod([]), 'tested')).toEqual({ by: 'size' })
    expect(straightHold(rod([straight(0.06, undefined, 'surface')]), 'tested')).toMatchObject({ by: 'surface' })
    expect(straightHold(rod([straight(0.06, 'M')]), 'tested')).toMatchObject({ by: 'axis', segment: { value: 0.06, modifier: 'M' } })
  })
})

describe('a pin and its bushing', () => {
  const bushing: Part = { ...rod([], { min: 10, max: 10.1 }), id: 'bushing', features: rod([], { min: 10, max: 10.1 }).features.map((f) => (f.kind === 'cylinders' ? { ...f, material: 'internal' as const } : f)) }
  const judge = createJudge({
    parts: [bushing, rod([], { min: 9.8, max: 9.9 })], player: { part: 'rod', features: ['tested'] },
    requirements: [{ type: 'passes-through', part: 'rod', feature: 'tested', opening: 'bushing' }, { type: 'max-clearance', parts: ['rod', 'bushing'], limit: 0.15 }],
    batch: { tested: { kind: 'pin', seed: 1, count: 500, size: { min: 9.93, max: 10.02 }, bendSpread: 0.005, leanSpread: 0 } },
    reference: rod([], { min: 9.95, max: 10 }), solvedAt: 0.95,
  })
  const at = (min: number, max: number) => judge(rod([], { min, max }))

  it('has one pair of limits that uses all the room', () => {
    expect(at(9.95, 10)).toMatchObject({ outcome: 'solved', margin: expect.closeTo(0, 9) as number })
    expect(at(9.95, 10.01)).toMatchObject({ outcome: 'jams', margin: expect.closeTo(-0.01, 9) as number, worst: { type: 'passes-through' } })
    expect(at(9.94, 10)).toMatchObject({ outcome: 'jams', margin: expect.closeTo(-0.01, 9) as number, worst: { type: 'max-clearance' } })
    expect(at(9.97, 9.99)).toMatchObject({ outcome: 'wasteful' })
  })

  it('shows the pin that binds, or the one that rattles', () => {
    const kinds = (min: number, max: number) => releaseSteps(rod([], { min, max }), 'tested', at(min, max)).map((s) => s.kind)
    expect(kinds(9.95, 10.01)).toEqual(['enter', 'enter-section'])
    expect(kinds(9.94, 10)).toEqual(['assemble', 'play', 'play-section'])
    expect(kinds(9.97, 9.99).at(-1)).toBe('scrap')
  })
})

describe('release steps for a rod and a boss', () => {
  it('says how much room the worst one needs', () => {
    const part = rod([straight(0.1, 'M')])
    const worst = check(part, 10.06).search()
    const steps = releaseSteps(part, 'tested', { outcome: 'jams', rules: [], margin: check(part, 10.06).closedForm(), worst })
    expect(steps[0]).toMatchObject({ kind: 'enter', needs: expect.closeTo(10.1, 6) as number, opening: 10.06, margin: expect.closeTo(-0.04, 6) as number })
  })
})
