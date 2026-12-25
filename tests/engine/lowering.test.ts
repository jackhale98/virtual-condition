import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, conforms, createJudge, createRandom, findLoose, inspect, type Lowered, loweringClosedForm, lowersOver, movedOver, type Part, type Problem, releaseSteps, searchLowering, type Segment, threadAxis, threadDepth, wayDown } from '../../src/engine'
import type { CylinderPattern, CylinderState, Vec2 } from '../../src/engine'
import { type RoundFlange, roundFlange } from '../../src/parts/flanges'
import { onAxis } from '../../src/parts/callouts'

const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)
const around = (count: number, radius: number): Vec2[] => Array.from({ length: count }, (_, i) => [radius * Math.cos((2 * Math.PI * i) / count), radius * Math.sin((2 * Math.PI * i) / count)])
const pattern = (centers: Vec2[], min: number, max: number): CylinderPattern => ({ kind: 'cylinders', id: 'holes', material: 'internal', centers, size: { min, max }, statedCount: centers.length, squareTo: 'face' })
const zone = (value: number, more: Partial<Segment> = {}): Segment => ({ value, diameter: true, datums: [{ letter: 'A' }, { letter: 'B' }, { letter: 'C' }], ...more })

/** Studs 64 thick that stand 240 out of threads 120 deep, and a head 160 thick whose holes always leave ⌀66. */
const lowered = (frame: Segment, more: Partial<Lowered> = {}): Lowered => ({
  threads: { ...pattern(around(12, 410), 64, 64), thread: 'M64×4-6H' }, frame, depth: 120, stud: 64, stands: 240,
  hole: pattern(around(12, 410), 68, 68.6), holeFrame: zone(2, { modifier: 'M' }), through: 160, ...more,
})
const lip = { high: 12, play: 0.2, shift: 0, toward: [1, 0] as Vec2 }

describe('a head that comes down over standing studs', () => {
  it('goes over the tips when the zone is as high as the studs stand', () => {
    // 68 = 64 + 2 + 2
    expect(loweringClosedForm(lowered(zone(2, { projected: 240 })))).toBeCloseTo(0, 9)
    expect(loweringClosedForm(lowered(zone(4, { projected: 240 })))).toBeCloseTo(-2, 9)
    expect(loweringClosedForm(lowered(zone(2, { projected: 300 })))).toBeCloseTo(0, 9)
  })

  it('hangs on the tips when the zone is only as high as the head is thick', () => {
    // Across the zone in 160, and on for another 80.
    expect(loweringClosedForm(lowered(zone(2, { projected: 160 })))).toBeCloseTo(-2, 9)
    expect(loweringClosedForm(lowered(zone(2, { projected: 239 })))).toBeCloseTo(-4 / 239, 9)
  })

  it('misses by a lot when the zone is inside the flange', () => {
    expect(loweringClosedForm(lowered(zone(2)))).toBeCloseTo(-8, 9)
    expect(loweringClosedForm(lowered(zone(0.4)))).toBeCloseTo(0, 9)
  })

  it('cannot get its lip in once the studs are measured from somewhere else', () => {
    const from = (shift: number, projected = 240) => loweringClosedForm(lowered(zone(2, { projected }), { lip: { ...lip, shift } }))
    expect(from(0)).toBeCloseTo(0, 9)
    // What the lip has room for costs nothing.
    expect(from(0.2)).toBeCloseTo(0, 9)
    expect(from(3)).toBeCloseTo(-2.8, 9)
    // By then only the lower part of the studs is inside the holes.
    expect(from(0, 172)).toBeCloseTo(0, 9)
    expect(from(0, 160)).toBeCloseTo(-(4 * 12) / 160, 9)
  })

  it('does not let the lip press into the rim to make room for the studs', () => {
    // The head can follow the studs by 0.1 and no more, so 2.8 of the 3 that they are off is missing.
    const worst = searchLowering(lowered(zone(2, { projected: 240 }), { lip: { ...lip, shift: 3 } }))
    expect(worst.margin).toBeCloseTo(-2.8, 6)
    expect(Math.hypot(worst.movement.x, worst.movement.y)).toBeLessThan(0.1 + 1e-6)
    // And a small lip says nothing about how much room the studs have.
    expect(searchLowering(lowered(zone(1, { projected: 240 }), { lip })).margin).toBeCloseTo(1, 6)
  })

  it('moves over as far as the studs are off while it hangs, and only as far as its lip lets it in the bore', () => {
    const c = lowered(zone(2, { projected: 240 }), { lip: { ...lip, shift: 3 } })
    const studs = c.threads.centers.map((): CylinderState => ({ size: 64, ends: [[1.5, 0], [1.5, 0]] }))
    const rings = c.threads.centers.map((): CylinderState => ({ size: 66, ends: [[0, 0], [0, 0]] }))
    const by = (height: number, free?: boolean) => movedOver(c, studs, rings, height, free)
    for (const height of [240, 100, 12.001]) {
      expect(by(height).x).toBeCloseTo(1.5, 6)
      // 1 of room all around, since they are off by the same.
      expect(by(height).value).toBeCloseTo(-1, 6)
    }
    for (const height of [12, 0]) {
      expect(by(height).x).toBeCloseTo(0.1, 6)
      expect(by(height).value).toBeCloseTo(0.4, 6)
      expect(by(height, true).x).toBeCloseTo(1.5, 6)
    }
  })

  const cases = fc.record({
    centers: fc.constantFrom(around(12, 410), around(5, 60), [[10, 50], [30, 10], [55, 62], [90, 32]] as Vec2[]), value: mm(0.01, 3), projected: fc.option(mm(20, 300), { nil: undefined }),
    depth: mm(40, 200), stands: mm(30, 260), through: mm(20, 200), stud: mm(20, 21), hole: mm(21, 26), range: mm(0.01, 1), tolerance: mm(0.01, 2), modifier: fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined),
    lip: fc.option(fc.record({ high: mm(2, 15), play: mm(0.01, 1), shift: fc.oneof(fc.constant(0), mm(0, 4)), angle: mm(0, 6.28) }), { nil: undefined }),
  }).map(({ lip: under, centers, ...rest }) => {
    // A lip is in the middle of them.
    const mean = (k: 0 | 1) => (under ? centers.reduce((sum, at) => sum + at[k], 0) / centers.length : 0)
    const [mx, my] = [mean(0), mean(1)]
    return { ...rest, lip: under, centers: centers.map(([x, y]): Vec2 => [x - mx, y - my]) }
  }).map(({ lip: under, ...c }): Lowered => ({
    threads: { ...pattern(c.centers, c.stud, c.stud), thread: 'M20×2.5-6H' }, frame: zone(c.value, c.projected === undefined ? {} : { projected: c.projected }), depth: c.depth, stud: c.stud, stands: c.stands, through: c.through,
    hole: pattern(c.centers, c.hole, c.hole + c.range), holeFrame: zone(c.tolerance, c.modifier ? { modifier: c.modifier } : {}),
    ...(under && { lip: { high: under.high, play: under.play, shift: under.shift, toward: [Math.cos(under.angle), Math.sin(under.angle)] as Vec2 } }),
  }))
  const legal = ({ frame, depth, threads }: Lowered, states: readonly CylinderState[], from: Vec2) =>
    conforms(threads, [{ characteristic: 'position', segment: frame, fixed: true, from: [from, from], ...(frame.projected !== undefined && { project: { height: frame.projected, depth } }) }], states)

  it('search and formula agree, and the worst parts are legal', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const worst = searchLowering(c)
      expect(Math.abs(worst.margin - loweringClosedForm(c))).toBeLessThan(1e-6)
      expect(Math.hypot(...worst.shift)).toBeLessThanOrEqual((c.lip?.shift ?? 0) / 2 + 1e-9)
      expect(legal(c, worst.threads, worst.shift)).toBe(true)
      expect(conforms(c.hole, [{ characteristic: 'position', segment: c.holeFrame, fixed: true }], worst.holes)).toBe(true)
      worst.studs.forEach((stud, i) => {
        for (const [end, z] of [[0, c.stands], [1, 0]] as const) threadAxis(worst.threads[i] as CylinderState, c.depth, z).forEach((v, k) => { expect(stud.ends[end][k]).toBeCloseTo(v, 9) })
      })
    }), { numRuns: 120, seed: 31 })
  })

  it('a search with no help from known arrangements never passes the formula, and comes close', async () => {
    await fc.assert(fc.property(cases.filter((c) => c.threads.centers.length < 6), (c) => {
      const closed = loweringClosedForm(c)
      const found = searchLowering(c, { starts: 'random', count: 10, finestStep: 0.005, seed: 5 }).margin
      expect(found).toBeGreaterThan(closed - 1e-6)
      expect(found).toBeLessThan(closed + 0.02)
    }), { numRuns: 12, seed: 32 })
  }, 120_000)

  it('stops exactly where the formula says that the worst head does not go on', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const worst = searchLowering(c)
      if (Math.abs(worst.margin) < 1e-3) return
      const { stops } = wayDown(c, worst.studs, worst.holes)
      if (worst.margin < 0) expect(stops).toBeDefined()
      // This is only about the lip where there is one. Further up the tips may have stopped the head already.
      else expect(stops ?? Infinity).toBeGreaterThan(c.lip?.high ?? 1e9)
    }), { numRuns: 80, seed: 33 })
  })

  it('no legal studs, picked at random, do worse than the formula says', async () => {
    await fc.assert(fc.property(cases, fc.integer({ min: 1, max: 1e6 }), (c, seed) => {
      const random = createRandom(seed)
      const within = (r: number): Vec2 => { const [d, a] = [r * Math.sqrt(random()), 2 * Math.PI * random()]; return [d * Math.cos(a), d * Math.sin(a)] }
      const margin = loweringClosedForm(c)
      // Holes that are smaller by the margin still go over them.
      const easier: Lowered = { ...c, hole: { ...c.hole, size: { min: c.hole.size.min - margin + 1e-6, max: c.hole.size.max - margin + 1e-6 } } }
      for (let n = 0; n < 10; n++) {
        // Wherever it is measured from, all of the pattern can also be turned a little. The head turns with it.
        const [shift, turn] = [within((c.lip?.shift ?? 0) / 2), 1e-3 * (random() - 0.5)]
        const states = c.threads.centers.map(([x, y]): CylinderState => {
          const [low, high] = c.frame.projected === undefined ? [-c.depth, 0] : [0, c.frame.projected]
          const [a, b] = [within(c.frame.value / 2), within(c.frame.value / 2)]
          const at = (z: number): Vec2 => { const u = (z - low) / (high - low); return [shift[0] - turn * y + a[0] + (b[0] - a[0]) * u, shift[1] + turn * x + a[1] + (b[1] - a[1]) * u] }
          return { size: c.stud, ends: [at(0), at(-c.depth)] }
        })
        expect(lowersOver(easier, states)).toBe(true)
      }
    }), { numRuns: 60, seed: 34 })
  })

  it('hangs where the search says that it does', () => {
    for (const c of [lowered(zone(2, { projected: 160 })), lowered(zone(2)), lowered(zone(2, { projected: 240 }), { lip: { ...lip, shift: 3 } })]) {
      const worst = searchLowering(c)
      expect(wayDown(c, worst.studs, worst.holes).stops).toBeCloseTo(worst.at, 1)
    }
  })

  it('checking a few heights is as good as checking all of them', async () => {
    await fc.assert(fc.property(cases, fc.integer({ min: 1, max: 1e6 }), (c, seed) => {
      const random = createRandom(seed)
      const spread = c.hole.size.min - c.stud
      const some = (by: number): Vec2 => [(random() - 0.5) * by, (random() - 0.5) * by]
      const states = c.threads.centers.map((): CylinderState => { const [x, y] = some(spread); const [tx, ty] = some((spread * c.depth) / c.stands); return { size: c.stud, ends: [[x, y], [x - tx, y - ty]] } })
      const studs = states.map((s): CylinderState => ({ size: c.stud, ends: [threadAxis(s, c.depth, c.stands), threadAxis(s, c.depth, 0)] }))
      const ring = c.hole.size.min - c.holeFrame.value - (c.holeFrame.modifier === 'L' ? c.hole.size.max - c.hole.size.min : 0)
      const holes = states.map((): CylinderState => ({ size: ring, ends: [[0, 0], [0, 0]] }))
      const { lip: _, ...bare } = c
      expect(lowersOver(bare, states) && lowersOver(c, states)).toBe(wayDown(c, studs, holes).stops === undefined)
    }), { numRuns: 100, seed: 35 })
  })
})

const limits = (min: number, max: number) => ({ min, max })
const position = (options: Partial<Segment> = {}) => { const frame = onAxis('threads', 2, 'A', 'B', 'C'); return { ...frame, segments: [{ ...(frame.segments[0] as Segment), ...options }] } }
const to = (letters: string) => [...letters].map((letter) => ({ letter }))
const vessel = (controls: RoundFlange['pattern']['controls'], count = 12): Part => roundFlange({
  id: 'vessel', thickness: limits(199, 201), outside: { size: limits(999, 1001), position: 3, datum: 'D' }, middle: { bore: limits(600, 600.2), square: 0.2 },
  index: { on: 680, size: limits(30, 30.1), deep: limits(40, 42), position: 0.4 }, profile: 4, behind: { kind: 'shell', across: 760 },
  pattern: { id: 'threads', on: 820, places: 12, thread: 'M64×4-6H', deep: limits(120, 124), statedCount: count, controls },
})
const head: Part = roundFlange({
  id: 'head', thickness: limits(158, 160), outside: { size: limits(998, 1002), position: 4 }, middle: { lip: limits(599.2, 599.4), high: limits(28, 30), square: 0.2 },
  index: { on: 680, size: limits(30, 30.1), deep: limits(40, 42), position: 0.4 }, profile: 4, behind: { kind: 'dome', across: 640 },
  pattern: { id: 'holes', on: 820, places: 12, size: limits(68, 68.6), statedCount: 12, controls: [{ ...onAxis('holes', 2, 'A', 'B', 'C'), segments: [{ value: 2, diameter: true, modifier: 'M', datums: to('ABC') }] }] },
})
const rules = (part: Part) => checkDrawing(part).map((h) => h.rule)

describe('the drawing of a round flange with tapped holes', () => {
  it('is complete, and so is that of the head', () => {
    expect(rules(head)).toEqual([])
    expect(rules(vessel([position({ projected: 240 })]))).toEqual([])
    expect(rules(vessel([position()]))).toEqual([])
    expect(threadDepth(vessel([]), 'threads')).toBe(120)
  })

  it('never passes when the threads are not fully held', () => {
    expect(findLoose(vessel([]))).toEqual([{ feature: 'threads', detail: 'Nothing on the drawing controls where it is.' }])
    for (const letters of ['', 'A', 'AB', 'AD']) expect(rules(vessel([position({ projected: 240, datums: to(letters) })])), letters).toContain('uncontrolled')
    expect(rules(vessel([position({ projected: 240 })], 1))).toContain('count-matches')
  })

  it('can be judged from the outside as well, but not when the part does not seat on the face first', () => {
    expect(rules(vessel([position({ projected: 240, datums: to('ADC') })]))).toEqual([])
    for (const letters of ['DAC', 'BAC', 'ACB', 'ABD', 'ADB', 'BC']) expect(rules(vessel([position({ projected: 240, datums: to(letters) })])).length, letters).toBeGreaterThan(0)
    expect(rules(vessel([position({ projected: 240, modifier: 'M' })]))).toContain('judged-yet')
  })

  it('measures the threads from wherever the outside was made', () => {
    const upright = (x: number, y = 0): CylinderState => ({ size: 64, ends: [[x, y], [x, y]] })
    const made = (x: number, y: number, outside: CylinderState) => ({ kind: 'cylinders' as const, cylinders: Array.from({ length: 12 }, () => upright(x, y)), others: { outside } })
    const wide = (x: number, y: number): CylinderState => ({ size: 1000, ends: [[x, y], [x, y]] })
    const [fromBore, fromOutside] = ['ABC', 'ADC'].map((letters) => vessel([position({ projected: 240, datums: to(letters) })])) as [Part, Part]
    // Toward the index hole, so that the pattern only slides over.
    expect(inspect(fromBore, 'threads', made(0, 0, wide(1.4, 0)))).toBe(true)
    expect(inspect(fromOutside, 'threads', made(0, 0, wide(1.4, 0)))).toBe(false)
    expect(inspect(fromOutside, 'threads', made(1.4, 0, wide(1.4, 0)))).toBe(true)
    expect(inspect(fromBore, 'threads', made(1.4, 0, wide(1.4, 0)))).toBe(false)
    // Off to the side of it, the line to the index hole turns as well, by as much as the outside is off over 340.
    const turned = { ...made(0, 0, wide(0, 1.4)), cylinders: around(12, 410).map(([x, y]) => { const turn = -1.4 / 340; return upright(-turn * y, 1.4 + turn * x) }) }
    expect(inspect(vessel([position({ value: 0.01, projected: 240, datums: to('ADC') })]), 'threads', turned)).toBe(true)
    // The outside has a frame of its own.
    expect(inspect(fromBore, 'threads', made(0, 0, wide(1.6, 0)))).toBe(false)
  })
})

describe('assembly in a stated order', () => {
  const studs = { size: 64, stands: limits(238, 240) }
  const problem: Problem = {
    parts: [vessel([]), head], player: { part: 'vessel', features: ['threads'] }, inOrder: true,
    requirements: [{ type: 'lowers-over', parts: ['vessel', 'head'], studs }, { type: 'seats-in', parts: ['vessel', 'head'], studs }],
    batch: { threads: { kind: 'cylinders', seed: 12, count: 1000, size: limits(64, 64), locationSpread: 0.3, tiltSpread: 0.03, beside: { feature: 'outside', size: limits(999, 1001), locationSpread: 0.4 } } },
    reference: vessel([position({ projected: 240 })]), solvedAt: 0.95,
  }
  const judge = createJudge(problem)
  const answer = (options: Partial<Segment>) => judge(vessel([position(options)]))

  it('solves with a zone as high as the studs, measured from the mouth of the vessel', () => {
    const verdict = answer({ projected: 240 })
    expect(verdict).toMatchObject({ outcome: 'solved', margin: expect.closeTo(0, 9) as number })
    expect(verdict.needs?.map((n) => n.worst.type)).toEqual(['lowers-over', 'seats-in'])
  })

  it('stops at the first step that fails, even if a later one would fail by more', () => {
    const early = answer({ projected: 160, datums: to('ADC') })
    expect(early).toMatchObject({ outcome: 'jams', margin: expect.closeTo(-2, 9) as number, worst: { type: 'lowers-over' } })
    expect(early.needs).toHaveLength(1)
    const late = answer({ projected: 240, datums: to('ADC') })
    expect(late).toMatchObject({ outcome: 'jams', margin: expect.closeTo(-2.8, 9) as number, worst: { type: 'seats-in' } })
    expect(late.needs?.map((n) => n.margin < -1e-6)).toEqual([false, true])
  })

  it('without an order it reports what fails by the most', () => {
    const { inOrder: _, ...any } = problem
    expect(createJudge(any)(vessel([position({ projected: 160, datums: to('ADC') })]))).toMatchObject({ worst: { type: 'seats-in' } })
  })

  it('throws good vessels away when the zone is smaller than it has to be', () => {
    expect(answer({ value: 1, projected: 240 })).toMatchObject({ outcome: 'wasteful', margin: expect.closeTo(1, 9) as number })
    expect(answer({ value: 0.4 })).toMatchObject({ outcome: 'wasteful', margin: expect.closeTo(0, 9) as number })
  })

  it('plays every step up to the one that fails', () => {
    const steps = (options: Partial<Segment>) => { const drawing = vessel([position(options)]); return releaseSteps(drawing, 'threads', judge(drawing)) }
    expect(steps({ projected: 240 }).map((s) => s.kind)).toEqual(['studs', 'lower', 'seat-in', 'work', 'section'])
    expect(steps({ projected: 160 }).map((s) => s.kind)).toEqual(['studs', 'lower', 'section'])
    expect(steps({ projected: 160 })[1]).toMatchObject({ off: expect.closeTo(2, 6) as number, stops: expect.closeTo(240, 6) as number, margin: expect.closeTo(-2, 6) as number })
    expect(steps({ projected: 240, datums: to('ADC') }).map((s) => s.kind)).toEqual(['studs', 'lower', 'seat-in', 'section'])
    expect(steps({ projected: 240, datums: to('ADC') })[2]).toMatchObject({ stops: expect.closeTo(30, 1) as number, margin: expect.closeTo(-2.8, 6) as number })
    expect(steps({ value: 1, projected: 240 }).map((s) => s.kind)).toEqual(['studs', 'lower', 'seat-in', 'work', 'section', 'scrap'])
  })
})
