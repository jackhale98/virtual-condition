import { describe, expect, it } from 'vitest'
import { entries } from '../../src/app/puzzles'
import type { Vec2 } from '../../src/engine'
import { bucketKit, discBrakeKit, engineKit, isKit, type Kit, reactorKit } from '../../src/parts/machines'
import { crossed, type Fate, FATES, hull, isRound, type Now } from '../../src/parts/machines/kit'

const engine = engineKit({
  size: [150, 88], high: 40, gap: 0.08, cylinders: [{ at: [-30, 0], radius: 24 }, { at: [30, 0], radius: 24 }],
  bolts: ([[-64, -32], [0, -32], [64, -32], [-64, 32], [0, 32], [64, 32]] as const).map((at) => ({ at, radius: 4 })),
  cut: [{ u: [-75, -54], z: [0, 9] }, { u: [54, 75], z: [0, 9] }, { u: [-68, 68], z: [9, 40] }],
})
const kits: [string, Kit][] = [
  ['a bucket', bucketKit({ pin: { size: 36, length: 105 }, bushing: { radius: 25, collar: 6, length: 62 }, play: 0.3 })],
  ['a reactor', reactorKit({ tube: 14.2, length: 400 })],
  ['a brake', discBrakeKit({ radius: 100, from: 11.9, to: 12.1, even: 0.03 })],
  ['an engine', engine],
  // Every machine that is in a puzzle now, with that puzzle's own numbers.
  ...entries.flatMap(({ puzzle }): [string, Kit][] => (puzzle.machine && isKit(puzzle.machine) ? [[puzzle.id, puzzle.machine]] : [])),
]
const moments = (fate: Fate): Now[] => Array.from({ length: 61 }, (_, i) => i / 60).flatMap((at) => [
  { start: at, run: 0, fate, top: 60, face: (turn: number) => 10 + Math.cos(turn), drawn: (size: number) => size },
  { start: 1, run: at, fate, top: 60, face: (turn: number) => 10 + Math.cos(turn), drawn: (size: number) => size },
])

it('covers every machine that is made from pieces', () => { expect(kits.length).toBeGreaterThanOrEqual(6) })

describe.each(kits)('the pieces of %s', (_name, kit) => {
  const groups = new Set([...kit.pieces, ...(kit.flats ?? [])].map((p) => p.moves))

  it('are solid, convex and counterclockwise, so that they can be drawn and cut open', () => {
    for (const { shape, from, to, moves, holes = [] } of kit.pieces) {
      expect(to, moves).toBeGreaterThan(from)
      if (isRound(shape)) { for (const hole of holes) expect(shape.radius).toBeGreaterThan(hole.radius); continue }
      const all = shape.map((b, i) => { const [a, c] = [shape.at(i - 1) as Vec2, shape[(i + 1) % shape.length] as Vec2]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) })
      expect(Math.min(...all), moves).toBeGreaterThan(-1e-6)
      for (const hole of holes) for (let a = 0; a < 6.28; a += 0.5) expect(hull([...shape, [hole.at[0] + hole.radius * Math.cos(a), hole.at[1] + hole.radius * Math.sin(a)]]), moves).toHaveLength(hull(shape).length)
    }
  })

  it('have flat shapes behind the cut that are convex and counterclockwise as they are seen', () => {
    for (const { outline, v, moves } of kit.flats ?? []) {
      expect(v, moves).toBeGreaterThan(0)
      const turns = outline.map((b, i) => { const [a, c] = [outline.at(i - 1) as Vec2, outline[(i + 1) % outline.length] as Vec2]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) })
      expect(Math.min(...turns), moves).toBeGreaterThan(-1e-6)
      expect(Math.min(...outline.map((p) => p[1])), moves).toBeGreaterThanOrEqual(0)
    }
  })

  it('stand on the bench and not in it', () => {
    expect(Math.min(...kit.pieces.map((p) => p.from))).toBeGreaterThanOrEqual(0)
  })

  it('only move, come in and turn in groups that are there', () => {
    const named = [...kit.fromLeft, ...(kit.spins ?? []), ...Object.keys(kit.about ?? {}), ...FATES.flatMap((fate) => moments(fate).flatMap((now) => Object.keys(kit.moves(now).groups)))]
    expect([...new Set(named)].filter((name) => !groups.has(name))).toEqual([])
  })

  it.each(FATES)('move without a jump that nobody could follow, and the same every time: %s', (fate) => {
    for (const now of moments(fate)) {
      const { groups: placed, slide = 0, turn = 0, bangs = [] } = kit.moves(now)
      expect(kit.moves(now)).toEqual({ groups: placed, ...(kit.moves(now).slide !== undefined && { slide }), ...(kit.moves(now).turn !== undefined && { turn }), ...(kit.moves(now).bangs && { bangs }) })
      const numbers = [...Object.values(placed).flatMap((p) => [p.turn ?? 0, ...(p.shift ?? [])]), slide, turn, ...bangs.flatMap((b) => [...b.at, b.hard])]
      expect(numbers.every(Number.isFinite)).toBe(true)
      expect(Math.abs(slide)).toBeLessThanOrEqual(1 + 1e-9)
      for (const { hard } of bangs) { expect(hard).toBeGreaterThanOrEqual(0); expect(hard).toBeLessThanOrEqual(1) }
    }
  })

  it('end where they began when all is well, so that the machine can be looked at once more', () => {
    const [before, after] = [0, 1].map((run) => kit.moves({ start: 1, run, fate: 'works', top: 60 }))
    if (kit.runs !== 'after') return
    for (const name of groups) {
      const [a, b] = [before?.groups[name], after?.groups[name]]
      expect(b?.shift ?? [0, 0, 0]).toEqual((a?.shift ?? [0, 0, 0]).map((n) => expect.closeTo(n, 6) as number))
    }
    // Whole turns only, or the next step would start with a jump.
    expect(Math.abs(Math.sin(((after?.turn ?? 0) - (before?.turn ?? 0)) / 2))).toBeLessThan(1e-6)
  })

  it('have a sheet that points at the right things', () => {
    const { sheet } = kit
    const cut = [...kit.pieces, ...(sheet.also ?? [])].flatMap((p) => crossed(p).map((u) => ({ u, z: [p.from, p.to] as Vec2 })))
    const on = (at: Vec2, list: readonly { u: Vec2; z: Vec2 }[]) => list.some(({ u, z }) => at[0] >= u[0] - 1e-6 && at[0] <= u[1] + 1e-6 && at[1] >= z[0] - 1e-6 && at[1] <= z[1] + 1e-6)
    for (const { text, at, mine } of sheet.names) {
      expect(on(at, mine ? sheet.mine : cut), text).toBe(true)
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
