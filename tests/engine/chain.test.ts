import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, type ChainLink, type Control, createJudge, createRandom, findLoose, inspect, type Part, plateLike, type Problem, releaseSteps, type Requirement, roomShares } from '../../src/engine'
import type { FeatureState, SizeLimits, Vec2 } from '../../src/engine'
import { prepareCheck } from '../../src/engine/judge/requirements'
import { builtPart } from '../../src/parts/built'
import { onAxis } from '../../src/parts/callouts'

/** Two holes that a pin goes into each, 100 apart. */
const tray = (place = 0.1): Part => builtPart({
  id: 'tray', thickness: { min: 7.9, max: 8.1 }, profile: 1, layers: [{ corners: [[0, 0, 0], [130, 0, 0], [130, 40, 0], [0, 40, 0]], from: 0, to: 8 }],
  bores: [{ id: 'left', at: [15, 20], size: { min: 8, max: 8.02 }, controls: [onAxis('left', place, 'A', 'B', 'C')] }, { id: 'right', at: [115, 20], size: { min: 8, max: 8.02 }, controls: [onAxis('right', place, 'A', 'B', 'C')] }],
})
/** It stands on A. Its side D touches what is between the two of them, and B is the side behind that. */
const block = (...controls: Control[]): Part => builtPart({
  id: 'block', thickness: { min: 29.8, max: 30.2 }, profile: 0.4, letters: { face: 'A', long: 'D', end: 'C' }, behind: { letter: 'B', profile: 0.4 },
  layers: [{ corners: [[0, 0, 0], [40, 0, 0], [40, 20, 0], [0, 20, 0]], from: 0, to: 30 }], bores: [{ id: 'hole', at: [20, 8], size: { min: 8, max: 8.1 }, controls }],
})
const pack = (size: SizeLimits, ...face: Control[]): Part => builtPart({ id: 'pack', thickness: size, profile: 0.6, layers: [{ corners: [[0, 0, 0], [38, 0, 0], [38, 28, 0], [0, 28, 0]], from: 0, to: 20 }], bores: [], face })
const placed = (value: number, letters = 'ADC', modifier?: 'M' | 'L'): Control => { const c = onAxis('hole', value, ...letters); return { ...c, segments: c.segments.map((s) => ({ ...s, ...(modifier && { modifier }) })) } }
const flat = (value: number, attach: 'size' | 'surface', modifier?: 'M'): Control => ({ id: 'flatness-face', characteristic: 'flatness', target: { feature: 'face', attach }, segments: [{ value, diameter: false, datums: [], ...(modifier && { modifier }) }], composite: false })

const links: readonly ChainLink[] = [
  { part: 'tray', from: 'left', to: 'right', times: 1, gives: true },
  { part: 'block', from: 'hole', to: 'long-stop', times: 2, gives: false },
  { part: 'pack', across: 'face', times: 4, gives: false },
]
/** Between the blocks there are 100 less 2 times 8, which is 84. Four packs of 20.8 take up 83.2 of that. */
const need: Requirement = { type: 'leaves-room', links, from: 0, to: 1.6 }
const check = (parts: readonly Part[], requirement: Requirement = need) => prepareCheck(requirement, new Map(parts.map((p) => [p.id, p])))
const size = (off: number, middle = 20.8): SizeLimits => ({ min: middle - off, max: middle + off })
const set = (off: number, value: number, letters?: string, modifier?: 'M' | 'L') => [tray(), block(placed(value, letters, modifier)), pack(size(off))]
const agree = (parts: readonly Part[], requirement?: Requirement) => {
  const both = check(parts, requirement)
  const [margin, worst] = [both.closedForm(), both.search()]
  expect(worst.margin).toBeCloseTo(margin, 6)
  if (worst.type !== 'leaves-room') throw new Error('Expected a chain')
  return { margin, worst }
}

describe('a room that is left over between parts in a row', () => {
  it('has to take up what every one of them may be off by', () => {
    // 0.8 either way: 0.1 for the tray, 0.1 for each block and 0.1 for each of the four packs leave 0.1.
    expect(agree(set(0.1, 0.2)).margin).toBeCloseTo(0.8 - 0.1 - 0.2 - 0.4, 9)
    expect(agree(set(0.1, 0.3)).margin).toBeCloseTo(0, 9)
    expect(agree(set(0.125, 0.2)).margin).toBeCloseTo(0, 9)
  })

  it('counts a part as often as there is one', () => {
    const more = agree(set(0.11, 0.2)).margin - agree(set(0.1, 0.2)).margin
    expect(more).toBeCloseTo(-4 * 0.01, 9)
    expect(agree(set(0.1, 0.22)).margin - agree(set(0.1, 0.2)).margin).toBeCloseTo(-2 * 0.01, 9)
  })

  it('is too small when the packs are all too thick, and too large when they are too thin', () => {
    const thick = agree([tray(), block(placed(0.2)), pack({ min: 20.8, max: 21 })])
    expect(thick.worst).toMatchObject({ why: 'tight', from: 0, to: 1.6 })
    expect(thick.worst.room).toBeCloseTo(84 - 0.1 - 0.2 - 84, 6)
    const thin = agree([tray(), block(placed(0.2)), pack({ min: 20.5, max: 20.8 })])
    expect(thin.worst.why).toBe('loose')
    expect(thin.worst.room).toBeCloseTo(84 + 0.1 + 0.2 - 82, 6)
  })

  it('is measured the long way round where a hole is placed from the side behind', () => {
    // How far that side is from the one that touches the packs then counts as well, once for each block.
    expect(agree(set(0.1, 0.2, 'ABC')).margin).toBeCloseTo(0.1 - 2 * 0.2, 9)
  })

  it('gives a hole the room that its own size leaves it', () => {
    expect(agree(set(0.1, 0.2, 'ADC', 'M')).margin).toBeCloseTo(0.1 - 0.1, 9)
    expect(agree(set(0.1, 0.2, 'ADC', 'L')).margin).toBeCloseTo(0.1 - 0.1, 9)
  })

  it('needs no frame on a thickness, because Rule #1 already holds it', () => {
    const [base, plate] = set(0.1, 0.2) as [Part, Part]
    expect(agree([base, plate, pack(size(0.1), flat(0.02, 'surface'))]).margin).toBeCloseTo(0.1, 9)
    // Beside the thickness a frame takes Rule #1 away, and then every pack may take up more room than it is thick.
    expect(agree([base, plate, pack(size(0.1), flat(0.02, 'size'))]).margin).toBeCloseTo(0.1 - 4 * 0.02, 9)
    expect(agree([base, plate, pack(size(0.1), flat(0.02, 'size', 'M'))]).margin).toBeCloseTo(0.1 - 4 * 0.02, 9)
  })

  it('says what every part takes for itself, for the player to add up', () => {
    const shares = roomShares(links, new Map(set(0.1, 0.2, 'ABC').map((p) => [p.id, p])))
    expect(shares.map(({ link, basic, least, most, behind }) => [link.part, basic, basic - least, most - basic, behind].map((v) => (typeof v === 'number' ? Number(v.toFixed(9)) : v)))).toEqual([
      ['tray', 100, 0.1, 0.1, undefined], ['block', 8, 0.3, 0.3, 0.2], ['pack', 20.8, 0.1, 0.1, undefined],
    ])
  })

  it('shows parts that inspection accepts and that are as bad as it says', () => {
    for (const letters of ['ADC', 'ABC']) {
      const parts = set(0.14, 0.3, letters)
      const { worst, margin } = agree(parts)
      expect(margin).toBeLessThan(0)
      for (const { link, made } of worst.links) {
        const part = parts.find((p) => p.id === link.part) as Part
        for (const [feature, state] of Object.entries(made)) expect(inspect(part, feature, state)).toBe(true)
      }
      const across = worst.links.map(({ link, length }) => length * link.times * (link.gives ? 1 : -1)).reduce((a, b) => a + b, 0)
      expect(across).toBeCloseTo(worst.room, 9)
      expect(Math.min(worst.room, 1.6 - worst.room)).toBeCloseTo(margin, 5)
    }
  })

  it('formula and search agree, whatever the drawings say', async () => {
    const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)
    await fc.assert(fc.property(mm(0, 0.4), mm(0, 0.6), mm(0.01, 0.4), mm(20.4, 21.2), fc.constantFrom('ADC', 'ABC'), fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined), fc.option(fc.tuple(mm(0.005, 0.1), fc.constantFrom<('size' | 'surface')[]>('size', 'surface')), { nil: undefined }), fc.integer({ min: 1, max: 6 }),
      (base, value, off, middle, letters, modifier, face, times) => {
        const parts = [tray(base), block(placed(value, letters, modifier)), pack(size(off, middle), ...(face ? [flat(...face)] : []))]
        agree(parts, { type: 'leaves-room', links: links.map((l) => (l.part === 'pack' ? { ...l, times } : l)), from: 0.1, to: 3 })
      }), { numRuns: 60 })
  })

  it('never finds parts at random that are worse', () => {
    const random = createRandom(7)
    const parts = set(0.1, 0.3, 'ABC')
    const { margin } = agree(parts)
    const both = check(parts, { type: 'leaves-room', links, from: margin - 1e-6, to: 1.6 - margin + 1e-6 })
    const near = (spread: number) => (random() * 2 - 1) * spread
    const legal = (count: number, passes: (state: FeatureState) => boolean, make: () => FeatureState) => {
      const found: FeatureState[] = []
      while (found.length < count) { const state = make(); if (passes(state)) found.push(state) }
      return found
    }
    const [holes, packs] = [
      legal(600, (s) => inspect(parts[1] as Part, 'hole', s), () => {
        const end = (): Vec2 => [near(0.15), near(0.35)]
        return { kind: 'cylinders', cylinders: [{ size: 8 + random() * 0.1, ends: [end(), end()] }], sides: { behind: near(0.2) } }
      }),
      legal(1200, (s) => inspect(parts[2] as Part, 'face', s), () => ({ kind: 'slab', ...plateLike({}, { size: 20.8 + near(0.1), bow: near(0.05), tilt: near(0.05), swell: near(0.05) }) })),
    ]
    for (let i = 0; i < 300; i++) expect(both.together?.({ hole: holes.slice(2 * i, 2 * i + 2), face: packs.slice(4 * i, 4 * i + 4) })).toBe(true)
  })
})

describe('a side that another side is behind', () => {
  it('is placed from the one that the part seats against, and can be a datum itself', () => {
    const part = block(placed(0.2))
    expect(findLoose(part)).toEqual([])
    expect(checkDrawing(part, { anySide: true })).toEqual([])
    expect(checkDrawing(block(placed(0.2, 'ABC')), { anySide: true })).toEqual([])
    // Both sides stop the same movements, so naming the two of them leaves the hole free to slide.
    expect(checkDrawing(block(placed(0.2, 'ADB')), { anySide: true }).map((h) => h.rule)).toEqual(['uncontrolled'])
  })

  it('is only judged where the game knows what it does', () => {
    expect(checkDrawing(block(placed(0.2, 'ABC'))).map((h) => h.rule)).toEqual(['judged-yet'])
    expect(checkDrawing(block(placed(0.2, 'BAC')), { anySide: true }).map((h) => h.rule)).toEqual(['judged-yet'])
  })

  it('moves the zone of a hole that is measured from it', () => {
    const hole = (y: number, behind: number): FeatureState => ({ kind: 'cylinders', cylinders: [{ size: 8.05, ends: [[0, y], [0, y]] }], sides: { behind } })
    const [near, far] = [block(placed(0.2)), block(placed(0.2, 'ABC'))]
    expect([inspect(near, 'hole', hole(0.15, 0.15)), inspect(far, 'hole', hole(0.15, 0.15))]).toEqual([false, true])
    expect([inspect(near, 'hole', hole(0.05, -0.15)), inspect(far, 'hole', hole(0.05, -0.15))]).toEqual([true, false])
    // The side has a frame of its own, whatever is measured from it.
    expect([inspect(near, 'hole', hole(0, 0.21)), inspect(far, 'hole', hole(0.21, 0.21))]).toEqual([false, false])
  })
})

describe('a drawing for each of several parts', () => {
  const problem: Problem = {
    parts: [tray(), block(), pack({ min: 20.4, max: 21.2 })],
    player: { part: 'pack', features: ['face'] }, reference: pack(size(0.1)),
    also: [{ part: 'block', features: ['hole'], reference: block(placed(0.3)) }],
    requirements: [need],
    batch: {
      face: { kind: 'slab', seed: 1, count: 500, size: size(0.08), bendSpread: 0.005, tiltSpread: 0.005 },
      hole: { kind: 'cylinders', seed: 2, count: 500, size: { min: 8.02, max: 8.08 }, locationSpread: 0.04, tiltSpread: 0.01, side: { feature: 'behind', spread: 0.05 } },
    },
    solvedAt: 0.95,
  }
  const judge = createJudge(problem)

  it('is solved when together they leave the right room', () => {
    const verdict = judge(pack(size(0.1)), block(placed(0.3)))
    expect(verdict).toMatchObject({ outcome: 'solved', score: 1 })
    expect(verdict.margin).toBeCloseTo(0, 9)
    // The other way to share it costs neither of the two shops anything either.
    expect(judge(pack(size(0.105)), block(placed(0.26))).outcome).toBe('solved')
  })

  it('fails when they take too much of it together, whichever of them does', () => {
    expect(judge(pack(size(0.13)), block(placed(0.3))).outcome).toBe('jams')
    expect(judge(pack(size(0.1)), block(placed(0.4))).outcome).toBe('jams')
    expect(judge(pack(size(0.1)), block(placed(0.3, 'ABC'))).outcome).toBe('jams')
  })

  it('is wasteful when one of them has too little, and shows that part', () => {
    const thin = judge(pack(size(0.05)), block(placed(0.3)))
    expect(thin.outcome).toBe('wasteful')
    expect(thin.rejectedPart?.feature).toBe('face')
    expect(thin.rejected?.kind).toBe('slab')
    // Of all that it turned down, the one that is furthest outside the limits shows it best.
    const thick = thin.rejected?.kind === 'slab' ? thin.rejected.face.map((h, i) => h - (thin.rejected?.kind === 'slab' ? thin.rejected.back[i] ?? 0 : 0)) : []
    expect(Math.max(...thick.map((t) => Math.abs(t - 20.8)))).toBeGreaterThan(0.075)
    const tight = judge(pack(size(0.1)), block(placed(0.05)))
    expect([tight.outcome, tight.rejectedPart?.feature, tight.rejected?.kind]).toEqual(['wasteful', 'hole', 'cylinders'])
  })

  it('is sent back when anything is missing on any of them', () => {
    expect(judge(pack(size(0.1)), block()).rules.map((r) => [r.rule, r.feature])).toEqual([['uncontrolled', 'hole']])
    expect(judge(pack(size(0.1)), block(placed(0.3, 'AD'))).outcome).toBe('sent-back')
  })

  it('needs a drawing for every part, and a need for every feature', () => {
    expect(() => judge(pack(size(0.1)))).toThrow('no drawing of the block')
    expect(() => createJudge({ ...problem, requirements: [{ ...need, links: links.filter((l) => l.part !== 'block') } as Requirement] })).toThrow('Nothing depends on hole')
    expect(() => createJudge({ ...problem, also: [{ part: 'tray', features: ['face'], reference: tray() }] })).toThrow('face')
  })

  it('is acted out as a row that is put together, closed and cut open', () => {
    const kinds = (packs: Part, blocks: Part) => releaseSteps(packs, 'face', judge(packs, blocks)).map((s) => s.kind)
    expect(kinds(pack(size(0.1)), block(placed(0.3)))).toEqual(['stand', 'fill', 'shut-lid', 'shut-lid-section'])
    expect(kinds(pack(size(0.05)), block(placed(0.3)))).toEqual(['stand', 'fill', 'shut-lid', 'shut-lid-section', 'scrap'])
    expect(kinds(pack(size(0.1)), block())).toEqual([])
    const fill = releaseSteps(pack(size(0.13)), 'face', judge(pack(size(0.13)), block(placed(0.3))))[1]
    expect(fill).toMatchObject({ kind: 'fill', why: 'tight', from: 0, to: 1.6 })
    expect(fill?.kind === 'fill' && fill.room).toBeCloseTo(-0.12, 6)
  })
})
