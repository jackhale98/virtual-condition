import type { Vec2 } from '../../engine'
import { between, blow, box, circle, type Flat, hull, type Kit, type Lying, type Moves, type Now, type Piece, type Placement } from './kit'

export type PumpFit = {
  /** The shaft from its left end: how long each length of it is, and its diameter. A journal, the seat of the seal, the seat of the impellers, the drum, and the other journal. */
  shaft: readonly { long: number; across: number }[]
  /** The two surfaces that something runs close to: what each is called, and how far it may move. */
  seal: { feature: string; limit: number }
  drum: { feature: string; limit: number }
}

const [CASE, EDGE, IRON, STEEL, PALE, BRASS, BRONZE, BUSH, MOTOR, DARK, LIP, INK, WHITE, RED, STEAM, DROP, SMOKE, SPARK] =
  ['#8d9c70', '#76855c', '#5b6a5e', '#9aa39f', '#c9ced0', '#e7be70', '#c9855a', '#d8ab4e', '#b8743a', '#4f5c52', '#4b3a33', '#33261f', '#f7f0e0', '#b3261e', '#f4efe4', '#a8b3ad', '#8d8378', '#f3a63a']
/** How high the axis is, and how long the shaft is drawn. */
const [AXIS, LONG] = [44, 165] as const
/** The inside and the outside of the casing around the impellers, and the outside of the impellers. */
const [ROOM, SHELL, WHEEL] = [24, 29, 21.5] as const
/** How much room there is around the drum, and between the seat of the seal and what holds its lip, as drawn. */
export const [AROUND, UNDER_LIP] = [3, 6] as const
const STAGES = 3
/** Half the width inside the pipe that the water comes in by, and the one that it leaves by. */
const [INTO, OUT] = [5, 4] as const
/** It is up to pressure from the first of these to the second. If something is wrong, it starts at the third, and the pump has stopped by the fourth. */
const [FULL, EMPTY, FAILS, STOPS] = [0.26, 0.86, 0.36, 0.84] as const
const [REST, REACH] = [(-3 / 4) * Math.PI, 1.3 * Math.PI]
const [TURNS, PUFFS, SPARKS] = [12, 9, 7] as const

const arc = (radius: number, from: number, to: number, steps = 32): Vec2[] => Array.from({ length: steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps; return [radius * Math.cos(a), AXIS + radius * Math.sin(a)] })
/** Half of a housing around the axis, with a flange where the two halves meet. */
const halfRing = (way: 1 | -1, inner: number, outer: number, flange = 6, thick = 3.5): Vec2[] => {
  const from = Math.asin(thick / outer)
  const [a, b] = way > 0 ? [from, Math.PI - from] : [Math.PI + from, 2 * Math.PI - from]
  const lip = (side: 1 | -1): Vec2[] => [[side * (outer + flange), AXIS], [side * (outer + flange), AXIS + way * thick]]
  return way > 0 ? [...lip(1), ...arc(outer, a, b), ...lip(-1).reverse(), ...arc(inner, 0, Math.PI).reverse()] : [...lip(-1), ...arc(outer, a, b), ...lip(1).reverse(), ...arc(inner, Math.PI, 2 * Math.PI).reverse()]
}
/** The upper half where a pipe goes into it: the two sides that are left beside an opening this wide each way. */
const openRing = (inner: number, outer: number, wide: number, flange = 6, thick = 3.5): [Vec2[], Vec2[]] => {
  const right: Vec2[] = [[outer + flange, AXIS], [outer + flange, AXIS + thick], ...arc(outer, Math.asin(thick / outer), Math.acos(wide / outer), 20), ...arc(inner, 0, Math.acos(wide / inner), 20).reverse()]
  return [right, right.map(([v, z]): Vec2 => [-v, z]).reverse()]
}
/** What a journal lies in, and the lid over it. */
const pedestal = (radius: number, wide: number): Vec2[] => [[-wide, AXIS], [-wide, 11], [-wide - 5, 6], [wide + 5, 6], [wide, 11], [wide, AXIS], ...arc(radius, Math.PI, 2 * Math.PI).reverse()]
const lid = (radius: number, wide: number): Vec2[] => [[wide, AXIS], [wide, AXIS + 9], [wide - 6, AXIS + 16], [6 - wide, AXIS + 16], [-wide, AXIS + 9], [-wide, AXIS], ...arc(radius, 0, Math.PI).reverse()]

/** A pump that feeds a boiler. A motor turns its shaft, a seal keeps the hot water in at one end, and the drum at the other end takes the push of the impellers. */
export function feedPumpKit({ shaft, seal, drum }: PumpFit): Kit {
  const total = shaft.reduce((sum, s) => sum + s.long, 0)
  const scale = LONG / total
  const ends = shaft.reduce((list, s) => [...list, (list.at(-1) ?? 0) + s.long * scale], [-LONG / 2])
  const [a, b, c, d, e, f] = ends as [number, number, number, number, number, number]
  const [journal, seat, hub, thrust] = shaft.map((s) => (s.across * scale) / 2) as [number, number, number, number]
  /** Where the lip of the seal runs. */
  const ring = (b + c) / 2
  const [held, sleeve] = [seat + UNDER_LIP, thrust + AROUND]
  const [bush, big] = [sleeve + 5, sleeve + 12]

  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const rod = (moves: string, at: Vec2, radius: number, z: Vec2, color: string): Piece => ({ moves, shape: { at, radius }, from: z[0], to: z[1], color })
  const nut = (moves: string, at: Vec2, radius: number, z: Vec2, color: string): Piece => ({ moves, shape: circle(at, radius, 6), from: z[0], to: z[1], color })
  const along = (moves: string, u: Vec2, section: Lying['section'], color: string): Lying => ({ moves, u, section, color })
  const round = (moves: string, u: Vec2, radius: number, color: string, bore = 0, at: Vec2 = [0, AXIS]): Lying => ({ moves, u, section: { at, radius, bore }, color })

  /** Where the water comes in and where it goes to the boiler, and the bolts that hold the two halves of the casing together. */
  const [suction, outlet] = [c + 9, d - 9]
  const [flange, rise] = [AXIS + 37, AXIS + 62]
  const bolts = [c + 3, (c + d) / 2 - 1, d - 3].map((u): Vec2 => [u, -SHELL - 3]).concat([(d + e) / 2 - 7, e - 4].map((u): Vec2 => [u, -big - 3]))
  /** The middle of the gauge, across and up, and its radius. */
  const [dial, face]: [Vec2, number] = [[(d + e) / 2 + 8, AXIS + 51], 14]

  const pipe = (moves: string, u: number, radius: number, z: Vec2, color: string): Piece => ({ moves, shape: { at: [u, 0], radius }, from: z[0], to: z[1], holes: [{ at: [u, 0], radius: u === suction ? INTO : OUT }], color })
  const pieces: Piece[] = [
    solid('base', [a - 50, f + 7], [-32, 32], [0, 6], IRON),
    solid('base', [c + 1, c + 13], [-20, 20], [6, AXIS - SHELL + 3], EDGE), solid('base', [e - 15, e - 3], [-20, 20], [6, AXIS - big + 3], EDGE),
    solid('motor', [a - 46, a - 28], [-19, 19], [6, AXIS - 18], DARK),
    pipe('cap', suction, 8, [AXIS + SHELL - 2, flange], CASE), pipe('cap', suction, 11.5, [flange, flange + 3], EDGE),
    pipe('cap', outlet, 6.5, [AXIS + SHELL - 2, flange], CASE), pipe('cap', outlet, 10, [flange, flange + 3], EDGE),
    rod('cap', [c + 24, 13], 2.4, [AXIS + 20, AXIS + 36], BRASS), rod('cap', [e - 5, 13], 2.4, [AXIS + 22, AXIS + 36], BRASS),
    pipe('pipes', suction, 11.5, [flange + 3, flange + 6], STEEL), pipe('pipes', suction, 8, [flange + 6, rise], STEEL),
    pipe('pipes', outlet, 10, [flange + 3, flange + 6], STEEL), pipe('pipes', outlet, 6.5, [flange + 6, rise], STEEL),
    ...bolts.map((at, i): Piece => nut(`nut${i}`, at, 2.4, [AXIS + 3.5, AXIS + 7], STEEL)),
  ]
  const lying: Lying[] = [
    along('base', [a + 5, b - 2], pedestal(journal, 15), BRASS), along('base', [e + 7, f], pedestal(journal, 15), BRASS),
    along('caps', [a + 5, b - 2], lid(journal, 15), BRASS), along('caps', [e + 7, f], lid(journal, 15), BRASS), round('caps', [f, f + 3], journal + 4, BUSH),
    along('base', [c - 5, c - 1], halfRing(-1, hub + 1.5, SHELL), CASE), along('base', [c - 1, d - 1], halfRing(-1, ROOM, SHELL), CASE),
    along('base', [d - 1, e + 1], halfRing(-1, bush, big), CASE), along('base', [e + 1, e + 4.5], halfRing(-1, journal + 2, big), CASE),
    along('cap', [c - 5, c - 1], halfRing(1, hub + 1.5, SHELL), CASE), 
    ...([[c - 1, suction - INTO], [suction + INTO, outlet - OUT], [outlet + OUT, d - 1]] as const).map((u) => along('cap', u, halfRing(1, ROOM, SHELL), CASE)),
    ...([[suction, INTO], [outlet, OUT]] as const).flatMap(([u, wide]) => openRing(ROOM, SHELL, wide).map((side) => along('cap', [u - wide, u + wide], side, CASE))),
    along('cap', [d - 1, e + 1], halfRing(1, bush, big), CASE), along('cap', [e + 1, e + 4.5], halfRing(1, journal + 2, big), CASE),
    // The water that gets past the drum goes back to where it came in.
    round('cap', [c + 21.6, e - 2.6], 2.4, BRASS, 0, [13, AXIS + 36]),
    ...Array.from({ length: STAGES }, (_, i): Lying[] => {
      const at = d - 1.5 - 17 * i
      return [round('wheels', [at - 14, at], hub + 3, BRONZE, hub), round('wheels', [at - 11, at - 8.5], WHEEL, BRONZE, hub + 3), round('wheels', [at - 5, at - 2.5], WHEEL, BRONZE, hub + 3), round('wheels', [at - 8.5, at - 5], WHEEL - 3, DARK, hub + 3)]
    }).flat(),
    round('gland', [ring - 4, c - 5], held + 5, STEEL, held), round('gland', [c - 7.5, c - 5], held + 9, STEEL, held + 5),
    round('bushing', [d + 1.5, e - 0.5], bush, BUSH, sleeve),
    round('motor', [a - 50, a - 26], 23, MOTOR), round('motor', [a - 26, a - 22], 14, MOTOR),
    round('drive', [a - 22, a - 19], 5, PALE), round('drive', [a - 19, a - 10], 16, STEEL), round('hub', [a - 9, a + 3], journal + 3, STEEL, journal), round('hub', [a - 9, a - 4], 16, STEEL, journal + 3),
    ...[0, 1, 2, 3, 4].map((i): Lying => { const at = 0.4 + (i * 2 * Math.PI) / 5; return round('bolts', [a - 21, a - 2], 1.7, INK, 0, [12.8 * Math.sin(at), AXIS + 12.8 * Math.cos(at)]) }),
    round('pipes', [outlet, dial[0]], 2.2, BRASS, 0, [9, dial[1]]),
  ]

  const facing = (moves: string, [u, z]: Vec2, radius: number, v: number, color: string): Flat => ({ moves, outline: circle([u, z], radius, 48), v, color })
  /** A mark on the gauge, or its needle: from so far out to so far out, at this angle clockwise from straight up. */
  const ray = (moves: string, angle: number, [from, to]: Vec2, wide: number, v: number, color: string): Flat => {
    const [s, k] = [Math.sin(angle), Math.cos(angle)]
    const at = (r: number, w: number): Vec2 => [dial[0] + r * s + w * k, dial[1] + r * k - w * s]
    return { moves, outline: hull([at(from, -wide), at(from, wide), at(to, wide), at(to, -wide)]), v, color }
  }
  const flats: Flat[] = [
    facing('pipes', dial, face, 6, BRASS), facing('pipes', dial, face - 2.4, 5, WHITE),
    ...Array.from({ length: 6 }, (_, i) => ray('pipes', REST + (REACH * i) / 5, [face - 6, face - 3.2], i === 4 ? 1.2 : 0.5, 4, i === 4 ? RED : INK)),
    ray('needle', REST, [-3, face - 5], 0.8, 3, INK), facing('needle', dial, 2.2, 2, BRASS),
    ...Array.from({ length: PUFFS }, (_, i) => facing(`steam${i}`, [ring - 6, AXIS + 18], 5 + 1.4 * (i % 4), 20 + i, STEAM)),
    ...[0, 1, 2].map((i) => facing(`drop${i}`, [ring - 5.5 + 2 * i, AXIS - held - 6], 1.5, 1 + i, DROP)),
    ...Array.from({ length: PUFFS }, (_, i) => facing(`smoke${i}`, [e + 6, AXIS + 16], 4.5 + 1.2 * (i % 4), 30 + i, SMOKE)),
    // Short streaks that fly out where the drum touches its bushing.
    ...Array.from({ length: SPARKS }, (_, i): Flat => { const lean = 0.25 + 0.2 * i; const [s, k] = [Math.sin(lean), Math.cos(lean)]; return { moves: `spark${i % 2}`, outline: hull([[e + 5 + 7 * s, AXIS + 12 + 7 * k], ...circle([e + 5 + (15 + 5 * (i % 3)) * s, AXIS + 12 + (15 + 5 * (i % 3)) * k], 1, 8)]), v: 12 + i, color: SPARK } }),
  ]

  const moves = ({ start, run, fate, lift = 0 }: Now): Moves => {
    const [leaks, rubs] = [fate === 'leaks' || fate === 'wrecks', fate === 'rubs' || fate === 'wrecks']
    const bad = leaks || rubs
    const stops = bad ? STOPS : 0.96
    /** How far it has turned, as a share: it speeds up, runs at one speed, and slows down again. */
    const [up, down] = [0.18, bad ? 0.3 : 0.12]
    const far = (t: number) => (t <= 0 ? 0 : t < up ? t ** 2 / (2 * up) : t < stops - down ? t - up / 2 : t < stops ? stops - (up + down) / 2 - (stops - t) ** 2 / (2 * down) : stops - (up + down) / 2)
    const turn = 2 * Math.PI * TURNS * (far(run) / far(1))
    const ease = (t: number) => t * t * (3 - 2 * t)
    const loses = bad ? 0.35 * ease(between(run, FAILS, FAILS + 0.12)) + 0.65 * ease(between(run, 0.6, STOPS)) : ease(between(run, EMPTY, 1))
    const full = ease(between(run, 0.04, FULL)) * (1 - loses)
    const shiver = full < 0.2 ? 0 : (rubs && run > FAILS ? 0.05 : 0.008) * Math.sin(2 * Math.PI * 40 * run)
    const gone: Placement = { gone: true }
    const wrong = run > FAILS && run < 0.985
    /** One cloud after the other, each rising and drifting away from where it came out. */
    const cloud = (i: number, way: number, rises: number): Placement => {
      const p = 9 * run + i / PUFFS
      const age = p - Math.floor(p)
      const strong = between(run, FAILS + 0.05 * age, FAILS + 0.1) * (1 - between(run, 0.9, 0.98))
      return !wrong || strong < 0.3 || p - age < 9 * FAILS ? gone : { shift: [way * age * (0.6 + 0.4 * strong) + 9 * age * Math.sin(2.4 * i), 0, rises * age * strong] }
    }
    const drop = (i: number): Placement => { const p = 11 * run + i / 3; const age = p - Math.floor(p); return !wrong || !leaks ? gone : { shift: [0, 0, -(AXIS - held - 14) * age * age] } }
    const carried: Placement = { shift: [0, 0, lift] }
    const lowers = (from: number, to: number, high: number): Placement => { const on = 1 - (1 - between(start, from, to)) ** 3; return { shift: [0, 0, high * (1 - on)], gone: start < from + 1e-3 } }
    const screwed = (i: number): Placement => { const s = between(start, 0.5 + 0.06 * i, 0.76 + 0.06 * i); return { shift: [0, 0, 40 * (1 - s)], turn: -4 * Math.PI * (1 - s), gone: s < 0.01 } }
    const joins = between(start, 0.62, 0.95)
    return {
      turn,
      groups: {
        wheels: carried, gland: carried, bushing: carried, hub: { ...carried, spin: turn }, drive: { spin: turn },
        bolts: { shift: [-24 * (1 - joins), 0, 0], spin: turn, gone: start < 0.62 },
        caps: lowers(0.05, 0.45, 50), cap: lowers(0.12, 0.6, 70), pipes: lowers(0.5, 0.9, 40), needle: { ...lowers(0.5, 0.9, 40), roll: -REACH * 0.8 * (full + shiver) },
        ...Object.fromEntries(bolts.map((_, i) => [`nut${i}`, screwed(i)])),
        ...Object.fromEntries(Array.from({ length: PUFFS }, (_, i) => [`steam${i}`, leaks ? cloud(i, -26, 46) : gone])),
        ...Object.fromEntries(Array.from({ length: PUFFS }, (_, i) => [`smoke${i}`, rubs ? cloud(i, 8, 52) : gone])),
        ...Object.fromEntries([0, 1, 2].map((i) => [`drop${i}`, drop(i)])),
        ...Object.fromEntries([0, 1].map((i) => [`spark${i}`, rubs && wrong && run < STOPS && Math.floor((run - FAILS) * 60) % 2 === i ? {} : gone])),
      },
      ...(rubs && { bangs: [{ at: [e + 6, 0, AXIS + 18] as const, hard: run < FAILS ? 0 : blow(run, FAILS, 0.1) }] }),
    }
  }

  return {
    name: 'pump', pieces, lying, flats, about: Object.fromEntries(bolts.map((at, i) => [`nut${i}`, at])), hinges: { needle: dial },
    holds: { foot: AXIS, low: AXIS, waits: 34, long: LONG }, room: { wide: LONG + 86, deep: 34 }, fromLeft: ['wheels', 'gland', 'hub', 'drive', 'motor', 'bolts'], runs: 'after', moves,
    runsIn: {
      [seal.feature]: { touch: 'lip', opening: held, called: 'lip of the seal', color: LIP, fault: 'leaks' },
      [drum.feature]: { touch: 'sleeve', opening: sleeve, called: 'bushing', color: BUSH, fault: 'rubs' },
    },
    says: {
      works: { title: 'The boiler gets its water', line: 'The needle stands on the mark. The seal is dry, and the drum turns without a sound.' },
      leaks: { title: 'The seal leaks', line: 'The lip can’t follow the shaft. Hot water blows out past it as steam, and the pump trips.' },
      rubs: { title: 'The drum rubs', line: 'The water pushes the drum against its bushing. It grinds and smokes, and the pump trips.' },
      wrecks: { title: 'It leaks, and it rubs', line: 'Steam blows out past the seal, the drum grinds in its bushing, and the pump trips.' },
    },
    sheet: {
      about: 'the pump with the shaft in it, cut open along the shaft',
      front: { u: [a - 30, f + 8], z: [0, rise] },
      also: [round('lip', [ring - 1.3, ring + 1.3], held, LIP, seat)],
      mine: ends.slice(1).map((to, i) => { const r = [journal, seat, hub, thrust, journal][i] as number; return { u: [ends[i] as number, to] as Vec2, z: [AXIS - r, AXIS + r] as Vec2 } }),
      names: [
        { text: 'Motor', at: [a - 14, AXIS + 9] }, { text: 'Seal', at: [ring, AXIS + held - 1] }, { text: 'Water in', at: [suction - 6.5, AXIS + 48] },
        { text: 'To boiler', at: [outlet + 5, AXIS + 52] }, { text: 'Bushing', at: [e - 6, AXIS + bush - 1.5] }, { text: 'Drum', at: [e - 10, AXIS + 4], mine: true }, { text: 'Bearing', at: [f - 6, AXIS - 18] },
      ],
      notes: [
        `The lip of the seal runs on one narrow ring of the shaft. It can follow a surface that moves ${seal.limit}.`,
        `Water flows through the gap around the drum. If the gap changes by more than ${drum.limit} anywhere along the drum, the water pushes it against the bushing.`,
      ],
    },
  }
}
