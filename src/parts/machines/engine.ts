import type { Vec2 } from '../../engine'
import { between, box, circle, hull, type Flat, type Kit, type Moves, type Now, type Piece, type Placement } from './kit'

/** A round place in the head, seen from above once the head is on: a cylinder under its pocket, or a hole for a bolt. */
type Place = { at: Vec2; radius: number }

export type EngineFit = {
  /** How long and how deep the head is across the view, and how high. */
  size: Vec2
  high: number
  cylinders: readonly Place[]
  bolts: readonly Place[]
  /** What is left of the head where it is cut open through its middle, above its face. */
  cut: readonly { u: Vec2; z: Vec2 }[]
  /** The widest gap that the gasket still fills. */
  gap: number
}

const [ALLOY, DARK, STEEL, PALE, COPPER, CHAR, WHITE, FLAME, GLOW] = ['#a9b3ae', '#5d6a63', '#8f9a95', '#c9ced0', '#bd7440', '#33261f', '#f3ece0', '#ee8a2c', '#ffd66b']
/** How high the crankcase is, how high the head goes on, how thick the gasket is, and how far each piston goes down. */
const [CASE, FOOT, GASKET, STROKE] = [46, 92, 2, 30]
/** The middle of the crankshaft, and how high a piston is. */
const [CRANK, PISTON] = [22, 20]
/** How often it goes round, and after which share of each turn the flame is gone. */
const [TURNS, BURNS] = [8, 0.2]
/** How far below its top a piston is, once it has gone this share of a turn on from there. */
const down = (phase: number) => (STROKE / 2) * (1 - Math.cos(2 * Math.PI * phase))

/** An air-cooled engine with two pistons, which works like any two-stroke: it fires each time a piston is at its top. */
export function engineKit({ size: [wide, deep], high, cylinders, bolts, cut, gap }: EngineFit): Kit {
  const [half, back] = [wide / 2, deep / 2]
  const deck = FOOT - GASKET
  const spread = Math.max(...cylinders.map((c) => Math.abs(c.at[0]) + c.radius))
  const side = Math.min(half - 6, spread + 10)
  /** Something with a hole for each cylinder, rounded at its four corners. */
  const around = (moves: string, inset: number, from: number, to: number, color: string, more: readonly Place[] = []): Piece => {
    const [u, v, r] = [half - inset, back - inset, 12 - inset / 3]
    return { moves, shape: hull([-1, 1].flatMap((a) => [-1, 1].flatMap((b) => circle([a * (u - r), b * (v - r)], r, 32)))), from, to, holes: [...cylinders, ...more], color }
  }
  const fins = [0, 1, 2, 3].flatMap((i) => [around('engine', 9, CASE + 4 + 10 * i, CASE + 10 + 10 * i, ALLOY), around('engine', 2, CASE + 10 + 10 * i, CASE + 14 + 10 * i, ALLOY)])
  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const webs = cylinders.flatMap(({ at: [u] }) => [u - 11, u + 6].map((from) => solid('engine', [from, from + 5], [-18, 18], [CRANK - 18, CRANK + 18], STEEL)))
  const inner = cylinders.map((c) => c.at[0])
  const [first, last] = [Math.min(...inner), Math.max(...inner)]

  const pieces: Piece[] = [
    // The crankcase is hollow, so that a cut through it shows the crankshaft.
    solid('engine', [-side, side], [-30, 30], [0, 3], DARK), solid('engine', [-side, side], [26, 30], [3, CASE - 4], DARK), solid('engine', [-side, side], [-30, -26], [3, CASE - 4], DARK),
    solid('engine', [-side, -side + 4], [-26, 26], [3, CASE - 4], DARK), solid('engine', [side - 4, side], [-26, 26], [3, CASE - 4], DARK),
    solid('engine', [side, side + 7], [-20, 20], [5, 39], STEEL), solid('engine', [-side - 5, -side], [-16, 16], [8, 36], STEEL),
    { ...solid('engine', [-side, side], [-30, 30], [CASE - 4, CASE], DARK), holes: cylinders },
    around('engine', 2, CASE, CASE + 4, ALLOY), ...fins,
    around('gasket', 0, deck, FOOT, COPPER, bolts),
    // An exhaust pipe at the front of each cylinder.
    ...cylinders.flatMap(({ at: [u] }) => [solid('engine', [u - 13, u + 13], [-back - 1, -back + 9], [66, 86], STEEL), solid('engine', [u - 9, u + 9], [-back - 16, -back - 1], [68, 84], DARK)]),
    solid('engine', [-side + 4, first - 11], [-5, 5], [CRANK - 5, CRANK + 5], STEEL), solid('engine', [first + 11, last - 11], [-5, 5], [CRANK - 5, CRANK + 5], STEEL), solid('engine', [last + 11, side - 4], [-5, 5], [CRANK - 5, CRANK + 5], STEEL),
    ...webs,
    ...cylinders.flatMap(({ at, radius }, i): Piece[] => { const [foot, head] = [CRANK + STROKE / 2 - down(i / cylinders.length), deck - 1 - down(i / cylinders.length)]; return [
      { moves: `piston${i}`, shape: { at, radius: radius - 0.5 }, from: head - PISTON, to: head, color: PALE },
      solid(`piston${i}`, [at[0] - 5, at[0] + 5], [-4, 4], [foot + 5.5, head - PISTON], WHITE),
      solid(`piston${i}`, [at[0] - 6, at[0] + 6], [-6, 6], [foot - 5.5, foot + 5.5], DARK),
      { moves: `plug${i}`, shape: { at, radius: 4.4 }, from: FOOT + high - 33, to: FOOT + high + 7, color: STEEL },
      { moves: `plug${i}`, shape: { at, radius: 3.4 }, from: FOOT + high + 7, to: FOOT + high + 17, color: WHITE },
      { moves: `plug${i}`, shape: { at, radius: 6 }, from: FOOT + high + 15, to: FOOT + high + 24, color: CHAR },
    ] }),
    ...bolts.flatMap(({ at, radius }, i): Piece[] => [
      { moves: `bolt${i}`, shape: circle(at, radius + 3.4, 6), from: FOOT + high, to: FOOT + high + 5.5, color: DARK },
      { moves: `bolt${i}`, shape: { at, radius: radius - 0.8 }, from: FOOT + high - 40, to: FOOT + high, color: STEEL },
    ]),
  ]
  /** A tongue of flame from one place to another, `fat` at its thickest, a third of the way along. */
  const tongue = ([u, z]: Vec2, [toU, toZ]: Vec2, fat: number): Vec2[] => {
    const [mu, mz] = [u + (toU - u) * 0.34, z + (toZ - z) * 0.34]
    return hull([[u, z], [toU, toZ], ...circle([mu, mz], fat, 40)])
  }
  const flats: Flat[] = [
    ...cylinders.flatMap(({ at: [u], radius }, i): Flat[] => [
      { moves: `fire${i}`, outline: circle([0, 0], 1, 56).map(([x, y]): Vec2 => [u + radius * 0.88 * x, FOOT + 4.9 + 4.6 * y]), v: 5, color: FLAME },
      { moves: `fire${i}`, outline: circle([0, 0], 1, 56).map(([x, y]): Vec2 => [u + radius * 0.5 * x, FOOT + 5.2 + 2.9 * y]), v: 3, color: GLOW },
    ]),
    // Out past the gasket at both ends, one tongue higher than the other.
    ...[-1, 1].flatMap((way, i): Flat[] => [
      { moves: `jet${i}`, outline: tongue([way * (half - 6), FOOT + 1.5], [way * (half + 38), FOOT + 9], 6.5), v: 7, color: FLAME },
      { moves: `jet${i}`, outline: tongue([way * (half - 6), FOOT + 1.5], [way * (half + 30), FOOT - 5], 5), v: 6, color: FLAME },
      { moves: `jet${i}`, outline: tongue([way * (half - 6), FOOT + 1.5], [way * (half + 22), FOOT + 4], 3.2), v: 3, color: GLOW },
    ]),
  ]

  const moves = ({ start, run, fate, over }: Now): Moves => {
    const leaks = fate === 'leaks'
    // It starts and stops gently, or fires a few times and dies.
    const turns = leaks ? 3.2 * (1 - (1 - run) ** 2) : TURNS * run * run * (3 - 2 * run)
    const running = run > 0 && run < 1
    const phase = (i: number) => { const p = turns + i / cylinders.length; return p - Math.floor(p + 1e-9) }
    const fires = (i: number) => running && phase(i) < BURNS && !(leaks && run > 0.86)
    const burst = Math.max(0, ...cylinders.map((_, i) => (leaks && fires(i) ? 1 - phase(i) / BURNS : 0)))
    const seat = (u: number) => (over ? over(u) - FOOT - high : 0)
    const screwed = (i: number, count: number): Placement => { const s = between(start, 0.5 * (i / count), 0.5 * (i / count) + 0.5); return { shift: [0, 0, 60 * (1 - s)], turn: -4 * Math.PI * (1 - s), gone: start < 0.01 } }
    const lowered = (at: Vec2, place: Placement): Placement => ({ ...place, shift: [0, 0, (place.shift?.[2] ?? 0) + seat(at[0])] })
    return {
      groups: {
        ...Object.fromEntries(cylinders.map((_, i) => [`piston${i}`, { shift: [0, 0, down(i / cylinders.length) - down(phase(i))] }])),
        ...Object.fromEntries(cylinders.map((_, i) => [`fire${i}`, { gone: !fires(i) }])),
        ...Object.fromEntries(cylinders.map((c, i) => [`plug${i}`, lowered(c.at, screwed(i, 2))])),
        ...Object.fromEntries(bolts.map((b, i) => [`bolt${i}`, lowered(b.at, screwed(i, bolts.length))])),
        ...Object.fromEntries([-1, 1].map((way, i) => [`jet${i}`, { gone: burst < 0.05, shift: [way * -14 * (1 - burst), 0, 0] as const }])),
        gasket: leaks && run > 0.12 ? { color: CHAR } : {},
      },
    }
  }

  return {
    name: 'engine', pieces, flats, about: Object.fromEntries([...bolts.map((b, i) => [`bolt${i}`, b.at] as const), ...cylinders.map((c, i) => [`plug${i}`, c.at] as const)]),
    holds: { foot: FOOT, low: FOOT, waits: 26, long: high }, room: { wide: wide + 84, deep: 0.47 * deep + 40 }, fromLeft: [], runs: 'after', moves,
    says: {
      works: { title: 'The gasket holds', line: 'It fires and fires, and nothing gets out between the head and the engine.' },
      leaks: { title: 'The gasket blows', line: 'The flame finds the gap that the gasket cannot fill, and burns its way out.' },
    },
    sheet: {
      about: 'the engine with the head on it, cut open through both cylinders',
      front: { u: [-half - 4, half + 4], z: [0, FOOT + high + 2] },
      mine: cut.map(({ u, z }) => ({ u, z: [FOOT + z[0], FOOT + z[1]] as Vec2 })),
      names: [
        { text: 'Head', at: [-half + 6, FOOT + 6], mine: true }, { text: 'Gasket', at: [half - 6, deck + 1] }, { text: 'Piston', at: [last + 12, deck - 11 - down((cylinders.length - 1) / cylinders.length)] },
        { text: 'Cylinder', at: [-half + 14, CASE + 7] }, { text: 'Crankshaft', at: [side - 8, CRANK] },
      ],
      notes: [
        `The gasket only fills a gap of up to ${gap} between the head and the engine.`,
        'That is measured with the head at rest on the engine, before any bolt is tight.',
        'The top of the engine is flat.',
      ],
    },
  }
}
