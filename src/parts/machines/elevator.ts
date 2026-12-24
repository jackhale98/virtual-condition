import type { Vec2 } from '../../engine'
import { between, blow, box, type Kit, type Moves, type Now, type Piece } from './kit'

export type ElevatorFit = {
  /** The pieces of the mount seen from above, with its bore at 0, 0. */
  outlines: readonly (readonly Vec2[])[]
  /** How high the mount is, and what is left of it where it is cut open along its length. */
  high: number
  cut: readonly { u: Vec2; z: Vec2 }[]
  /** The smallest bore, which the laser is as wide as before its sleeve opens. */
  bore: number
  /** How high the mark is above the floor, and how far from the middle of it the beam may land. */
  distance: number
  within: number
}

const [CONCRETE, PLASTER, GLASS, CAR, ROOF, WINDOW, DOOR, SILL, YELLOW, STEEL, BEAM, LAMP, OFF] =
  ['#b9b1a2', '#e9e0cc', '#e6efe9', '#e3a35c', '#8a5a34', '#f6ecc8', '#c9b48a', '#8b8478', '#f0c14b', '#a3aca8', '#2fbf71', '#ffd75e', '#7a7468']
/** How thick the floor is, how far the laser stands out of the mount, and where the shaft is broken off because it is much too long to draw. */
const [FLOOR, OUT] = [10, 20]
const BROKEN: Vec2 = [96, 106]
/** The three floors the elevator stops at: how high the first one is, how far apart they are, and how high the car is. */
const [FIRST, PITCH, HIGH] = [108, 36, 28]
const MARK = FIRST + 2 * PITCH + HIGH + 14
/** The left wall is left out. The sills stand out from the right one. */
const [LEFT, EDGE, RIGHT, FRONT, BACK] = [-66, 90, 98, -46, 54]
/** The car, across the shaft and away from the viewer. The beam goes up in front of it. */
const [WIDE, CAR_FROM, CAR_TO] = [58, 9, 45]
/** How large whatever is off at the mark is drawn, and half of how wide the glass is that the mark is on. */
const [SHOWN, GLASS_HALF] = [0.5, 24]
const ease = (u: number) => u * u * (3 - 2 * u)

/** The foot of an elevator shaft with a laser standing in it, and as much of the top as it takes to see where the beam lands. */
export function elevatorKit({ outlines, high, cut, bore, distance, within }: ElevatorFit): Kit {
  const [low, top] = [FIRST + HIGH, FIRST + 2 * PITCH + HIGH]
  /** How far the car is off once it has gone up this far, as a share of how far the beam is off at the mark. */
  const share = (up: number) => up / (MARK - BROKEN[1])
  /** What is free between the car and a sill. The car uses it up just as it gets to the last floor when the beam is as far off as it may be. */
  const gap = SHOWN * within * share(top - low)
  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const car: Vec2 = [EDGE - gap - WIDE, EDGE - gap]
  const levels = [0, 1, 2].map((i) => FIRST + i * PITCH)
  const walls = (z: Vec2): Piece[] => [solid('shaft', [LEFT, RIGHT], [BACK, BACK + 6], z, PLASTER), solid('shaft', [RIGHT, RIGHT + 6], [FRONT, BACK + 6], z, PLASTER)]
  const pieces: Piece[] = [
    solid('shaft', [LEFT, RIGHT + 6], [FRONT, BACK + 6], [0, FLOOR], CONCRETE),
    ...walls([FLOOR, BROKEN[0]]),
    ...walls([BROKEN[1], MARK + 6]),
    // Two rods hold the upper half up on the bench.
    ...[LEFT + 5, RIGHT - 4].map((u): Piece => ({ moves: 'shaft', shape: { at: [u, BACK + 3], radius: 1.6 }, from: BROKEN[0], to: BROKEN[1], color: STEEL })),
    ...levels.flatMap((level): Piece[] => [
      solid('shaft', [EDGE, RIGHT], [CAR_FROM - 5, CAR_TO + 3], [level - 4, level], SILL),
      solid('shaft', [RIGHT - 1.5, RIGHT], [CAR_FROM, CAR_TO - 2], [level, level + HIGH - 3], DOOR),
    ]),
    ...levels.map((level, i): Piece => solid(`lamp${i}`, [RIGHT - 3, RIGHT], [CAR_FROM - 11, CAR_FROM - 5], [level + 15, level + 21], OFF)),
    solid('car', car, [CAR_FROM, CAR_TO], [FIRST, FIRST + HIGH - 4], CAR),
    solid('car', [car[0] - 1.2, car[1]], [CAR_FROM - 1.2, CAR_TO + 1.2], [FIRST + HIGH - 4, FIRST + HIGH], ROOF),
    solid('car', [car[0] + 9, car[1] - 9], [CAR_FROM - 1, CAR_FROM], [FIRST + 9, FIRST + HIGH - 8], WINDOW),
    // The mark is on frosted glass, so that the spot can be seen from above.
    solid('glass', [-GLASS_HALF, GLASS_HALF], [-GLASS_HALF, GLASS_HALF], [MARK - 3, MARK], GLASS),
    solid('shaft', [-4, 4], [GLASS_HALF, BACK], [MARK - 3, MARK], STEEL),
  ]

  const moves = ({ run, fate, miss = [0, 0] }: Now): Moves => {
    const stuck = fate === 'tight'
    const across = miss[0] * share(top - low)
    // How far up it gets before it has used up the gap. There it is beside a sill and wedges, or it still has to go up to the next one.
    const free = stuck ? Math.min(1, gap / Math.max(across, 1e-9)) * (top - low) : top - low
    const sill = levels.slice(1).find((level) => FIRST + free < level) ?? levels[2] ?? 0
    const rise = Math.max(free, stuck ? sill - 4 - low : 0)
    const there = stuck ? 0.45 : 0.42
    // The one that is stuck backs off a little and tries twice more. The other comes back down.
    const push = stuck && run > there ? -7 * Math.abs(Math.sin(2 * Math.PI * between(run, there, 1))) : 0
    const up = Math.max(0, rise * (ease(between(run, 0, there)) - (stuck ? 0 : ease(between(run, 0.58, 1)))) + push)
    const off = share(up)
    const floor = Math.round(up / PITCH)
    const near = Math.abs(up - floor * PITCH) < 7 && !stuck
    return {
      groups: {
        car: { shift: [miss[0] * off, miss[1] * off, up] },
        ...Object.fromEntries(levels.map((_, i) => [`lamp${i}`, { color: near && i === floor ? LAMP : OFF }])),
      },
      ...(stuck && {
        bangs: [{ at: [EDGE - 1, CAR_FROM - 7, sill - 2] as const, hard: Math.max(...[there, (1 + there) / 2, 1].map((hit) => blow(run, hit - 0.02))) }],
        ...(rise - up < 0.5 && { presses: { u: [EDGE - 1.2, EDGE + 1.6], v: [CAR_FROM - 5.4, CAR_TO + 3.2], z: [sill - 4.6, sill + 0.6] } }),
      }),
    }
  }

  const [head, radius] = [FLOOR + high, bore / 2]
  return {
    name: 'shaft', pieces, holds: { foot: FLOOR, low: 0, waits: 0, long: high }, room: { wide: RIGHT - LEFT + 20, deep: BACK - FRONT }, fromLeft: [], runs: 'after', moves,
    beam: { source: { radius: radius - 2.5, to: head + OUT, color: YELLOW }, broken: BROKEN, mark: MARK, shown: SHOWN, inside: { u: [LEFT, RIGHT], v: [FRONT - 20, BACK] }, ring: within, color: BEAM, rails: { at: [car[0] + 13, car[1] - 13].map((u): Vec2 => [u, CAR_TO + 4]), from: BROKEN[1], to: MARK + 6, level: low, by: share(1) } },
    says: {
      works: { title: 'The elevator reaches the top', line: 'The rails follow the beam, and the car goes up to the last floor, clear of every sill.' },
      tight: { title: 'The elevator gets stuck', line: 'The rails follow the beam, so the car drifts over until it runs into a sill.' },
    },
    sheet: {
      about: 'the elevator shaft with the laser on its floor, cut open along the beam',
      front: { u: [LEFT, RIGHT + 6], z: [0, MARK + 6] },
      also: [
        { moves: 'laser', shape: { at: [0, 0], radius }, from: FLOOR + 3, to: head, color: YELLOW },
        { moves: 'laser', shape: { at: [0, 0], radius: radius - 2.5 }, from: head, to: head + OUT, color: YELLOW },
        { moves: 'beam', shape: { at: [0, 0], radius: 0.7 }, from: head + OUT, to: MARK, color: BEAM },
        // What stands behind the cut, brought forward so that it can be seen.
        ...levels.map((level) => solid('sill', [EDGE, RIGHT], [-1, 1], [level - 4, level], SILL)),
        solid('car', car, [-1, 1], [FIRST, FIRST + HIGH], CAR),
      ],
      mine: cut.map(({ u, z }) => ({ u, z: [FLOOR + z[0], FLOOR + z[1]] as Vec2 })),
      names: [
        { text: `Mark, a ring of ⌀${2 * within}`, at: [-10, MARK - 1.5] }, { text: 'Beam', at: [-0.6, FIRST + PITCH] }, { text: 'Laser', at: [-radius + 4, head + 12] },
        { text: 'Laser mount', at: [Math.min(...outlines.flat().map(([u]) => u)) + 4, FLOOR + 6], mine: true },
        { text: 'Sill', at: [EDGE + 4, FIRST + PITCH - 2] }, { text: 'Car', at: [car[1] - 5, FIRST + 5] },
      ],
      breaks: [{ z: (BROKEN[0] + BROKEN[1]) / 2, u: [LEFT, RIGHT + 6] }],
      notes: [
        `The beam has to land inside the ring, ${distance / 1000} m above the floor.`,
        'The sleeve of the laser opens until it fills the bore. The floor is flat and level.',
        `The rails follow the beam. The car has ${within} to spare at the sills.`,
      ],
    },
  }
}
