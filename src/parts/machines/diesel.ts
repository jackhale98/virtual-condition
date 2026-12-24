import type { Vec2 } from '../../engine'
import { between, blow, box, circle, hull, type Flat, type Kit, type Moves, type Now, type Piece, type Placement } from './kit'

export type DieselFit = {
  /** The rail: its radius and how long it is, the diameter of its bore, and where its feet and outlets are, from the end where the fuel comes in. */
  rail: { radius: number; long: number; bore: number; feet: { at: readonly number[]; long: number; wide: number; down: number; thick: number; hole: number }; outlets: { at: readonly number[]; size: number; up: number; hole: number } }
  /** The thinnest wall that holds. */
  wall: number
  /** In bar. */
  pressure: number
}

const [IRON, DARK, STEEL, PALE, PUMP, BRASS, INK, RED, SMOKE, FUEL, SPRAY, WHITE] =
  ['#7f8f80', '#5b6a5e', '#8f9a95', '#c9ced0', '#b26a3c', '#d8ab4e', '#33261f', '#b3261e', '#cfc6b6', '#d98f1f', '#f3c65a', '#f7f0e0']
/** How high the feet of the rail stand. */
const DECK = 38
/** How long one cylinder after the other fires, and the order they do that in. */
const [ROUNDS, ORDER] = [9, [0, 2, 3, 1]] as const
/** While it runs, everything is up to pressure between these two moments. A rail that is too thin gives way at the third. */
const [FULL, EMPTY, GIVES] = [0.3, 0.9, 0.42] as const
/** Where the needle points without pressure and at the pressure that the rail has to hold. Clockwise, in radians. */
const [REST, REACH] = [(-3 / 4) * Math.PI, 1.25 * Math.PI]
const PUFFS = 5

/** A diesel engine whose injectors are fed from one rail. The pump at its left end keeps that under pressure, and the gauge on it shows how much. */
export function dieselKit({ rail: { radius, long, bore, feet, outlets }, wall, pressure }: DieselFit): Kit {
  const half = long / 2
  const axis = DECK + feet.down
  const top = axis + outlets.up
  const on = (at: number) => at - half
  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const rod = (moves: string, at: Vec2, r: number, z: Vec2, color: string): Piece => ({ moves, shape: { at, radius: r }, from: z[0], to: z[1], color })
  const nut = (moves: string, at: Vec2, r: number, z: Vec2, color: string): Piece => ({ moves, shape: circle(at, r, 6), from: z[0], to: z[1], color })
  const [behind, pump, stack] = [35, -half - 27, half + 20]
  /** The middle of the gauge, across and up, and its radius. */
  const [dial, face]: [Vec2, number] = [[pump, 107], 21]

  const bolts = feet.at.flatMap((at) => [-1, 1].map((way): Vec2 => [on(at), way * (feet.wide / 2 - feet.hole / 2 - 2)]))
  const pieces: Piece[] = [
    solid('engine', [-half - 6, half + 6], [-36, 48], [5, DECK - 8], IRON), solid('engine', [-half - 10, half + 10], [-40, 52], [DECK - 8, DECK], DARK), solid('engine', [-half + 6, half - 6], [-30, 42], [0, 5], DARK),
    // The rockers stand in the open along the front of it.
    ...outlets.at.flatMap((at, i): Piece[] => [rod(`rocker${i}`, [on(at), -32], 2.6, [DECK - 6, DECK + 9], STEEL), rod(`rocker${i}`, [on(at), -32], 5.6, [DECK + 9, DECK + 14], BRASS)]),
    ...outlets.at.flatMap((at, i): Piece[] => [rod(`injector${i}`, [on(at), behind], 6.4, [DECK, top - 16], STEEL), rod(`injector${i}`, [on(at), behind], 4, [top - 16, top - 4], BRASS)]),
    // From each outlet a pipe goes up, back and down into its injector.
    ...outlets.at.flatMap((at): Piece[] => [
      nut('pipes', [on(at), 0], outlets.size / 2 + 1.6, [top - 4, top + 2.5], BRASS), rod('pipes', [on(at), 0], 2.6, [top + 2.5, top + 10], PALE),
      solid('pipes', [on(at) - 2.3, on(at) + 2.3], [0, behind], [top + 5.6, top + 10], PALE), rod('pipes', [on(at), behind], 2.6, [top - 4, top + 10], PALE),
    ]),
    ...bolts.flatMap((at, i): Piece[] => [nut(`bolt${i}`, at, feet.hole / 2 + 2.6, [DECK + feet.thick, DECK + feet.thick + 5], DARK), rod(`bolt${i}`, at, feet.hole / 2 - 1, [DECK - 5, DECK + feet.thick], STEEL)]),
    solid('pump', [pump - 13, pump + 13], [-15, 15], [0, 72], PUMP), solid('pump', [pump - 17, pump + 17], [-19, 19], [0, 5], DARK), rod('pump', [pump, 0], 5, [72, dial[1] - face + 2], BRASS),
    solid('feed', [pump + 13, -half - 6], [-3.4, 3.4], [axis - 3.4, axis + 3.4], PALE), solid('feed', [-half - 6, -half], [-7, 7], [axis - 7, axis + 7], BRASS),
    solid('plug', [half, half + 6], [-7, 7], [axis - 7, axis + 7], BRASS),
    // A split along the top of the far end, where the wall is thinnest.
    ...[[0, 9, -0.9, 0.7], [8, 17, -0.2, 1.4], [16, 24, -1.3, 0.3]].map(([a = 0, b = 0, c = 0, d = 0]) => solid('split', [half - 27 + a, half - 27 + b], [c, d], [axis + radius - 1, axis + radius + 0.35], INK)),
    rod('engine', [stack, 34], 5.5, [16, 92], DARK), solid('engine', [half + 6, stack], [30, 38], [16, 24], DARK),
  ]

  const facing = (moves: string, [u, z]: Vec2, r: number, v: number, color: string): Flat => ({ moves, outline: circle([u, z], r, 56), v, color })
  /** A mark on the gauge, or its needle: from so far out to so far out, at this angle clockwise from straight up. */
  const ray = (moves: string, angle: number, [from, to]: Vec2, wide: number, v: number, color: string): Flat => {
    const [s, c] = [Math.sin(angle), Math.cos(angle)]
    const at = (r: number, w: number): Vec2 => [dial[0] + r * s + w * c, dial[1] + r * c - w * s]
    return { moves, outline: hull([at(from, -wide), at(from, wide), at(to, wide), at(to, -wide)]), v, color }
  }
  const [breaks, up]: [number, number] = [half - 15, axis + radius - 2]
  /** One streak of fuel, wider the further it is out, and the drops that fly ahead of it. */
  const jet = (moves: string, lean: number, far: number, v: number, color: string): Flat[] => {
    const at = (r: number, off = 0): Vec2 => [breaks + r * Math.sin(lean + off), up + r * Math.cos(lean + off)]
    return [
      { moves, outline: hull([at(0), ...circle(at(far), far * 0.055, 20)]), v, color },
      ...([[1.17, 0.03, 1.9], [1.33, -0.05, 1.4], [1.5, 0.06, 1]] as const).map(([out, off, r]) => facing(moves, at(far * out, off), r, v, color)),
    ]
  }
  const flats: Flat[] = [
    facing('pump', dial, face, 6, BRASS), facing('pump', dial, face - 3, 5, WHITE),
    ...Array.from({ length: 6 }, (_, i) => ray('pump', REST + (REACH * i) / 5, [face - 7, face - 4], i === 5 ? 1.3 : 0.6, 4, i === 5 ? RED : INK)),
    ray('needle', REST, [-4, face - 6], 0.9, 3, INK), facing('needle', dial, 2.6, 2, BRASS),
    // Two pictures of the same jet, one after the other, so that it spurts.
    ...[[-1.05, 24], [-0.62, 38], [-0.2, 47], [0.24, 44], [0.7, 40], [1.12, 25]].flatMap(([lean = 0, far = 0], i) => jet('jet0', lean, far, 8 - (i % 2), i % 2 ? SPRAY : FUEL)),
    ...[[-0.85, 32], [-0.4, 41], [0.02, 50], [0.47, 42], [0.92, 34], [1.3, 20]].flatMap(([lean = 0, far = 0], i) => jet('jet1', lean, far, 8 - (i % 2), i % 2 ? FUEL : SPRAY)),
    // Each a little in front of the last, or two that overlap would fight over the same pixels.
    ...Array.from({ length: PUFFS }, (_, i) => facing(`puff${i}`, [stack, 97], 5.6, 34 + i, SMOKE)),
  ]

  const moves = ({ start, run, fate }: Now): Moves => {
    const leaks = fate === 'leaks'
    const goes = !leaks || run < GIVES
    const climbing = between(run, 0.02, FULL)
    const lost = leaks ? between(run, GIVES, GIVES + 0.14) : between(run, EMPTY, 1)
    const full = climbing * climbing * (3 - 2 * climbing) * (1 - lost * lost * (3 - 2 * lost))
    /** It turns over as soon as there is some pressure, and runs down once there is none. */
    const running = between(run, 0.1, 0.16) * (goes ? 1 - between(run, 0.93, 0.97) : 1 - between(run, GIVES, GIVES + 0.2))
    const turns = ROUNDS * run
    const phase = (i: number) => { const p = turns + 1 - ORDER.indexOf((i % 4) as 0 | 1 | 2 | 3) / ORDER.length; return p - Math.floor(p + 1e-9) }
    const kick = (i: number) => running * blow(phase(i), 0, 0.32)
    const shiver = full > 0.9 && goes ? 0.02 * Math.sin(2 * Math.PI * ROUNDS * 4 * run) : 0
    const spurt = leaks && run > GIVES && run < 0.985 ? 1 - between(run, GIVES + 0.1, 0.96) : 0
    const beat = Math.floor((run - GIVES) * 70) % 2
    const screwed = (i: number): Placement => { const s = between(start, 0.08 * i, 0.08 * i + 0.4); return { shift: [0, 0, 46 * (1 - s)], turn: -4 * Math.PI * (1 - s), gone: start < 0.01 } }
    const settles = between(start, 0.5, 0.9)
    const on = 1 - (1 - settles) ** 3
    const seated: Placement = { shift: [0, 0, 60 * (1 - on)], gone: start < 0.5 }
    return {
      groups: {
        ...Object.fromEntries(bolts.map((_, i) => [`bolt${i}`, screwed(i)])),
        ...Object.fromEntries(outlets.at.map((_, i) => [`rocker${i}`, { shift: [0, 0, -5 * kick(i)] as const }])),
        ...Object.fromEntries(Array.from({ length: PUFFS }, (_, i) => {
          const p = 1.6 * ROUNDS * run + i / PUFFS
          const age = p - Math.floor(p)
          return [`puff${i}`, run <= 0 || run >= 1 || running * (1 - age) < 0.12 ? { gone: true } : { shift: [7 * age * age, 0, 30 * age] as const }]
        })),
        pipes: seated, feed: { shift: [-14 * (1 - on), 0, 0], gone: start < 0.5 }, plug: { shift: [14 * (1 - on), 0, 0], gone: start < 0.5 },
        needle: { roll: -REACH * (full + shiver) },
        split: { gone: !leaks || run < GIVES },
        ...Object.fromEntries([0, 1].map((i) => [`jet${i}`, { gone: spurt < 0.02 || beat !== i, shift: [0, 0, -26 * (1 - spurt)] as const }])),
      },
    }
  }

  const [w, inner] = [feet.wide / 2, bore / 2]
  return {
    name: 'engine', pieces, flats, about: Object.fromEntries(bolts.map((at, i) => [`bolt${i}`, at])), hinges: { needle: dial },
    holds: { foot: DECK, low: DECK, waits: 30, long }, room: { wide: long + 104, deep: 0.47 * 2 * w + 20 }, fromLeft: ['pump', 'needle'], runs: 'after', moves,
    says: {
      works: { title: 'The rail holds', line: `The gauge stands at ${pressure} bar, every injector gets its fuel, and nothing gives.` },
      leaks: { title: 'The rail bursts', line: `Just short of ${pressure} bar the wall splits where it is thinnest, and the engine dies.` },
    },
    sheet: {
      about: 'the engine with the rail on it, cut open along the rail',
      front: { u: [pump - 20, half + 16], z: [0, top + 14] },
      mine: [
        { u: [-half, half], z: [axis + inner, axis + radius] }, { u: [-half, half], z: [axis - radius, axis - inner] },
        ...feet.at.map((at) => ({ u: [on(at) - feet.long / 2, on(at) + feet.long / 2] as Vec2, z: [DECK, axis - radius] as Vec2 })),
        ...outlets.at.flatMap((at) => ([[-outlets.size / 2, -outlets.hole / 2], [outlets.hole / 2, outlets.size / 2]] as const).map(([a, b]) => ({ u: [on(at) + a, on(at) + b] as Vec2, z: [axis + radius, top] as Vec2 }))),
      ],
      names: [
        { text: 'Pump', at: [pump - 9, 30] }, { text: 'Fuel in', at: [-half - 9, axis] },
        { text: 'To an injector', at: [on(outlets.at.at(-1) ?? 0), top + 8] }, { text: 'Rail', at: [half - 3, axis - (radius + inner) / 2], mine: true }, { text: 'Engine', at: [half - 2, 20] },
      ],
      notes: [`The pump keeps the fuel in the rail at ${pressure} bar.`, `Wherever the wall around the bore is thinner than ${wall}, the rail bursts.`],
    },
  }
}
