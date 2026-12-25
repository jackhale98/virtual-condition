import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { type BatchSpec, checkDrawing, type Control, createJudge, findLoose, gapShares, inspect, measuredFrom, type Part, type Problem, releaseSteps, type Requirement } from '../../src/engine'
import { clearestReject } from '../../src/engine/judge/inspect'
import { prepareCheck } from '../../src/engine/judge/requirements'
import { circularRunout, onAxis, totalRunout } from '../../src/parts/callouts'
import { roundHousing } from '../../src/parts/housings'
import { steppedShaft } from '../../src/parts/shafts'

/** A wheel beyond the right journal, 60 across. */
const rotor = (...controls: Control[]): Part => steppedShaft({
  id: 'rotor', profile: 0.3, journals: { size: { min: 11.99, max: 12 }, long: 12, runout: 0.005 }, steps: [{ across: 11, long: 20 }],
  beyond: { left: [{ across: 50, long: 10, blades: true }], right: [{ across: 11, long: 10 }, { across: [70, 60], long: 8, blades: true }, { id: 'wheel', size: { min: 59.94, max: 60.06 }, long: 12, blades: true }] }, controls,
})
/** The bearings are in bore C, which is itself up to 0.2 off the pilot that it is drilled from. */
const housing = (...controls: Control[]): Part => roundHousing({
  id: 'housing', profile: 0.5, from: -6, length: { min: 49.9, max: 50.1 }, seat: { value: 0.02, to: 'C' },
  outside: [{ id: 'pilot', size: { min: 69.9, max: 70 }, letter: 'B', to: 0 }, { across: 90, to: 50 }, { id: 'spigot', size: { min: 79.94, max: 79.98 }, to: 56 }],
  inside: [{ id: 'bore', size: { min: 18, max: 18.02 }, letter: 'C', to: 56 }],
  controls: [square('pilot'), onAxis('bore', 0.4, 'A', 'B'), ...controls],
})
const cover = (...controls: Control[]): Part => roundHousing({
  id: 'cover', profile: 0.5, from: 0, length: { min: 39.9, max: 40.1 },
  outside: [{ across: 100, to: 30 }, { id: 'inlet', size: { min: 71.9, max: 72.1 }, letter: 'C', to: 40 }],
  inside: [{ id: 'register', size: { min: 80, max: 80.02 }, letter: 'B', to: 8 }, { across: [72, 61], to: 14 }, { id: 'throat', size: { min: 60.94, max: 61.06 }, to: 40 }],
  controls: [square('register'), onAxis('inlet', 0.3, 'A', 'B'), ...controls],
})
const square = (feature: string): Control => ({ id: `perpendicularity-${feature}`, characteristic: 'perpendicularity', target: { feature, attach: 'size' }, segments: [{ value: 0.02, diameter: true, datums: [{ letter: 'A' }] }], composite: false })
const placed = (feature: string, value: number, letters: string, modifier?: 'M' | 'L'): Control => {
  const c = onAxis(feature, value, ...letters)
  return { ...c, segments: c.segments.map((s) => ({ ...s, ...(modifier && { modifier }) })) }
}

const need: Requirement = {
  type: 'keeps-gap', turns: { part: 'rotor', feature: 'wheel', play: 0.08 },
  through: [{ part: 'housing', from: 'bore', to: 'spigot' }, { part: 'cover', from: 'register', to: 'throat' }], from: 0.12, to: 0.88,
}
const check = (parts: readonly Part[], requirement: Requirement = need) => prepareCheck(requirement, new Map(parts.map((p) => [p.id, p])))
const set = (wheel: Control, spigot: Control, throat: Control) => [rotor(wheel), housing(spigot), cover(throat)]
const usual = (w = 0.1, s = 0.1, t = 0.1) => set(circularRunout('wheel', w, 'A-B'), placed('spigot', s, 'C'), placed('throat', t, 'AB'))
/**
 * On radius there is 0.5 between the wheel and the throat, so 0.38 either way. The sizes take 0.03 and 0.03, the play 0.04 and the
 * fit of the cover on the housing (80.02 less 79.94) 0.04. That leaves 0.24, and every frame takes half of its value.
 */
const LEFT = 0.38 - 0.03 - 0.03 - 0.04 - 0.04
const agree = (parts: readonly Part[], requirement?: Requirement) => {
  const both = check(parts, requirement)
  const [margin, worst] = [both.closedForm(), both.search()]
  expect(worst.margin).toBeCloseTo(margin, 6)
  if (worst.type !== 'keeps-gap') throw new Error('Expected a gap')
  return { margin, worst }
}

describe('a gap around a wheel that turns inside a chain of parts', () => {
  it('has to take up half of what every frame allows, and the play and the fits', () => {
    expect(agree(usual()).margin).toBeCloseTo(LEFT - 0.15, 9)
    expect(agree(usual(0.1, 0.2, 0.18)).margin).toBeCloseTo(0, 9)
    expect(agree(usual(0.18, 0.1, 0.2)).margin).toBeCloseTo(0, 9)
  })

  it('counts circular and total runout alike, because the wheel is judged at its blades', () => {
    expect(agree(set(totalRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C'), placed('throat', 0.1, 'AB'))).margin).toBeCloseTo(LEFT - 0.15, 9)
  })

  it('takes the long way round where a frame does not start at what centers the part', () => {
    // The spigot is placed from the pilot, and so is the bore for the bearings. Then both are off, the bore by 0.2.
    const pilot = agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'AB'), placed('throat', 0.1, 'AB')))
    expect(pilot.margin).toBeCloseTo(LEFT - 0.15 - 0.2, 9)
    const inlet = agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C'), placed('throat', 0.1, 'AC')))
    expect(inlet.margin).toBeCloseTo(LEFT - 0.15 - 0.15, 9)
    // Three frames on the way, all of them off the same way.
    expect(inlet.worst.links[1]?.made).toHaveProperty('throat.others.inlet')
  })

  it('does not mind which of the two comes first', () => {
    for (const letters of ['C', 'CA', 'AC']) expect(agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, letters), placed('throat', 0.1, 'AB'))).margin).toBeCloseTo(LEFT - 0.15, 9)
    for (const letters of ['B', 'BA', 'AB']) expect(agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C'), placed('throat', 0.1, letters))).margin).toBeCloseTo(LEFT - 0.15, 9)
  })

  it('loses on the wide side what a bonus gives', () => {
    // At its largest the throat may be 0.06 further off, and it is already the widest there.
    const { margin, worst } = agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C'), placed('throat', 0.1, 'AB', 'M')))
    expect(margin).toBeCloseTo(LEFT - 0.15 - 0.06, 9)
    expect(worst.why).toBe('loose')
    // At its smallest there is no bonus, so on the narrow side nothing changed.
    const narrow = agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C'), placed('throat', 0.1, 'AB', 'M')), { ...need, to: 2 })
    expect(narrow.margin).toBeCloseTo(LEFT - 0.15, 9)
    // With the other modifier it is the narrow side that loses.
    expect(agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C'), placed('throat', 0.1, 'AB', 'L'))).worst.why).toBe('tight')
    // A small spigot has the bonus, and the most room in the cover as well.
    expect(agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C', 'M'), placed('throat', 0.1, 'AB'))).margin).toBeCloseTo(LEFT - 0.15 - 0.02, 9)
  })

  it('loses nothing to a bonus that only a part gets which fits tighter by as much', () => {
    // A large spigot has the bonus now, and as much less room in the cover. The small one has neither, and was the worst before.
    const spigot = (modifier?: 'L') => agree(set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.1, 'C', modifier), placed('throat', 0.1, 'AB'))).margin
    expect(spigot('L')).toBeCloseTo(spigot(), 9)
  })

  it('finds parts that inspection passes, and says how narrow and how wide the gap gets', () => {
    const parts = usual(0.14, 0.2, 0.18)
    const { margin, worst } = agree(parts)
    expect(margin).toBeCloseTo(-0.02, 6)
    expect(Math.min(worst.narrow - need.from, need.to - worst.wide)).toBeCloseTo(margin, 6)
    const [turns, ...others] = parts as [Part, Part, Part]
    expect(inspect(turns, 'wheel', { kind: 'turned', sections: [worst.wheel, worst.wheel] })).toBe(true)
    for (const [i, { part, made }] of worst.links.entries()) {
      const drawing = others[i] as Part
      expect(part).toBe(drawing.id)
      for (const [feature, state] of Object.entries(made)) expect(inspect(drawing, feature, state), `${part} ${feature}`).toBe(true)
    }
  })

  it('says what each part takes of the gap', () => {
    const [turns, inner, outer] = set(circularRunout('wheel', 0.1, 'A-B'), placed('spigot', 0.2, 'AB'), placed('throat', 0.16, 'AB')) as [Part, Part, Part]
    const all = new Map([turns, inner, outer].map((p) => [p.id, p]))
    const shares = gapShares(need, all)
    expect(shares.middle).toBeCloseTo(0.5, 9)
    expect(shares.play).toBeCloseTo(0.04, 9)
    expect(shares.wheel).toBeCloseTo(0.05, 9)
    expect(shares.links.map((l) => [l.part, ...[l.own, l.detour, l.fit].map((n) => Number(n.toFixed(6)))])).toEqual([['housing', 0.1, 0.2, 0], ['cover', 0.08, 0, 0.04]])
    // They are what the margin is made of.
    const taken = shares.play + shares.wheel + shares.links.reduce((sum, l) => sum + l.own + l.detour + l.fit, 0)
    expect(agree([turns, inner, outer]).margin).toBeCloseTo(0.38 - 0.06 - taken, 9)
  })

  it('agrees with the search on drawings of every kind', async () => {
    const value = fc.integer({ min: 0, max: 60 }).map((n) => n / 100)
    const modifier = fc.constantFrom(undefined, undefined, 'M', 'L')
    await fc.assert(fc.property(value, value, value, fc.boolean(), modifier, modifier, fc.constantFrom('C', 'CA', 'AC', 'AB'), fc.constantFrom('AB', 'B', 'AC', 'C'), (w, s, t, total, m, n, a, b) => {
      agree(set((total ? totalRunout : circularRunout)('wheel', w, 'A-B'), placed('spigot', s, a, m), placed('throat', t, b, n)))
    }), { numRuns: 60, seed: 41 })
  })

  it('needs parts that fit into each other on one axis', () => {
    const wrong = (through: Extract<Requirement, { type: 'keeps-gap' }>['through']) => () => { check(usual(), { ...need, through }) }
    expect(wrong([{ part: 'housing', from: 'bore', to: 'spigot' }, { part: 'cover', from: 'throat', to: 'throat' }])).toThrow('to itself')
    expect(wrong([{ part: 'cover', from: 'register', to: 'throat' }, { part: 'housing', from: 'bore', to: 'spigot' }])).toThrow('goes into')
    expect(wrong([{ part: 'housing', from: 'bore', to: 'spigot' }])).toThrow('around the wheel')
  })
})

describe('a round housing', () => {
  it('is held everywhere once its last frame is there', () => {
    expect(findLoose(housing(placed('spigot', 0.1, 'C')))).toEqual([])
    expect(findLoose(cover(placed('throat', 0.1, 'AB')))).toEqual([])
    expect(findLoose(housing()).map((l) => l.feature)).toEqual(['spigot'])
    // Square to the face it could still be anywhere on it.
    expect(findLoose(housing(square('spigot')))).toMatchObject([{ feature: 'spigot', detail: expect.stringContaining('It could still slide') as string }])
    expect(findLoose(housing(placed('spigot', 0.1, 'A')))).toHaveLength(1)
  })

  it('can be measured from another surface on the same axis', () => {
    const how = (part: Part, feature: string, letters: string) => measuredFrom(part, feature, { value: 0.1, diameter: true, datums: [...letters].map((letter) => ({ letter })) })
    expect(how(housing(), 'spigot', 'AB')).toEqual({ how: 'apart' })
    expect(how(housing(), 'spigot', 'C')).toEqual({ how: 'along', by: 'bore' })
    expect(how(housing(), 'spigot', 'CA')).toEqual({ how: 'along', by: 'bore' })
    expect(how(housing(), 'spigot', 'AC')).toEqual({ how: 'square', by: 'bore' })
    expect(how(cover(), 'throat', 'B')).toEqual({ how: 'along', by: 'register' })
    expect(how(cover(), 'register', 'B')).toBeUndefined()
    const says = (...controls: Control[]) => checkDrawing(housing(...controls)).map((h) => h.rule)
    expect(says(placed('spigot', 0.1, 'C'))).toEqual([])
    const boundary = placed('spigot', 0.1, 'C')
    expect(says({ ...boundary, segments: [{ value: 0.1, diameter: true, datums: [{ letter: 'C', boundary: 'M' }] }] })).toEqual(['judged-yet'])
  })

  it('only takes lengths that run on, and both of them as far', () => {
    const make = (outside: number, inside: number, name = 'bore') => () => roundHousing({
      id: 'thing', profile: 0.5, from: 0, length: { min: 9.9, max: 10.1 }, outside: [{ across: 40, to: outside }], inside: [{ id: name, size: { min: 20, max: 20.1 }, letter: 'B', to: inside }], controls: [],
    })
    expect(make(10, 10)).not.toThrow()
    expect(make(10, 12)).toThrow('its inside at 12')
    expect(make(0, 10)).toThrow('starts at 0')
    expect(make(10, 10, 'face')).toThrow('called face')
  })
})

describe('three parts that are the player\'s, around one gap', () => {
  const hole = (seed: number, size: { min: number; max: number }, more: object): BatchSpec => ({ kind: 'cylinders', seed, count: 500, size, tiltSpread: 0.001, locationSpread: 0.02, ...more })
  const [turns, inner, outer] = usual(0.1, 0.2, 0.18) as [Part, Part, Part]
  const problem: Problem = {
    parts: [rotor(), housing(), cover()], player: { part: 'rotor', features: ['wheel'] }, reference: turns,
    also: [{ part: 'housing', features: ['spigot'], reference: inner }, { part: 'cover', features: ['throat'], reference: outer }],
    requirements: [need],
    batch: {
      wheel: { kind: 'turned', seed: 1, count: 500, size: { min: 59.95, max: 60.05 }, eccentricSpread: 0.01, taperSpread: 0.01 },
      spigot: hole(2, { min: 79.95, max: 79.97 }, { locationSpread: 0.03, after: { feature: 'bore', size: { min: 18.005, max: 18.015 }, locationSpread: 0.05, tiltSpread: 0.001 } }),
      throat: hole(3, { min: 60.96, max: 61.04 }, { beside: { feature: 'inlet', size: { min: 71.95, max: 72.05 }, locationSpread: 0.03 } }),
    },
    solvedAt: 0.95,
  }
  const judge = createJudge(problem)

  it('are judged together, and solved when their shares fit what the shops can hold', () => {
    const verdict = judge(turns, inner, outer)
    expect(verdict).toMatchObject({ outcome: 'solved', score: 1 })
    expect(verdict.margin).toBeCloseTo(0, 6)
    const [w, s, t] = usual(0.2, 0.2, 0.18) as [Part, Part, Part]
    expect(judge(w, s, t).outcome).toBe('jams')
  })

  // It keeps what it found for drawings that come to the same, which is what makes trying a hundred thousand of them possible.
  it('are judged the same by a judge that has seen many drawings before', () => {
    const lean = (value: number): Control => ({ ...square('spigot'), segments: [{ value, diameter: true, datums: [{ letter: 'A' }] }] })
    const drawings = (['C', 'CA', 'AC', 'AB', 'B'] as const).flatMap((letters) => ([undefined, 'M', 'L'] as const).flatMap((modifier) => [0.08, 0.2].flatMap((value) => [[], [lean(0.01)], [lean(0.5)]].map((more) => housing(placed('spigot', value, letters, modifier), ...more)))))
    const all = [...drawings, ...drawings.toReversed()].map((drawing) => judge(turns, drawing, outer))
    drawings.forEach((_, i) => { expect(all.at(-1 - i)).toEqual(all[i]) })
    for (const i of [0, 7, 14, 23, 38, 55, 71, 89]) {
      const { worst: found, ...rest } = createJudge(problem)(turns, drawings[i] as Part, outer)
      expect(all[i]).toMatchObject({ ...rest, worst: { margin: found?.margin } })
    }
  })

  it('waste parts when one of them asks for more than its shop can hold', () => {
    const [w, s, t] = usual(0.3, 0.06, 0.12) as [Part, Part, Part]
    const verdict = judge(w, s, t)
    expect(verdict.outcome).toBe('wasteful')
    expect(verdict.rejectedPart?.feature).toBe('spigot')
    expect(Object.keys(verdict.rejectedPart?.made ?? {}).sort()).toEqual(['spigot', 'throat', 'wheel'])
  })

  // A part that is a hair outside of its zone shows the player nothing.
  it('are scrapped by the clearest miss, at whichever end of the axis that is', () => {
    const made = (first: number, second: number, bore = 0) => ({ kind: 'cylinders' as const, cylinders: [{ size: 79.96, ends: [[first, 0], [second, 0]] as const }], others: { bore: { size: 18.01, ends: [[bore, 0], [bore, 0]] as const } } })
    const [hair, far, along] = [made(0.101, 0.101), made(0.02, 0.15), made(0.18, 0.18, 0.17)]
    expect(clearestReject(inner, 'spigot', [hair, along, far])).toBe(far)
    expect(clearestReject(inner, 'spigot', [made(0, 0.01), made(0.01, 0)])).toEqual(made(0, 0.01))
  })

  it('play as an assembly that is run and then cut open', () => {
    const kinds = (w: number) => { const [a, b, c] = usual(w, 0.2, 0.18) as [Part, Part, Part]; return releaseSteps(a, 'wheel', judge(a, b, c)).map((s) => s.kind) }
    expect(kinds(0.1)).toEqual(['nest', 'spin-up', 'spin-up-section'])
    const [w, s, t] = usual(0.3, 0.06, 0.12) as [Part, Part, Part]
    expect(releaseSteps(w, 'wheel', judge(w, s, t)).at(-1)?.kind).toBe('scrap')
    expect(releaseSteps(w, 'wheel', judge(...(usual(0.2, 0.2, 0.18) as [Part, Part, Part])))[1]).toMatchObject({ kind: 'spin-up', from: 0.12, to: 0.88 })
  })
})
