import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkDrawing, conforms, createJudge, createRandom, findLoose, inspect, passesGauge, releaseSteps, searchScrews, threadAxis, screwsClosedForm, type Screwed } from '../../src/engine'
import type { CylinderPattern, CylinderState, Part, Problem, Segment, Vec2 } from '../../src/engine'
import { frame as example, plate, tappedPlate } from '../../src/engine/rules/examples'

const rules = (part: Part) => checkDrawing(part).map((h) => h.rule)
const square: Vec2[] = [[100, 100], [20, 100], [20, 20], [100, 20]]
const uneven: Vec2[] = [[10, 50], [30, 10], [55, 62], [90, 32], [105, 75]]
const mm = (min: number, max: number) => fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((v) => v / 1000)

const pattern = (material: 'internal' | 'external', centers: Vec2[], min: number, max: number): CylinderPattern =>
  ({ kind: 'cylinders', id: 'holes', material, centers, size: { min, max }, statedCount: centers.length, squareTo: 'face' })
const zone = (value: number, more: Partial<Segment> = {}): Segment => ({ value, diameter: true, datums: [{ letter: 'A' }, { letter: 'B' }, { letter: 'C' }], ...more })
/** M8 screws in threads 16 deep, through a cover up to 12 thick with holes that always leave ⌀8.3. */
const screwed = (frame: Segment, more: Partial<Screwed> = {}): Screwed => ({
  threads: { ...pattern('internal', square, 8, 8), thread: 'M8×1.25-6H' }, frame, depth: 16,
  hole: pattern('internal', square, 8.6, 8.8), holeFrame: zone(0.3, { modifier: 'M' }), through: 12, ...more,
})

describe('a screw follows the axis of its thread', () => {
  it('leaves the part where the thread does, and leans on from there', () => {
    const state: CylinderState = { size: 8, ends: [[0.1, 0], [-0.1, 0.05]] }
    expect(threadAxis(state, 16, 0)).toEqual([0.1, 0])
    expect(threadAxis(state, 16, -16)).toEqual([-0.1, 0.05])
    const [x, y] = threadAxis(state, 16, 12)
    expect(x).toBeCloseTo(0.25, 9)
    expect(y).toBeCloseTo(-0.0375, 9)
  })
})

describe('screws through the holes of another part', () => {
  it('shares the clearance between the two parts when the zone is projected', () => {
    // 8.6 = 8 + 0.3 + 0.3
    expect(screwsClosedForm(screwed(zone(0.3, { projected: 12 })))).toBeCloseTo(0, 9)
    expect(screwsClosedForm(screwed(zone(0.31, { projected: 12 })))).toBeCloseTo(-0.01, 9)
    expect(screwsClosedForm(screwed(zone(0.3, { projected: 20 })))).toBeCloseTo(0, 9)
  })

  it('misses by 0.45 without a projected zone, because the screw leans on past the thread', () => {
    // H = F + T1 + T2 (1 + 2P/D), with P = 12 and D = 16.
    expect(screwsClosedForm(screwed(zone(0.3)))).toBeCloseTo(-0.45, 9)
    expect(screwsClosedForm(screwed(zone(0.12)))).toBeCloseTo(0, 9)
  })

  it('still lets a screw lean out above a zone that is projected too little', () => {
    // From one side of the zone to the other in 10, then 2 more: 0.15 + 0.3 × 2/10.
    expect(screwsClosedForm(screwed(zone(0.3, { projected: 10 })))).toBeCloseTo(-0.12, 9)
  })

  const cases = fc.record({
    centers: fc.constantFrom(square, uneven), value: mm(0.01, 0.6), projected: fc.option(mm(4, 24), { nil: undefined }),
    depth: mm(8, 24), through: mm(4, 24), screw: mm(5.8, 6.2), hole: mm(6.3, 7.4), range: mm(0.01, 0.4), tolerance: mm(0.01, 0.6), modifier: fc.constantFrom<('M' | 'L' | undefined)[]>('M', 'L', undefined),
  }).map((c): Screwed => ({
    threads: { ...pattern('internal', c.centers, c.screw, c.screw), thread: 'M6×1-6H' }, frame: zone(c.value, c.projected === undefined ? {} : { projected: c.projected }), depth: c.depth, through: c.through,
    hole: pattern('internal', c.centers, c.hole, c.hole + c.range), holeFrame: zone(c.tolerance, c.modifier ? { modifier: c.modifier } : {}),
  }))
  const control = ({ frame, depth }: Screwed) =>
    [{ characteristic: 'position' as const, segment: frame, fixed: true, ...(frame.projected !== undefined && { project: { height: frame.projected, depth } }) }]

  it('search and formula agree, and the worst parts are legal', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const worst = searchScrews(c)
      expect(Math.abs(worst.margin - screwsClosedForm(c))).toBeLessThan(1e-6)
      expect(conforms(c.threads, control(c), worst.threads)).toBe(true)
      expect(conforms(c.hole, [{ characteristic: 'position', segment: c.holeFrame, fixed: true }], worst.holes)).toBe(true)
      // The screws are where the threads point.
      worst.pins.forEach((pin, i) => {
        const thread = worst.threads[i] as CylinderState
        for (const [end, z] of [[0, c.through], [1, 0]] as const) threadAxis(thread, c.depth, z).forEach((v, k) => { expect(pin.ends[end][k]).toBeCloseTo(v, 9) })
      })
    }), { numRuns: 150, seed: 21 })
  })

  it('a search with no help from random starts alone reaches the formula and never passes it', async () => {
    await fc.assert(fc.property(cases, (c) => {
      const closed = screwsClosedForm(c)
      const found = searchScrews(c, { starts: 'random', count: 12, finestStep: 0.005, seed: 5 }).margin
      expect(found).toBeGreaterThan(closed - 1e-6)
      expect(found).toBeLessThan(closed + 0.003)
    }), { numRuns: 20, seed: 22 })
  }, 120_000)

  it('no legal threads, picked at random, do worse than the formula says', async () => {
    await fc.assert(fc.property(cases, fc.integer({ min: 1, max: 1e6 }), (c, seed) => {
      const random = createRandom(seed)
      const within = (r: number): Vec2 => { const [d, a] = [r * Math.sqrt(random()), 2 * Math.PI * random()]; return [d * Math.cos(a), d * Math.sin(a)] }
      const margin = screwsClosedForm(c)
      for (let n = 0; n < 40; n++) {
        const threads = c.threads.centers.map((): CylinderState => {
          // Any line whose two ends are in the zone, carried on to both ends of the thread.
          const [low, high] = c.frame.projected === undefined ? [-c.depth, 0] : [0, c.frame.projected]
          const [a, b] = [within(c.frame.value / 2), within(c.frame.value / 2)]
          const at = (z: number): Vec2 => [0, 1].map((k) => (a[k as 0 | 1]) + ((b[k as 0 | 1]) - (a[k as 0 | 1])) * ((z - low) / (high - low))) as unknown as Vec2
          return { size: c.threads.size.max, ends: [at(0), at(-c.depth)] }
        })
        expect(conforms(c.threads, control(c), threads)).toBe(true)
        // Holes smaller by the margin still go over them, however they lean.
        const opening = c.threads.size.max + 2 * Math.max(...threads.flatMap((t) => [0, c.through].map((z) => Math.hypot(...threadAxis(t, c.depth, z)))))
        const least = Math.min(...[c.hole.size.min, c.hole.size.max].map((s) => s - c.holeFrame.value - (c.holeFrame.modifier === 'M' ? s - c.hole.size.min : c.holeFrame.modifier === 'L' ? c.hole.size.max - s : 0)))
        expect(least - opening).toBeGreaterThan(margin - 1e-9)
      }
    }), { numRuns: 40, seed: 23 })
  })
})

describe('inspecting a projected zone', () => {
  const upright = (x: number): CylinderState => ({ size: 8, ends: [[x, 0], [x, 0]] })
  const threads = (...first: CylinderState[]) => ({ kind: 'cylinders' as const, cylinders: [...first, ...Array.from({ length: 4 - first.length }, () => upright(0))] })
  const base = (options: Partial<Segment> = {}) => tappedPlate([example('position', { value: 0.3, datums: [{ letter: 'A' }, { letter: 'B' }, { letter: 'C' }], ...options })])

  it('looks at the axis above the face, not inside the thread', () => {
    // Off by 0.14 at the bottom and dead on at the face, so 0.105 the other way at the top of the cover.
    const leaning: CylinderState = { size: 8, ends: [[0, 0], [0.14, 0]] }
    expect(inspect(base(), 'tested', threads(leaning))).toBe(true)
    expect(inspect(base({ projected: 12 }), 'tested', threads(leaning))).toBe(true)
    // Off by 0.24 inside the part, where a projected zone does not look. It is 0.18 off at the top.
    const steep: CylinderState = { size: 8, ends: [[0, 0], [0.24, 0]] }
    expect(inspect(base(), 'tested', threads(steep))).toBe(false)
    expect(inspect(base({ projected: 12 }), 'tested', threads(steep))).toBe(false)
    expect(inspect(base({ projected: 8 }), 'tested', threads(steep))).toBe(true)
    // In the zone at both ends of the thread, and still 0.375 off at the top of the cover.
    const across: CylinderState = { size: 8, ends: [[0.15, 0], [-0.15, 0]] }
    expect(inspect(base(), 'tested', threads(across))).toBe(true)
    expect(inspect(base({ projected: 12 }), 'tested', threads(across))).toBe(false)
  })
})

describe('a drawing with tapped holes', () => {
  const to = (letters: string) => [...letters].map((letter) => ({ letter }))
  const position = (options: Partial<Segment> = {}) => example('position', { value: 0.3, datums: to('ABC'), ...options })

  it('can be judged with and without a projected zone', () => {
    expect(rules(tappedPlate([position({ projected: 12 })]))).toEqual([])
    expect(rules(tappedPlate([position()]))).toEqual([])
  })

  it('never passes when the threads are not fully held', () => {
    expect(findLoose(tappedPlate([]))).toEqual([{ feature: 'tested', detail: 'Nothing on the drawing controls where it is.' }])
    expect(rules(tappedPlate([position({ projected: 12, datums: to('A') })]))).toContain('uncontrolled')
    expect(rules(tappedPlate([position({ projected: 12, datums: to('AB') })]))).toContain('uncontrolled')
    expect(rules(tappedPlate([position({ projected: 12, datums: [] })]))).toContain('uncontrolled')
    expect(rules(tappedPlate([example('perpendicularity', { projected: 12 })]))).toContain('uncontrolled')
    expect(rules(tappedPlate([position({ projected: 12 })], { count: 1 }))).toContain('count-matches')
  })

  it('says so when it cannot judge a callout', () => {
    // MMC on a thread applies to its pitch diameter, which the game does not model.
    expect(rules(tappedPlate([position({ projected: 12, modifier: 'M' })]))).toContain('judged-yet')
    expect(rules(tappedPlate([position({ projected: 12 }), example('perpendicularity', {})]))).toContain('judged-yet')
    expect(rules(plate([example('position', { modifier: 'M', projected: 12 })]))).toContain('judged-yet')
    expect(rules(tappedPlate([position({ projected: 0 })]))).toContain('projected-needs-height')
  })
})

describe('judging tapped holes', () => {
  const letters = [{ letter: 'A' }, { letter: 'B' }, { letter: 'C' }]
  const answer = (options: Partial<Segment>) => tappedPlate([example('position', { value: 0.3, datums: letters, ...options })])
  const cover: Part = { ...plate([example('position', { value: 0.3, modifier: 'M' })], { size: { min: 8.6, max: 8.8 } }), id: 'cover', thickness: { min: 11.6, max: 12 } }
  const at = answer({}).features.flatMap((f) => (f.kind === 'cylinders' ? [f.centers] : []))[0] ?? []
  const problem: Problem = {
    parts: [answer({}), { ...cover, features: cover.features.map((f) => (f.kind === 'cylinders' ? { ...f, centers: at } : f)) }],
    player: { part: 'tapped plate', features: ['tested'] }, requirements: [{ type: 'screws-through', parts: ['tapped plate', 'cover'] }],
    batch: { tested: { kind: 'cylinders', seed: 10, count: 2000, size: { min: 8, max: 8 }, locationSpread: 0.045, tiltSpread: 0.025 } }, reference: answer({ projected: 12 }), solvedAt: 0.95,
  }
  const judge = createJudge(problem)

  it('solves with the zone projected through the thickest cover, and only then', () => {
    expect(judge(answer({ projected: 12 }))).toMatchObject({ outcome: 'solved', margin: expect.closeTo(0, 9) as number })
    expect(judge(answer({}))).toMatchObject({ outcome: 'jams', margin: expect.closeTo(-0.45, 9) as number })
    expect(judge(answer({ projected: 11.6 }))).toMatchObject({ outcome: 'jams' })
    // Tight enough to make up for the lean, but it throws good bases away.
    expect(judge(answer({ value: 0.12 }))).toMatchObject({ outcome: 'wasteful', margin: expect.closeTo(0, 9) as number })
  })

  it('scraps nothing that it says does not work, and shows a base that does', () => {
    const { rejected } = judge(answer({ value: 0.12 }))
    expect(rejected?.kind).toBe('cylinders')
    if (rejected?.kind !== 'cylinders') return
    const screws = rejected.cylinders.map((c): CylinderState => ({ size: 8.3, ends: [threadAxis(c, 16, 12), threadAxis(c, 16, 0)] }))
    expect(passesGauge(at, screws, 8)).toBe(true)
  })

  it('lays the cover on, then puts the screws in', () => {
    const drawing = answer({})
    expect(releaseSteps(drawing, 'tested', judge(drawing)).map((s) => s.kind)).toEqual(['lay', 'screws', 'section'])
    expect(releaseSteps(drawing, 'tested', judge(drawing))[1]).toMatchObject({ off: expect.closeTo(0.375, 9) as number, margin: expect.closeTo(-0.45, 9) as number })
    const tight = answer({ value: 0.12 })
    expect(releaseSteps(tight, 'tested', judge(tight)).map((s) => s.kind)).toEqual(['lay', 'screws', 'section', 'scrap'])
  })
})
