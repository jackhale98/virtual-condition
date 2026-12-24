import type { Vec2 } from '../../engine'
import { blow, box, type Kit, type Moves, type Now, type Piece } from './kit'

export type RodDrop = { tube: number; length: number }

const [GLOWS, SPENT, PLATE, DARK, PAINT, ALARM, IDLE] = ['#a5f7d2', '#4d6a68', '#a9b3ae', '#5d6a63', '#e4dcc4', '#ff5a3c', '#7d3a30']

/** How high the foot of the rod stands once it is in, and how far above its tube it waits. */
const [TUBE_AT, WAITS] = [8, 14]
/** A longer rod is drawn only this many times as long as it is thick, or it would be too thin to see. */
const STOUT = 5.4

const mix = (from: string, to: string, share: number) => {
  const part = (color: string, i: number) => parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16)
  return `#${[0, 1, 2].map((i) => Math.round(part(from, i) + (part(to, i) - part(from, i)) * share).toString(16).padStart(2, '0')).join('')}`
}

/** A few of the fuel rods in the core of a reactor, around the tube that a control rod drops into, and the magnet that holds the rod up. */
export function reactorKit({ tube, length }: RodDrop): Kit {
  const shown = Math.min(length, Math.round(STOUT * tube))
  const top = TUBE_AT + shown
  const held = top + WAITS + shown
  const [pitch, thick] = [21, 5.6]
  const places = [0, 1, 2].flatMap((row) => [-2, -1, 0, 1, 2].map((i): Vec2 => [i * pitch, row * pitch])).filter(([u, v]) => u || v)
  const wide = 2 * pitch + 11
  const post: Vec2 = [66, 52]
  const long = Math.hypot(...post)
  const [x, y] = [(-post[1] / long) * 4, (post[0] / long) * 4]
  const pieces: Piece[] = [
    { moves: 'core', shape: box([-wide, wide], [-13, 2 * pitch + 11]), from: 0, to: TUBE_AT, color: PLATE },
    ...places.map((at): Piece => ({ moves: 'fuel', shape: { at, radius: thick }, from: TUBE_AT, to: top - 6, color: GLOWS })),
    // The grids hold the fuel rods apart. They run between the rows, so the tube stays in sight.
    ...[0.32, 0.72].flatMap((k) => [0.5, 1.5].map((row): Piece => ({ moves: 'core', shape: box([-wide + 4, wide - 4], [row * pitch - 2, row * pitch + 2]), from: TUBE_AT + k * shown - 4, to: TUBE_AT + k * shown + 4, color: PLATE }))),
    { moves: 'crane', shape: { at: [0, 0], radius: 12 }, from: held, to: held + 15, color: ALARM },
    { moves: 'crane', shape: [[-x, -y], [post[0] - x, post[1] - y], [post[0] + x, post[1] + y], [x, y]], from: held + 15, to: held + 22, color: DARK },
    { moves: 'crane', shape: { at: post, radius: 5 }, from: 0, to: held + 22, color: DARK },
    { moves: 'desk', shape: box([-98, -58], [-34, 0]), from: 0, to: 22, color: PAINT },
    { moves: 'button', shape: { at: [-86, -17], radius: 8 }, from: 22, to: 28, color: ALARM },
    { moves: 'lamp', shape: { at: [-67, -17], radius: 5 }, from: 22, to: 31, color: IDLE },
  ]
  const moves = ({ start, run, fate }: Now): Moves => {
    const pressed = Math.min(1, 4 * Math.min(start, 1 - start))
    const stuck = fate === 'tight'
    // The lamp flashes for as long as the core runs on.
    const flash = stuck && run > 0 && Math.sin(run * 8 * Math.PI) >= 0
    return {
      groups: {
        button: { shift: [0, 0, -4 * Math.max(0, pressed)] },
        fuel: { color: stuck ? GLOWS : mix(GLOWS, SPENT, run) },
        lamp: { color: flash ? ALARM : IDLE },
      },
      ...(stuck && { bangs: [0, 0.25, 0.5, 0.75].map((at) => ({ at: [-67, -17, 33] as const, hard: 0.6 * blow(run, at + 1e-6, 0.12) })) }),
    }
  }

  const half = tube / 2
  return {
    name: 'reactor', pieces, holds: { foot: TUBE_AT, low: TUBE_AT, waits: WAITS, long: shown, wall: 3 }, room: { wide: 200, deep: 48 }, fromLeft: [], runs: 'entering', moves,
    says: {
      works: { title: 'The reactor shuts down', line: 'The magnet lets go. The rod drops all the way in, and the core goes dark.' },
      tight: { title: 'The reactor keeps running', line: 'The magnet lets go, and the rod sticks in its tube.' },
    },
    sheet: {
      about: 'a control rod held above its guide tube, between the fuel rods of a reactor',
      front: { u: [-wide - 4, wide + 4], z: [-4, held + 26] },
      also: [{ moves: 'tube', shape: { at: [0, 0], radius: half + 3 }, from: TUBE_AT, to: top, holes: [{ at: [0, 0], radius: half }], color: PLATE }],
      mine: [{ u: [-half + 0.6, half - 0.6], z: [top + WAITS, held] }],
      names: [
        { text: 'Magnet, lets go in an emergency', at: [8, held + 9] }, { text: 'Control rod', at: [half - 2, top + WAITS + 0.62 * shown], mine: true },
        { text: `Guide tube, ⌀${tube} inside and ${length} long`, at: [half + 1.5, top - 3] }, { text: 'Fuel rods', at: [pitch * 2, TUBE_AT + 0.5 * shown] },
      ],
      ...(shown < length && { breaks: [{ z: TUBE_AT + 0.2 * shown, u: [-wide + 3, wide - 3] as const }, { z: top + WAITS + 0.3 * shown, u: [-half - 3, half + 3] as const }] }),
      notes: ['Nothing pushes the rod. It has to fall all the way in by its own weight.', 'If it sticks, the reactor keeps running.'],
    },
  }
}
