import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  boltsClosedForm, boreHold, checkDrawing, clearanceClosedForm, conforms, createRandom, findLoose, inspect, offsetClosedForm,
  searchBolts, searchClearance, searchOffset, searchWall, wallClosedForm,
} from '../../src/engine'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../../src/engine'
import { flange, frame as example, housing, locatedFrom, plate, spigot } from '../../src/engine/rules/examples'

const rules = (part: Parameters<typeof checkDrawing>[0]) => checkDrawing(part).map((h) => h.rule)
const cylinders = (material: 'internal' | 'external', centers: Vec2[], min: number, max: number): CylinderPattern => ({
  kind: 'cylinders', id: material, material, centers, size: { min, max }, statedCount: centers.length, squareTo: 'face',
})
const frame = (value: number, modifier?: 'M' | 'L'): Segment => ({ value, diameter: true, datums: [{ letter: 'A' }], ...(modifier && { modifier }) })
const modifiers = fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined)
const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)

const square: Vec2[] = [[40, 40], [-40, 40], [-40, -40], [40, -40]]
const uneven: Vec2[] = [[-50, 10], [-20, -30], [5, 22], [40, -8], [55, 35]]

describe('bolts through two plates', () => {
  const plates = (first: Segment, second: Segment, centers = square) =>
    ({ first: { feature: cylinders('internal', centers, 8.5, 8.7), frame: first }, second: { feature: cylinders('internal', centers, 8.5, 8.7), frame: second }, bolt: 8 })

  it('gives each plate the whole clearance between hole and bolt', () => {
    expect(boltsClosedForm(plates(frame(0.5, 'M'), frame(0.5, 'M')))).toBeCloseTo(0, 9)
    expect(boltsClosedForm(plates(frame(0.6, 'M'), frame(0.6, 'M')))).toBeCloseTo(-0.1, 9)
    // One plate may take more if the other takes less.
    expect(boltsClosedForm(plates(frame(0.7, 'M'), frame(0.3, 'M')))).toBeCloseTo(0, 9)
    // Without MMC the largest hole at the edge of its zone is no worse than the smallest.
    expect(boltsClosedForm(plates(frame(0.5), frame(0.5)))).toBeCloseTo(0, 9)
  })

  it('never lets a hole smaller than the bolt count as a fit, however large the other one is', () => {
    const { first } = plates(frame(0, 'M'), frame(0, 'M'))
    const tight = { feature: cylinders('internal', square, 7.9, 8.1), frame: frame(0, 'M') }
    expect(boltsClosedForm({ first: tight, second: { ...first, feature: cylinders('internal', square, 9, 9.2) }, bolt: 8 })).toBeCloseTo(-0.1, 9)
  })

  const cases = fc.record({
    centers: fc.constantFrom(square, uneven), bolt: mm(7.8, 8.2),
    a: mm(8.2, 8.8), aRange: mm(0.01, 0.4), aTol: mm(0.01, 0.8), aMod: modifiers,
    b: mm(8.2, 8.8), bRange: mm(0.01, 0.4), bTol: mm(0.01, 0.8), bMod: modifiers,
  }).map((c) => ({
    first: { feature: cylinders('internal', c.centers, c.a, c.a + c.aRange), frame: frame(c.aTol, c.aMod) },
    second: { feature: cylinders('internal', c.centers, c.b, c.b + c.bRange), frame: frame(c.bTol, c.bMod) }, bolt: c.bolt,
  }))

  it('search and formula agree, and the worst plates are legal', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const worst = searchBolts(c)
      expect(Math.abs(worst.margin - boltsClosedForm(c))).toBeLessThan(1e-6)
      expect(conforms(c.first.feature, [{ characteristic: 'position', segment: c.first.frame }], worst.holes)).toBe(true)
      expect(conforms(c.second.feature, [{ characteristic: 'position', segment: c.second.frame }], worst.under)).toBe(true)
    }), { numRuns: 150, seed: 11 })
  })

  it('a search with no help from random starts alone reaches the formula and never passes it', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const closed = boltsClosedForm(c)
      const found = searchBolts(c, { starts: 'random', count: 12, finestStep: 0.005, seed: 5 }).margin
      expect(found).toBeGreaterThan(closed - 1e-6)
      expect(found).toBeLessThan(closed + 0.002)
    }), { numRuns: 20, seed: 12 })
  }, 120_000)

  it('stands each bolt inside its hole in the lower plate', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const { pins, under } = searchBolts(c)
      pins.forEach((pin, i) => {
        const hole = under[i] as CylinderState
        const apart = Math.hypot(pin.ends[0][0] - hole.ends[0][0], pin.ends[0][1] - hole.ends[0][1])
        if (hole.size >= pin.size) expect(apart).toBeLessThanOrEqual((hole.size - pin.size) / 2 + 1e-9)
      })
    }), { numRuns: 60, seed: 13 })
  })
})

describe('the most play between a pin and its hole', () => {
  it('is the largest hole over the smallest pin, wherever they are', () => {
    const pair = { pin: cylinders('external', square, 9.8, 10), hole: cylinders('internal', square, 10.1, 10.5) }
    expect(clearanceClosedForm(pair, 0.7)).toBeCloseTo(0, 9)
    expect(clearanceClosedForm(pair, 0.6)).toBeCloseTo(-0.1, 9)
    expect(searchClearance(pair, 0.6)).toMatchObject({ clearance: expect.closeTo(0.7, 9) as number, limit: 0.6 })
  })
  it('search and formula agree', async () => {
    await fc.assert(fc.property(mm(9, 10), mm(0.01, 0.3), mm(10, 11), mm(0.01, 0.4), mm(0.1, 1), (p, pr, h, hr, limit) => {
      const pair = { pin: cylinders('external', square, p, p + pr), hole: cylinders('internal', square, h, h + hr) }
      expect(searchClearance(pair, limit).margin).toBeCloseTo(clearanceClosedForm(pair, limit), 7)
    }), { numRuns: 100, seed: 14 })
  })
})

describe('one bore located from datums', () => {
  const bore = (value: number, modifier?: 'M' | 'L') => ({ feature: cylinders('internal', [[45, 35]], 22, 22.02), frames: [{ characteristic: 'position' as const, segment: frame(value, modifier), fixed: true }] })

  it('may be off by half its zone, bonus included', () => {
    expect(offsetClosedForm(bore(0.1), 0.05)).toBeCloseTo(0, 9)
    expect(offsetClosedForm(bore(0.1, 'M'), 0.05)).toBeCloseTo(-0.01, 9)
    expect(offsetClosedForm(bore(0.08, 'M'), 0.05)).toBeCloseTo(0, 9)
  })

  it('search and formula agree, with a perpendicularity frame or without', async () => {
    await fc.assert(fc.property(mm(0.01, 0.4), modifiers, mm(0.01, 0.3), fc.option(mm(0.01, 0.2)), mm(0.02, 0.2), (value, modifier, range, square, limit) => {
      const c = {
        feature: cylinders('internal', [[45, 35]], 22, 22 + range),
        frames: [
          { characteristic: 'position' as const, segment: frame(value, modifier), fixed: true },
          ...(square === null ? [] : [{ characteristic: 'perpendicularity' as const, segment: frame(square) }]),
        ],
      }
      const worst = searchOffset(c, limit)
      // Inspection allows 0.000001 for rounding, and this search asks inspection.
      expect(Math.abs(worst.margin - offsetClosedForm(c, limit))).toBeLessThan(2e-6)
      expect(conforms(c.feature, c.frames, [worst.state])).toBe(true)
    }), { numRuns: 100, seed: 15 })
  })

  it('no random legal bore is further off than the worst one', () => {
    const c = bore(0.1, 'M')
    const random = createRandom(4)
    const worst = searchOffset(c, 0.05)
    let checked = 0
    for (let i = 0; i < 4000; i++) {
      const end = (): Vec2 => [0.16 * (random() - 0.5), 0.16 * (random() - 0.5)]
      const state: CylinderState = { size: 22 + 0.02 * random(), ends: [end(), end()] }
      if (!conforms(c.feature, c.frames, [state])) continue
      checked++
      expect(Math.max(...state.ends.map(([x, y]) => Math.hypot(x, y)))).toBeLessThanOrEqual(worst.offset + 1e-6)
    }
    expect(checked).toBeGreaterThan(500)
  })
})

describe('the thinnest wall around a bore', () => {
  const wall = (value: number, modifier?: 'M' | 'L') => ({
    outer: cylinders('external', [[0, 0]], 20, 20.2), feature: cylinders('internal', [[0, 0]], 12, 12.2),
    frames: [{ characteristic: 'position' as const, segment: frame(value, modifier), fixed: true }],
  })
  it('stays the same at every bore size when the frame is at LMC', () => {
    expect(wallClosedForm(wall(0.6, 'L'), 3.6)).toBeCloseTo(0, 9)
    expect(wallClosedForm(wall(0.6), 3.6)).toBeCloseTo(0, 9)
    expect(wallClosedForm(wall(0.6, 'M'), 3.6)).toBeCloseTo(-0.1, 9)
    expect(wallClosedForm(wall(0.4, 'M'), 3.6)).toBeCloseTo(0, 9)
  })
  it('search and formula agree', async () => {
    await fc.assert(fc.property(mm(0.01, 0.8), modifiers, mm(0.01, 0.4), mm(0.01, 0.4), mm(3, 4), (value, modifier, range, outer, limit) => {
      const c = { ...wall(value, modifier), outer: cylinders('external', [[0, 0]], 20, 20 + outer), feature: cylinders('internal', [[0, 0]], 12, 12 + range) }
      const worst = searchWall(c, limit)
      expect(Math.abs(worst.margin - wallClosedForm(c, limit))).toBeLessThan(2e-6)
      expect(worst.wall).toBeCloseTo(limit + worst.margin, 9)
    }), { numRuns: 100, seed: 16 })
  })
})

describe('what a single bore needs on its drawing', () => {
  it('takes all three datums of a housing to place it', () => {
    expect(rules(housing([locatedFrom('A', 'B', 'C')]))).toEqual([])
    expect(rules(housing([locatedFrom('A', 'B')]))).toEqual(['uncontrolled'])
    expect(rules(housing([locatedFrom('A')]))).toEqual(['uncontrolled'])
    expect(findLoose(housing([locatedFrom('A', 'B')]))[0]?.detail).toBe('It could still slide.')
    // The same datums in another order can be right for some parts, so this is not called wrong.
    expect(rules(housing([locatedFrom('A', 'C', 'B')]))).toEqual(['judged-yet'])
    expect(rules(housing([example('perpendicularity')]))).toEqual(['uncontrolled'])
  })

  it('takes only the boss to place a bore on the same axis, because turning about it changes nothing', () => {
    expect(rules(spigot([locatedFrom('A')]))).toEqual([])
    expect(rules(spigot([locatedFrom('A', 'B')]))).toEqual([])
    expect(rules(spigot([locatedFrom('B')]))).toEqual(['uncontrolled'])
    expect(rules(spigot([]))).toEqual(['uncontrolled'])
    const { features, ...rest } = spigot([locatedFrom('A')])
    const aside = { ...rest, features: features.map((f) => (f.id === 'tested' && f.kind === 'cylinders' ? { ...f, centers: [[5, 0] as Vec2] } : f)) }
    expect(rules(aside)).toEqual(['uncontrolled'])
  })

  it('says it cannot judge a boundary on the boss yet, or a bore square to an axis', () => {
    expect(rules(spigot([example('position', { datums: [{ letter: 'A', boundary: 'L' }] })]))).toEqual(['judged-yet'])
    expect(rules(spigot([locatedFrom('A'), example('perpendicularity')]))).toEqual(['judged-yet'])
  })

  it('asks for the size of everything else', () => {
    const { thickness: _, ...flat } = spigot([locatedFrom('A')])
    expect(findLoose(flat).map((l) => l.feature)).toEqual(['face'])
  })

  it('measures the bore from its datums, not from wherever it fits best', () => {
    const off = (x: number) => ({ kind: 'cylinders' as const, cylinders: [{ size: 22.01, ends: [[x, 0], [x, 0]] as const }] })
    const part = housing([locatedFrom('A', 'B', 'C')])
    expect(inspect(part, 'tested', off(0.049))).toBe(true)
    expect(inspect(part, 'tested', off(0.051))).toBe(false)
    // Holes that are themselves the datum are only held to each other.
    const all = { kind: 'cylinders' as const, cylinders: square.map(() => ({ size: 10.4, ends: [[2, 0], [2, 0]] as const })) }
    expect(inspect(plate([example('position')]), 'tested', all)).toBe(true)
  })

  it('tells the live view what still moves', () => {
    expect(boreHold(housing([locatedFrom('A', 'B', 'C')]), 'tested')).toEqual({ zone: 'round', free: [], turns: false, square: true })
    expect(boreHold(housing([locatedFrom('A', 'B')]), 'tested')).toEqual({ zone: 'round', free: ['x'], turns: false, square: true })
    expect(boreHold(housing([example('perpendicularity')]), 'tested')).toEqual({ zone: 'no', free: ['x', 'y'], turns: true, square: true })
    expect(boreHold(housing([]), 'tested')).toEqual({ zone: 'no', free: ['x', 'y'], turns: true, square: false })
    expect(boreHold(housing([example('position', { diameter: false, datums: ['A', 'B', 'C'].map((letter) => ({ letter })) })]), 'tested')).toEqual({ zone: 'one-way', free: [], turns: false, square: true })
    // Alone on the axis that it is measured from, it stays where it is when it turns.
    expect(boreHold(spigot([locatedFrom('A')]), 'tested')).toEqual({ zone: 'round', free: [], turns: true, square: true })
  })

  it('tells the live view whether a circle of threads can still turn about the bore', () => {
    const held = (...letters: string[]) => boreHold(flange([{ ...locatedFrom(...letters), target: { feature: 'tested', attach: 'size' } }]), 'tested')
    expect(held('A', 'B')).toEqual({ zone: 'round', free: [], turns: true, square: true })
    expect(held('A', 'B', 'C')).toEqual({ zone: 'round', free: [], turns: false, square: true })
  })
})
