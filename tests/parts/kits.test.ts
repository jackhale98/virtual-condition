import { describe, expect, it } from 'vitest'
import { entries } from '../../src/app/puzzles'
import type { Vec2 } from '../../src/engine'
import { aileronKit, bucketKit, discBrakeKit, elevatorKit, engineKit, isKit, type Kit, reactorKit } from '../../src/parts/machines'
import { encloses, type Fate, FATES, heights, hull, isRound, type Lying, type Now, type Piece, rightOf, sections, slices } from '../../src/parts/machines/kit'

const engine = engineKit({
  size: [150, 88], high: 40, gap: 0.08, cylinders: [{ at: [-30, 0], radius: 24 }, { at: [30, 0], radius: 24 }],
  bolts: ([[-64, -32], [0, -32], [64, -32], [-64, 32], [0, 32], [64, 32]] as const).map((at) => ({ at, radius: 4 })),
  cut: [{ u: [-75, -54], z: [0, 9] }, { u: [54, 75], z: [0, 9] }, { u: [-68, 68], z: [9, 40] }],
})
const shaft = elevatorKit({
  outlines: [[[-40, -30], [50, -30], [50, 30], [-40, 30]]], high: 60, cut: [{ u: [-40, -12], z: [0, 60] }, { u: [12, 50], z: [0, 60] }],
  bore: 24, distance: 30000, within: 35,
})
const kits: [string, Kit][] = [
  ['a bucket', bucketKit({ pin: { size: 36, length: 105 }, bushing: { radius: 25, collar: 6, length: 62 }, play: 0.3 })],
  ['a reactor', reactorKit({ tube: 14.2, length: 400 })],
  ['a brake', discBrakeKit({ radius: 100, from: 11.9, to: 12.1, even: 0.03 })],
  ['an engine', engine],
  ['a wing', aileronKit({ outline: [[-12, 14], [-12, -20], [90, -20], [90, 14]], ledge: 14, spar: 90, straight: 90, high: 20, pin: 10, cut: [{ u: [-12, -5], z: [0, 20] }, { u: [5, 90], z: [0, 20] }] })],
  ['a shaft', shaft],
  // Every machine that is in a puzzle now, with that puzzle's own numbers.
  ...entries.flatMap(({ puzzle }): [string, Kit][] => (puzzle.machine && isKit(puzzle.machine) ? [[puzzle.id, puzzle.machine]] : [])),
]
const under = ([u, v]: Vec2, { shape }: Piece) => (isRound(shape) ? Math.hypot(u - shape.at[0], v - shape.at[1]) <= shape.radius : hull([...shape, [u, v]]).length <= hull(shape).length && hull([...shape, [u, v]]).every((p) => p[0] !== u || p[1] !== v))
const moments = (fate: Fate): Now[] => Array.from({ length: 61 }, (_, i) => i / 60).flatMap((at) => [
  { start: at, run: 0, fate, top: 60, face: (turn: number) => 10 + Math.cos(turn), drawn: (size: number) => size },
  { start: 1, run: at, fate, top: 60, face: (turn: number) => 10 + Math.cos(turn), drawn: (size: number) => size },
])

/** Of an outline that is counterclockwise. */
const areaOf = (points: readonly Vec2[]) => points.reduce((sum, [x, y], i) => { const [p, q] = points[(i + 1) % points.length] as Vec2; return sum + (x * q - p * y) / 2 }, 0)

it('finds the heights that the plane through the middle goes through', () => {
  const of = (section: Lying['section']) => heights({ moves: 'it', u: [0, 1], section, color: '' })
  expect(of({ at: [0, 20], radius: 10 })).toEqual([[10, 30]])
  expect(of({ at: [0, 20], radius: 10, bore: 4 })).toEqual([[10, 16], [24, 30]])
  expect(of({ at: [12, 20], radius: 10 })).toEqual([])
  // A block with a trough in its top.
  expect(of([[-9, 0], [9, 0], [9, 10], [4, 10], [4, 6], [-4, 6], [-4, 10], [-9, 10]])).toEqual([[0, 6]])
  expect(slices({ moves: 'it', u: [3, 5], section: { at: [0, 20], radius: 10 }, color: '' })).toEqual([{ u: [3, 5], z: [10, 30] }])
})

it('covers every machine that is made from pieces', () => { expect(kits.length).toBeGreaterThanOrEqual(8) })

describe.each(kits)('the pieces of %s', (_name, kit) => {
  const groups = new Set([...kit.pieces, ...(kit.lying ?? []), ...(kit.turned ?? []), ...(kit.cased ?? []), ...(kit.flats ?? [])].map((p) => p.moves))

  it('are solid, convex and counterclockwise, so that they can be drawn and cut open', () => {
    for (const { shape, from, to, moves, holes = [] } of kit.pieces) {
      expect(to, moves).toBeGreaterThan(from)
      if (isRound(shape)) { for (const hole of holes) expect(shape.radius).toBeGreaterThan(hole.radius); continue }
      const all = shape.map((b, i) => { const [a, c] = [shape.at(i - 1) as Vec2, shape[(i + 1) % shape.length] as Vec2]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) })
      expect(Math.min(...all), moves).toBeGreaterThan(-1e-6)
      for (const hole of holes) for (let a = 0; a < 6.28; a += 0.5) expect(hull([...shape, [hole.at[0] + hole.radius * Math.cos(a), hole.at[1] + hole.radius * Math.sin(a)]]), moves).toHaveLength(hull(shape).length)
    }
  })

  it('have flat shapes, none of them in the plane of the cut, that are convex and counterclockwise as they are seen', () => {
    for (const { outline, v, moves } of kit.flats ?? []) {
      expect(Math.abs(v), moves).toBeGreaterThan(0)
      const turns = outline.map((b, i) => { const [a, c] = [outline.at(i - 1) as Vec2, outline[(i + 1) % outline.length] as Vec2]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) })
      expect(Math.min(...turns), moves).toBeGreaterThan(-1e-6)
      expect(Math.min(...outline.map((p) => p[1])), moves).toBeGreaterThanOrEqual(0)
    }
  })

  it('stand on the bench and not in it', () => {
    expect(Math.min(...kit.pieces.map((p) => p.from))).toBeGreaterThanOrEqual(0)
  })

  it('lie along the view with a section that can be cut open, and nothing of them in the bench', () => {
    for (const { moves, u, section } of kit.lying ?? []) {
      expect(u[1], moves).toBeGreaterThan(u[0])
      if ('radius' in section) {
        expect(section.radius, moves).toBeGreaterThan(section.bore ?? 0)
        expect(section.at[1] - section.radius, moves).toBeGreaterThanOrEqual(0)
        continue
      }
      expect(Math.min(...section.map((p) => p[1])), moves).toBeGreaterThanOrEqual(0)
      expect(areaOf(section), moves).toBeGreaterThan(0)
      // Nothing is lost or made where it is cut in two.
      expect(areaOf(rightOf(section, 0)) + areaOf(rightOf(section.map(([v, z]): Vec2 => [-v, z]).reverse(), 0)), moves).toBeCloseTo(areaOf(section), 6)
    }
  })

  it('have round solids that are whole, stand on the bench, and are cut open on their axis if at all', () => {
    for (const { outline, at, moves } of [...(kit.turned ?? []), ...(kit.sheet.also ?? []).flatMap((p) => ('outline' in p ? [p] : []))]) {
      expect(areaOf(outline), moves).toBeGreaterThan(0)
      expect(Math.min(...outline.map(([r]) => r)), moves).toBeGreaterThanOrEqual(0)
      expect(Math.min(...outline.map(([, z]) => z)), moves).toBeGreaterThanOrEqual(0)
      expect(at[1], moves).toBe(0)
    }
  })

  it('only move, come in and turn in groups that are there', () => {
    const named = [...kit.fromLeft, ...(kit.spins ?? []), ...Object.keys(kit.about ?? {}), ...Object.keys(kit.hinges ?? {}), ...FATES.flatMap((fate) => moments(fate).flatMap((now) => Object.keys(kit.moves(now).groups)))]
    expect([...new Set(named)].filter((name) => !groups.has(name))).toEqual([])
  })

  it.each(FATES)('move without a jump that nobody could follow, and the same every time: %s', (fate) => {
    for (const now of moments(fate)) {
      const { groups: placed, slide = 0, turn = 0, jolt = 0, bangs = [], presses } = kit.moves(now)
      expect(kit.moves(now)).toEqual(kit.moves(now))
      const numbers = [...Object.values(placed).flatMap((p) => [p.turn ?? 0, p.roll ?? 0, p.spin ?? 0, ...(p.shift ?? [])]), slide, turn, jolt, ...bangs.flatMap((b) => [...b.at, b.hard]), ...Object.values(presses ?? {}).flat()]
      expect(numbers.every(Number.isFinite)).toBe(true)
      expect(Math.abs(slide)).toBeLessThanOrEqual(1 + 1e-9)
      // It is thrown up from the bench, and never into it.
      expect(jolt).toBeGreaterThanOrEqual(0)
      expect(jolt).toBeLessThanOrEqual(3)
      for (const { hard } of bangs) { expect(hard).toBeGreaterThanOrEqual(0); expect(hard).toBeLessThanOrEqual(1) }
    }
  })

  it('end where they began when all is well, so that the machine can be looked at once more', () => {
    const [before, after] = [0, 1].map((run) => kit.moves({ start: 1, run, fate: 'works', top: 60 }))
    if (kit.runs !== 'after') return
    for (const name of groups) {
      const [a, b] = [before?.groups[name], after?.groups[name]]
      expect(b?.shift ?? [0, 0, 0]).toEqual((a?.shift ?? [0, 0, 0]).map((n) => expect.closeTo(n, 6) as number))
      expect(b?.roll ?? 0).toBeCloseTo(a?.roll ?? 0, 6)
    }
    // Whole turns only, or the next step would start with a jump.
    expect(Math.abs(Math.sin(((after?.turn ?? 0) - (before?.turn ?? 0)) / 2))).toBeLessThan(1e-6)
  })

  it('have a sheet that points at the right things', () => {
    const { sheet } = kit
    const cut = [...kit.pieces, ...(kit.lying ?? []), ...(kit.turned ?? []), ...(kit.cased ?? []), ...(sheet.also ?? [])].flatMap(sections)
    const on = (at: Vec2, list: readonly { u: Vec2; z: Vec2 }[]) => list.some(({ u, z }) => at[0] >= u[0] - 1e-6 && at[0] <= u[1] + 1e-6 && at[1] >= z[0] - 1e-6 && at[1] <= z[1] + 1e-6)
    for (const { text, at, mine, above } of sheet.names) {
      if (above) {
        // From above, what is under a place is whatever stands there, lower than where the view looks down from.
        expect(kit.pieces.some((p) => p.from < (sheet.above?.z ?? 0) && under(at, p)), text).toBe(true)
        expect(on(at, [{ u: sheet.front.u, z: sheet.above?.v ?? [0, 0] }]), text).toBe(true)
        continue
      }
      expect(mine ? on(at, sheet.mine) : cut.some((c) => encloses(c, at)), text).toBe(true)
      expect(on(at, [{ u: sheet.front.u, z: sheet.front.z }]), text).toBe(true)
    }
    expect(sheet.names.some((n) => n.mine)).toBe(true)
  })

  it('has words for the good end and for at least one bad one', () => {
    expect(kit.says.works).toBeDefined()
    expect(Object.keys(kit.says).length).toBeGreaterThan(1)
    for (const { title, line } of Object.values(kit.says)) {
      expect(title.length).toBeLessThanOrEqual(34)
      expect(line).toMatch(/^[A-Z].*\.$/)
    }
    for (const note of kit.sheet.notes) expect(note).toMatch(/^[A-Z].*\.$/)
  })
})

describe('how a machine shows what is wrong', () => {
  const brake = discBrakeKit({ radius: 100, from: 11.9, to: 12.1, even: 0.03 })
  const drawn = (size: number) => 12 + 50 * (size - 12)
  const pads = (fate: Fate, run: number, face: (turn: number) => number) => {
    const { groups, turn = 0 } = brake.moves({ start: 1, run, fate, face, drawn })
    // The upper pad was drawn on a perfect disc, 12 thick.
    return { gap: 12 + (groups['upper']?.shift?.[2] ?? 0) - face(turn), at: groups['upper']?.shift?.[0] ?? 0, pedal: groups['pedal']?.shift?.[2] ?? 0, turn }
  }
  const runs = Array.from({ length: 101 }, (_, i) => i / 100)

  it('never presses a pad into the disc, and closes both on it', () => {
    for (const [fate, face] of [['works', () => drawn(12.05)], ['shakes', (turn: number) => 12 + 4 * Math.cos(turn)]] as const) {
      for (const run of runs) expect(pads(fate, run, face).gap, `${fate} at ${run}`).toBeGreaterThan(-1e-6)
      expect(pads(fate, 0.5, face).gap).toBeCloseTo(0, 6)
    }
  })

  it('kicks the pedal back only where the disc is uneven', () => {
    const swing = (fate: Fate, face: (turn: number) => number) => { const all = runs.filter((r) => r > 0.15 && r < 0.9).map((r) => pads(fate, r, face).pedal); return Math.max(...all) - Math.min(...all) }
    expect(swing('works', () => 12)).toBeCloseTo(0, 6)
    expect(swing('shakes', (turn) => 12 + 4 * Math.cos(turn))).toBeGreaterThan(3)
  })

  it('leaves a gap over a disc that is too thin, and drops the pedal further', () => {
    const thin = pads('loose', 0.5, () => drawn(11.8))
    expect(thin.gap).toBeCloseTo(drawn(11.9) - drawn(11.8), 6)
    expect(thin.pedal).toBeLessThan(pads('works', 0.5, () => 12).pedal)
  })

  it('stops at the rim of a disc that is too thick', () => {
    for (const start of runs) {
      const { groups } = brake.moves({ start, run: 0, fate: 'tight', face: () => drawn(12.2), drawn })
      // The right end of the pads, against the left side of the disc.
      expect(-0.8 * 100 + 15 + (groups['upper']?.shift?.[0] ?? 0)).toBeLessThanOrEqual(-100 + 1e-6)
    }
  })
})

describe('how an engine shows a gasket that blows', () => {
  const at = (fate: Fate, run: number) => engine.moves({ start: 1, run, fate, over: () => 132 }).groups
  const runs = Array.from({ length: 401 }, (_, i) => i / 400)
  const seen = (fate: Fate, name: string) => runs.filter((r) => at(fate, r)[name]?.gone === false)

  it('fires each time a piston is at its top, one after the other', () => {
    for (const fate of ['works', 'leaks'] as const) for (const i of [0, 1]) {
      const lit = seen(fate, `fire${i}`)
      expect(lit.length).toBeGreaterThan(5)
      // Never while the piston is more than a third of the way down.
      const height = (r: number) => at(fate, r)[`piston${i}`]?.shift?.[2] ?? NaN
      const top = Math.max(...runs.map(height))
      for (const r of lit) expect(height(r)).toBeGreaterThan(top - 11)
    }
    expect(runs.filter((r) => r > 0 && !at('works', r)['fire0']?.gone && !at('works', r)['fire1']?.gone)).toEqual([])
  })

  it('lets the flame out only where the face leaves a gap', () => {
    expect([seen('works', 'jet0'), seen('works', 'jet1')]).toEqual([[], []])
    expect(seen('leaks', 'jet0').length).toBeGreaterThan(5)
    expect([at('works', 1)['gasket']?.color, at('leaks', 0)['gasket']?.color]).toEqual([undefined, undefined])
    expect(at('leaks', 1)['gasket']?.color).toBeDefined()
  })

  it('puts each bolt down on the head wherever that is', () => {
    const over = (u: number) => 130 + u / 100
    const { groups } = engine.moves({ start: 1, run: 0, fate: 'works', over })
    for (const { moves, from, shape } of engine.pieces.filter((p) => p.moves.startsWith('bolt') && !isRound(p.shape))) {
      const u = (shape as readonly Vec2[]).reduce((sum, p) => sum + p[0] / 6, 0)
      expect(from + (groups[moves]?.shift?.[2] ?? NaN)).toBeCloseTo(over(u), 6)
    }
  })
})

describe('how a wing shows a pin that does not go in', () => {
  const [, wing] = kits.find(([name]) => name === 'a wing') ?? []
  if (!wing) throw new Error('No wing')
  const tip = Math.min(...wing.pieces.filter((p) => p.moves === 'pin').map((p) => p.from))
  const heights = (through: number) => Array.from({ length: 200 }, (_, i) => i / 199).flatMap((at) => [{ start: at, run: 0 }, { start: 1, run: at }])
    .map((now) => tip + (wing.moves({ ...now, fate: 'tight', line: { at: [1, 2], through } }).groups['pin']?.shift?.[2] ?? NaN))

  it('stops it on the bracket that is out of line, and never pushes it in', () => {
    const tops = (wing.feet ?? []).map((foot) => foot + wing.holds.long).reverse()
    expect(tops).toHaveLength(3)
    for (const through of [0, 1]) expect(Math.min(...heights(through))).toBeCloseTo(tops[through] ?? NaN, 6)
  })

  it('goes down where it is told to, and all the way when it fits', () => {
    const { groups } = wing.moves({ start: 1, run: 0, fate: 'works', line: { at: [1, 2], through: 3 } })
    expect(groups['pin']?.shift).toEqual([1, 2, 0])
  })

  it('swings the aileron both ways, clear of the ribs and the skin', () => {
    const turns = Array.from({ length: 200 }, (_, i) => wing.moves({ start: 1, run: i / 199, fate: 'works' }).groups['aileron']?.turn ?? 0)
    expect([Math.min(...turns) < -0.3, Math.max(...turns) > 0.3]).toEqual([true, true])
    const still = wing.pieces.filter((p) => p.moves === 'wing' || p.moves === 'skin')
    const moving = wing.pieces.filter((p) => p.moves === 'aileron')
    const corners = ({ shape }: Piece) => (isRound(shape) ? Array.from({ length: 24 }, (_, i): Vec2 => [shape.at[0] + shape.radius * Math.cos(i / 24 * 2 * Math.PI), shape.at[1] + shape.radius * Math.sin(i / 24 * 2 * Math.PI)]) : shape)
    for (const turn of turns) for (const piece of moving) for (const [u, v] of corners(piece)) {
      const at: Vec2 = [u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn)]
      for (const other of still) if (other.from < piece.to && other.to > piece.from) expect(under(at, other)).toBe(false)
    }
  })
})

describe('how an elevator shows a beam that misses its mark', () => {
  const { beam } = shaft
  if (!beam) throw new Error('No beam')
  const wide = (name: string) => shaft.pieces.filter((p) => p.moves === name && !isRound(p.shape)).map((p) => ({ u: [Math.min(...hull(p.shape as readonly Vec2[]).map((q) => q[0])), Math.max(...hull(p.shape as readonly Vec2[]).map((q) => q[0]))] as Vec2, v: [Math.min(...(p.shape as readonly Vec2[]).map((q) => q[1])), Math.max(...(p.shape as readonly Vec2[]).map((q) => q[1]))] as Vec2, z: [p.from, p.to] as Vec2 }))
  const cross = (a: Vec2, b: Vec2) => Math.min(a[1], b[1]) - Math.max(a[0], b[0])
  const runs = Array.from({ length: 401 }, (_, i) => i / 400)
  /** The deepest that any part of the car is inside anything of the shaft, for a beam this far to the right of its mark. */
  const deepest = (fate: Fate, miss: number) => Math.max(...runs.flatMap((run) => {
    const [x, y, up] = shaft.moves({ start: 1, run, fate, miss: [miss * beam.shown, 0] }).groups['car']?.shift ?? [NaN, NaN, NaN]
    return wide('car').flatMap((c) => wide('shaft').map((s) => Math.min(cross([c.u[0] + x, c.u[1] + x], s.u), cross([c.v[0] + y, c.v[1] + y], s.v), cross([c.z[0] + up, c.z[1] + up], s.z))))
  }))

  it('keeps the car clear of every sill while the beam is inside the ring, right up to its edge', () => {
    for (const miss of [0, 10, 34, 35]) expect(deepest('works', miss), `${miss} off`).toBeLessThan(1e-6)
    expect(deepest('works', 40)).toBeGreaterThan(0.1)
  })

  it('stops the car against a sill, and never lets it through, however far off the beam is', () => {
    for (const miss of [35.5, 37, 45, 60, 80, 120, 200, 400]) {
      expect(deepest('tight', miss), `${miss} off`).toBeLessThan(1e-6)
      const { presses, bangs } = shaft.moves({ start: 1, run: 1, fate: 'tight', miss: [miss * beam.shown, 0] })
      expect(presses, `${miss} off`).toBeDefined()
      expect(bangs?.[0]?.hard).toBeGreaterThan(0.5)
    }
  })

  it('lights the floors that the car stops at', () => {
    const lit = (run: number) => [0, 1, 2].filter((i) => shaft.moves({ start: 1, run, fate: 'works' }).groups[`lamp${i}`]?.color === '#ffd75e')
    expect([lit(0), lit(0.5), lit(1)]).toEqual([[0], [2], [0]])
  })
})

describe('how a diesel engine shows a rail that bursts', () => {
  const diesel = kits.find(([name]) => name === 'p12-fuel-rail')?.[1]
  if (!diesel) throw new Error('No diesel engine')
  const at = (fate: Fate, run: number) => diesel.moves({ start: 1, run, fate }).groups
  const runs = Array.from({ length: 401 }, (_, i) => i / 400)
  /** How much of the way to the red mark the needle has come. */
  const needle = (fate: Fate) => { const all = runs.map((r) => -(at(fate, r)['needle']?.roll ?? 0)); return all.map((a) => a / (1.25 * Math.PI)) }

  it('has the needle climb to the red mark, stay there while the rail holds, and drop when it does not', () => {
    const [holds, bursts] = [needle('works'), needle('leaks')]
    for (const share of holds.filter((_, i) => i / 400 > 0.32 && i / 400 < 0.88)) expect(Math.abs(share - 1)).toBeLessThan(0.03)
    expect(Math.max(...bursts)).toBeGreaterThan(0.95)
    for (const share of bursts.filter((_, i) => i / 400 > 0.6)) expect(share).toBeLessThan(0.01)
    // Counterclockwise only ever means less pressure.
    for (const share of [...holds, ...bursts]) expect(share).toBeGreaterThan(-1e-9)
  })

  it('splits and spurts only when it bursts, and then for good', () => {
    const seen = (fate: Fate, name: string) => runs.filter((r) => at(fate, r)[name]?.gone !== true)
    expect(['split', 'jet0', 'jet1'].flatMap((name) => seen('works', name))).toEqual([])
    const split = seen('leaks', 'split')
    expect(split.at(-1)).toBe(1)
    for (const name of ['jet0', 'jet1']) { const lit = seen('leaks', name); expect(lit.length).toBeGreaterThan(20); expect(Math.min(...lit)).toBeGreaterThanOrEqual(split[0] ?? NaN) }
    expect(runs.filter((r) => at('leaks', r)['jet0']?.gone === false && at('leaks', r)['jet1']?.gone === false)).toEqual([])
  })
})
