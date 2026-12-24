import type { Vec2 } from '../../engine'
import { between, blow, box, circle, hull, type Kit, type Moves, type Now, type Piece, type Place } from './kit'

export type AileronFit = {
  /** The bracket seen from above, with the hole for the pin at 0, 0. Its ledge is on the far side and its spar on the right. */
  outline: readonly Vec2[]
  /** How far its two sides are from the hole, and from there how far along the ledge the first one is straight. */
  ledge: number
  spar: number
  straight: number
  /** How high a bracket is, and what is left of it where it is cut open along its length, from left to right and up from its foot. */
  high: number
  cut: readonly { u: Vec2; z: Vec2 }[]
  /** The size of the pin. */
  pin: number
}

const [PRIMER, CREAM, ORANGE, STEEL, DARK] = ['#aeb274', '#efe5cd', '#e3a35c', '#a3aca8', '#5d6a63']
/** How high the first bracket stands, how far it is from there to the next one, how thick a rib is, and how far a ledge stands out above a bracket. */
const [FIRST, PITCH, RIB, LEDGE] = [26, 58, 8, 5]
/** How far the pin hangs above its place at first, how far away the aileron waits, out of sight, and how far that swings. */
const [ABOVE, AWAY, SWING] = [190, 400, 0.38]
const ease = (u: number) => u * u * (3 - 2 * u)

/** A wing stood on end in its jig, with the near skin off. Three brackets go on its ribs, and an aileron hangs on the pin through them. */
export function aileronKit({ outline, ledge, spar, straight, high, cut, pin }: AileronFit): Kit {
  const feet = [0, 1, 2].map((i) => FIRST + i * PITCH)
  const top = (feet[2] ?? 0) + high
  const near = Math.min(...outline.map((p) => p[1]))
  const lug = -Math.min(...outline.map((p) => p[0]))
  /** Where the ribs start, clear of everything that turns about the pin. */
  const clear = Math.max(lug, ledge) + 9
  const [low, up] = [near - 8, ledge + 21]
  const middle = (low + up) / 2
  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const radius = pin / 2

  const pieces: Piece[] = [
    ...feet.flatMap((foot) => [
      solid('wing', [clear, spar], [near - 4, ledge + 9], [foot - RIB, foot], PRIMER),
      solid('wing', [Math.max(clear, spar - straight) + 4, spar - 10], [ledge, ledge + 8], [foot, foot + high + LEDGE], PRIMER),
    ]),
    solid('wing', [spar, spar + 9], [low, up], [0, top + 12], PRIMER),
    // The front of the wing, and the far skin.
    { moves: 'skin', shape: hull([[spar + 9.1, low - 3], [spar + 9.1, up + 3], ...circle([spar + 40, middle], 0.36 * (up - low), 40)]), from: 0, to: top + 12, color: CREAM },
    { moves: 'skin', shape: [[6, ledge + 13], [spar + 9, up], [spar + 9, up + 3], [6, ledge + 16]], from: 0, to: top + 12, color: CREAM },
    // The aileron, with a lug between each two brackets.
    { moves: 'aileron', shape: hull([...circle([-38, 0], 15, 24), [-128, -1.5], [-128, 1.5]]), from: 6, to: top + 8, color: ORANGE },
    ...feet.slice(1).flatMap((foot): Piece[] => {
      const z: Vec2 = [foot - (PITCH - high) / 2 - 10, foot - (PITCH - high) / 2 + 10]
      return [
        solid('aileron', [-30, -radius - 5], [-10, 10], z, ORANGE),
        { moves: 'aileron', shape: { at: [0, 0], radius: radius + 9 }, from: z[0], to: z[1], holes: [{ at: [0, 0], radius: radius + 4 }], color: ORANGE },
      ]
    }),
    { moves: 'pin', shape: { at: [0, 0], radius }, from: 12, to: top, color: STEEL },
    { moves: 'pin', shape: circle([0, 0], radius + 5.5, 6), from: top, to: top + 7, color: DARK },
  ]

  /** How far the pin is still above its place when its tip comes to rest on one of the brackets, counted from the top. */
  const stopped = (through: number) => (feet[2 - through] ?? 0) + high - 12
  const moves = ({ start, run, fate, line }: Now): Moves => {
    const { at: [u, v], through, deep = 0 } = line ?? { at: [0, 0], through: 1 }
    const stuck = fate === 'tight'
    const down = ease(between(start, 0.5, 1))
    const rest = stuck ? stopped(through) - deep * high : 0
    // Someone lifts it a little and tries again, three times.
    const push = stuck ? 15 * Math.abs(Math.sin(3 * Math.PI * run)) : 0
    const at: Place = [u, v, rest + (ABOVE - rest) * (1 - down) + push]
    const hits = [1 / 3, 2 / 3, 1].map((hit) => blow(run, hit - 0.02))
    return {
      groups: {
        aileron: { shift: [-AWAY * (1 - ease(between(start, 0, 0.5))), 0, 0], gone: start === 0, turn: stuck ? 0 : SWING * Math.sin(4 * Math.PI * ease(run)) },
        pin: { shift: at },
      },
      ...(stuck && { bangs: [{ at: [u, v, rest + 12], hard: Math.max(...hits) }] }),
    }
  }

  return {
    name: 'wing', pieces, holds: { foot: feet[1] ?? 0, low: 0, waits: 0, long: high }, feet, room: { wide: 236, deep: 60 }, fromLeft: [], runs: 'after', moves,
    says: {
      works: { title: 'The aileron swings', line: 'The pin goes down through all three brackets, and the aileron swings on it freely.' },
      tight: { title: 'The pin won’t go in', line: 'The pin stops. Where it is red, there is metal in its way.' },
    },
    sheet: {
      about: 'the wing with three brackets on it, cut open along the pin and seen from above',
      front: { u: [-52, spar + 9], z: [8, top + 9] },
      above: { v: [near - 8, ledge + 14], z: (feet[1] ?? 0) + high, mine: [outline, circle([0, 0], radius + 0.5)] },
      mine: feet.flatMap((foot) => cut.map(({ u, z }) => ({ u, z: [foot + z[0], foot + z[1]] as Vec2 }))),
      names: [
        { text: 'Ledge', at: [spar - 0.45 * straight, ledge + 4], above: true },
        { text: 'Spar', at: [spar + 4.5, near + 14], above: true },
        { text: 'Pin', at: [0, top + 4] }, { text: 'Bracket', at: [0.62 * spar, (feet[2] ?? 0) + high / 2], mine: true },
        { text: 'Rib', at: [0.8 * spar, (feet[1] ?? 0) - RIB / 2] }, { text: 'Aileron', at: [-44, (feet[1] ?? 0) - 24] },
      ],
      notes: [
        'Each bracket lies on its rib, goes back against the ledge, and then slides along it to the spar.',
        'The ribs, the ledges and the spar are in line for all three.',
        `The pin is straight, ⌀${pin}, and goes through all three at once. The holes in the aileron are larger.`,
      ],
    },
  }
}
