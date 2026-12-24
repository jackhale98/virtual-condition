import type { Vec2 } from '../../engine'
import { between, blow, box, circle, hull, type Kit, type Moves, type Now, type Piece } from './kit'

/** Half of the disc's outside, how thick it may be for the caliper, and how far its thickness may change before the driver feels it. */
export type BrakeFit = { radius: number; from: number; to: number; even: number }

const [RED, DARK, STEEL, LINING, HOSE] = ['#c2452f', '#5d6a63', '#a9b3ae', '#8a7a68', '#2f2a28']
/** How high the hub holds the disc, how high it stands on through the middle of it, and how thick a pad is. */
const [HUB, NECK, PAD] = [46, 9, 8]
/** Halfway across the pads, as a share of the radius of the disc. */
const GRIP = 0.8
/** How far the pads stand off the disc while the pedal is up, and how far beside the disc the caliper waits. */
const [OFF, BESIDE] = [0.7, 14]

/** The hub, caliper and pedal of a small racing car, around a disc that lies flat. */
export function discBrakeKit({ radius, from, to, even }: BrakeFit): Kit {
  const thick = (from + to) / 2
  const [low, high] = [HUB, HUB + thick]
  const pads: Vec2 = [-GRIP * radius - 15, -GRIP * radius + 15]
  const [back, front] = [-radius - 30, pads[1] + 2]
  const caliper = (shape: Piece['shape'], z0: number, z1: number, color = RED): Piece => ({ moves: 'caliper', shape, from: z0, to: z1, color })
  const bolts = [0, 1, 2, 3].map((i): Vec2 => { const a = ((2 * i + 1) * Math.PI) / 4; return [0.43 * radius * Math.cos(a), 0.43 * radius * Math.sin(a)] })
  const pieces: Piece[] = [
    { moves: 'hub', shape: { at: [0, 0], radius: 0.36 * radius }, from: 0, to: HUB - 12, color: STEEL },
    { moves: 'hub', shape: { at: [0, 0], radius: 0.54 * radius }, from: HUB - 12, to: HUB, color: STEEL },
    { moves: 'hub', shape: { at: [0, 0], radius: 0.3 * radius }, from: HUB, to: HUB + thick + NECK, color: STEEL },
    ...bolts.map((at): Piece => ({ moves: 'bolts', shape: { at, radius: 5 }, from: high, to: high + 5, color: DARK })),
    caliper(box([back, -radius - 8], [-27, 27]), low - 30, high + 28),
    caliper(box([-radius - 8, front], [-24, 24]), low - 30, low - 16), caliper(box([-radius - 8, front], [-24, 24]), high + 16, high + 28),
    caliper(box([back + 4, -radius + 4], [-14, 14]), 0, low - 30, DARK),
    ...([['lower', low - PAD, low - 18], ['upper', high, high + 21]] as const).flatMap(([moves, pad, arm]): Piece[] => [
      { moves, shape: box(pads, [-21, 21]), from: pad, to: pad + PAD, color: LINING },
      { moves, shape: { at: [(pads[0] + pads[1]) / 2, 0], radius: 10 }, from: moves === 'upper' ? pad + PAD : arm, to: moves === 'upper' ? arm : pad, color: STEEL },
    ]),
    { moves: 'floor', shape: box([back + 2, back + 40], [-86, -56]), from: 0, to: 4, color: DARK },
    { moves: 'floor', shape: box([back + 8, back + 14], [-56, -20]), from: 0, to: 4, color: HOSE },
    { moves: 'pedal', shape: hull([...circle([back + 12, -71], 4, 16), ...circle([back + 32, -71], 4, 16)]), from: 24, to: 30, color: DARK },
    { moves: 'pedal', shape: { at: [back + 14, -71], radius: 3 }, from: 4, to: 24, color: STEEL },
  ]

  const rim = pads[1] + radius
  const moves = ({ start, run, fate, face, drawn = (size) => size }: Now): Moves => {
    const tight = fate === 'tight'
    // It waits beside the disc, and slides over it from the left. Where the disc is too thick, the pads run into the rim.
    const parked = rim + BESIDE
    const push = blow(start, 0.7, 0.16) + blow(start, 0.88, 0.12)
    const at = tight && start > 0 ? -rim - BESIDE * (1 - between(start, 0, 0.45)) - 5 * push : -parked * (1 - start)
    const pressed = tight ? 0 : Math.min(between(run, 0.02, 0.12), 1 - between(run, 0.94, 1))
    const turn = tight ? 0 : between(run, 0.14, 0.92) * 6 * Math.PI
    const round = Array.from({ length: 24 }, (_, i) => face?.((i / 12) * Math.PI) ?? drawn(thick))
    const now = face?.(turn) ?? drawn(thick)
    const [least, most] = [Math.min(...round), Math.max(...round)]
    // How far apart the pads are: open for the thickest disc they take, closed on the disc, or as far as they ever close.
    const open = tight ? drawn(to) : Math.max(drawn(to), most) + 2 * OFF
    const closed = fate === 'loose' ? drawn(from) : now
    const [under, over] = [tight ? 0 : OFF * (1 - pressed), open - (tight ? 0 : OFF) + (closed - open + OFF) * pressed]
    const kick = fate === 'shakes' ? now - least : 0
    const slid = [at, 0, 0] as const
    return {
      groups: {
        caliper: { shift: slid }, lower: { shift: [at, 0, -under] }, upper: { shift: [at, 0, over - thick] },
        pedal: { shift: [0, 0, -(fate === 'loose' ? 19 : 11) * pressed + Math.min(9, 1.5 * kick) * pressed] },
      },
      bangs: tight ? [0.7, 0.88].map((k) => ({ at: [-radius - 2, -12, high + 6] as const, hard: blow(start, k, 0.12) }))
        : fate === 'shakes' ? [0, 1, 2].map((i) => ({ at: [back + 22, -71, 34] as const, hard: 0.9 * blow(turn / (6 * Math.PI), 0.04 + i / 3, 0.12) })) : [],
      turn,
    }
  }

  return {
    name: 'brake', pieces, holds: { foot: HUB, low: HUB, waits: 24, long: thick }, room: { wide: 262, deep: 100 }, fromLeft: ['caliper', 'lower', 'upper', 'floor', 'pedal'], spins: ['hub', 'bolts'], reach: (to - from) / 2, runs: 'after', moves,
    says: {
      works: { title: 'The pedal stays steady', line: 'The disc turns between the pads, and the pedal stays still under the foot.' },
      shakes: { title: 'The pedal kicks back', line: 'Each time the thick side comes round it pushes the pads apart, and the pedal kicks.' },
      tight: { title: 'The caliper will not go on', line: 'The pads are as far apart as they go, and the disc does not fit between them.' },
      loose: { title: 'The pedal goes to the floor', line: 'The pads have closed as far as they go, and they do not reach the disc.' },
    },
    sheet: {
      about: 'a disc on its hub, between the two pads of a brake, cut open through the middle',
      front: { u: [back - 4, radius + 6], z: [-2, high + 32] },
      mine: [{ u: [-radius, -0.3 * radius], z: [low, high] }, { u: [0.3 * radius, radius], z: [low, high] }],
      names: [
        { text: 'Caliper', at: [back + 8, high + 22] }, { text: 'Pads', at: [pads[1] - 4, high + 5] }, { text: 'Hub', at: [0, high + 4] }, { text: 'Disc', at: [radius - 6, high - 2], mine: true },
      ],
      notes: [
        `The caliper takes a disc that is ${from} to ${to} thick, everywhere.`,
        `Where the thickness changes by more than ${even}, it pushes the pads apart and the pedal kicks back.`,
        'The disc is bolted flat against the hub.',
      ],
    },
  }
}
