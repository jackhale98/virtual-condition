import type { Vec2 } from '../../engine'
import { between, blow, box, type Flat, type Kit, type Lying, type Moves, type Now, type Piece, type Placement } from './kit'

export type ModuleFit = {
  /** The cooling plate: how long, how deep and how thick it is, and how far apart its two holes are. */
  base: { size: Vec2; high: number; holes: number }
  /** An end plate: its outline as it stands at the left end, across and away from the middle of its hole, how high it is, and its hole. */
  plate: { outline: readonly Vec2[]; high: number; hole: number }
  /** A cell on its edge: how thick, how deep and how high it is, and how high its terminals reach. */
  cell: { thick: number; deep: number; high: number; tip: number }
  count: number
  /** How much room may be left over, and by how much one cell is thicker than another as they come off the line. */
  room: { from: number; to: number }
  vary: number
}

const [COOLED, PIN, COVER, EDGE, FOAM, HOSE, WARM, CABLE, DARK, OFF, ON, INK] =
  ['#8fa3a6', '#a3aca8', '#d98f4e', '#b8743a', '#4f4a45', '#6f8ea3', '#b8694e', '#e58a2c', '#33413c', '#5b6a5e', '#9fd06a', '#33261f']
/** Everything is drawn at half its size, so that the whole module is as wide as other machines. */
export const HALF = 0.5
/** How high the module stands above the bench, how far its lid is above the end plates, and how thick that is. */
const [FEET, CLEAR, LID] = [7, 5, 4]
/** How far above its place the lid waits, out of the way. */
const WAITS = 150
export const LIGHTS = 5

const ease = (u: number) => u * u * (3 - 2 * u)

/** Heights in the module as it is drawn: where the plates and cells stand, and the tops of the plates, of the cells and of their terminals. */
export function levels({ base, plate, cell }: Pick<ModuleFit, 'base' | 'plate' | 'cell'>) {
  const floor = FEET + HALF * base.high
  return { floor, plate: floor + HALF * plate.high, cell: floor + HALF * cell.high, tip: floor + HALF * cell.tip }
}

/** A battery module. Its cells stand in a row between two end plates, and those are pinned to the cooling plate under all of them. */
export function moduleKit({ base, plate, cell, count, room, vary }: ModuleFit): Kit {
  const [long, deep] = [HALF * base.size[0], HALF * base.size[1]]
  const [left, right] = [-long / 2, long / 2]
  const at = HALF * base.holes / 2
  const { floor, plate: top, cell: cells } = levels({ base, plate, cell })
  const radius = HALF * plate.hole / 2
  /** The underside of the lid, clear of the nuts, and its front. */
  const under = top + CLEAR
  const front = -deep / 2 - 1

  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const rod = (moves: string, place: Vec2, r: number, z: Vec2, color: string): Piece => ({ moves, shape: { at: place, radius: r }, from: z[0], to: z[1], color })
  const pipe = (moves: string, u: Vec2, place: Vec2, r: number, color: string): Lying => ({ moves, u, section: { at: place, radius: r }, color })
  const holes = [-at, at].map((u) => ({ at: [u, 0] as Vec2, radius }))

  const pieces: Piece[] = [
    { moves: 'base', shape: box([left, right], [-deep / 2, deep / 2]), from: FEET, to: floor, holes, color: COOLED },
    ...[[left + 6, left + 18], [right - 18, right - 6]].flatMap(([a = 0, b = 0]) => [-1, 1].map((way) => solid('base', [a, b], [way * (deep / 2 - 12) - 5, way * (deep / 2 - 12) + 5], [0, FEET], DARK))),
    solid('lid', [left + 1, right - 1], [front, deep / 2 + 1], [under, under + LID], COVER),
    solid('lid', [left + 1, right - 1], [front, front + 2], [under - 3, under], EDGE),
    // It reaches the cells between their terminals.
    solid('lid', [-at + HALF * 12 + 2, at - HALF * 12 - 2], [-6, 6], [cells, under], FOAM),
    ...[-at, at].map((u) => solid('lid', [u - 4, u + 4], [-20, 20], [top, under], EDGE)),
  ]
  const lying: Lying[] = [
    pipe('base', [left - 13, left], [-deep / 4, FEET + 3], 2, HOSE), pipe('base', [left - 13, left], [deep / 4, FEET + 3], 2, WARM),
    pipe('lid', [right - 1, right + 13], [-deep / 4, under + 1.6], 2.2, CABLE), pipe('lid', [right - 1, right + 13], [-deep / 4 + 9, under + 1.6], 2.2, CABLE),
  ]
  const lamp = (i: number): Vec2 => [-24 + 12 * i, under + LID / 2]
  const flats: Flat[] = [
    { moves: 'lamps', outline: [[-32, under + 0.2], [32, under + 0.2], [32, under + LID - 0.2], [-32, under + LID - 0.2]], v: front - 0.5, color: INK },
    ...Array.from({ length: LIGHTS }, (_, i): Flat => ({ moves: `lamp${i}`, outline: box([lamp(i)[0] - 4.4, lamp(i)[0] + 4.4], [lamp(i)[1] - 1.2, lamp(i)[1] + 1.2]), v: front - 1, color: OFF })),
  ]
  const carried = ['lid', 'lamps', ...Array.from({ length: LIGHTS }, (_, i) => `lamp${i}`)]

  const moves = ({ start, run, fate, top: stands, line }: Now): Moves => {
    const stuck = fate === 'tight'
    // Where a cell is in its way, the lid comes to rest on that and on the far end plate.
    const over = line?.at[0] ?? at
    const lean = stuck && stands !== undefined ? Math.atan2(stands - under, over - left) : 0
    const down = ease(between(start, 0, 0.9))
    // It is pushed down three times, and springs back.
    const push = stuck ? Math.abs(Math.sin(3 * Math.PI * run)) * 0.02 : 0
    const placed: Placement = { shift: [0, 0, WAITS * (1 - down)], roll: down * (lean + push), gone: start === 0 }
    const [ride, end] = [between(run, 0.04, 0.12) * (1 - between(run, 0.9, 0.98)), run >= 0.985]
    const loose = fate === 'loose'
    const beat = 5 * run
    const jolt = stuck ? 0 : ride * (loose ? 2.4 * Math.abs(Math.sin(beat * Math.PI)) : 0.7 * Math.abs(Math.sin(8 * run * Math.PI)))
    const lit = (i: number) => (fate === 'works' ? run > 0.12 + (0.76 * i) / LIGHTS : loose && ride > 0.5 && Math.sin(37 * run + 2.1 * i) > 0.55)
    // They slide from one end of their room to the other, and knock there.
    const slide = loose ? -Math.cos(beat * Math.PI) * between(run, 0.02, 0.1) - (1 - between(run, 0.02, 0.1)) : 0
    const hits = [0, 1, 2, 3, 4, 5].map((n) => blow(run, n / 5 - 0.012, 0.08))
    return {
      groups: { ...Object.fromEntries(carried.map((name) => [name, placed])), ...Object.fromEntries(Array.from({ length: LIGHTS }, (_, i) => [`lamp${i}`, { ...placed, color: lit(i) || (end && fate === 'works') ? ON : OFF }])) },
      jolt, slide: end && loose ? 1 : slide,
      ...(loose && { bangs: [
        { at: [at - 10, front, cells - 6] as const, hard: Math.max(...hits.filter((_, n) => n % 2 === 1)) }, { at: [10 - at, front, cells - 6] as const, hard: Math.max(...hits.filter((_, n) => n % 2 === 0 && n > 0)) },
      ] }),
      ...(stuck && { bangs: [{ at: [over, front, stands ?? top] as const, hard: Math.max(...[1 / 6, 1 / 2, 5 / 6].map((n) => blow(run, n, 0.1))) }] }),
    }
  }

  const wide = HALF * cell.thick
  const inside = HALF * base.holes / 2 - HALF * Math.max(...plate.outline.map(([u]) => u))
  const across = plate.outline.map(([u]) => HALF * u)
  const spare = (2 * inside - count * wide) / 2
  const names = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
  const word = names[count] ?? String(count)
  return {
    name: 'module', pieces, lying, flats, hinges: Object.fromEntries(carried.map((name) => [name, [left + 1, under] as Vec2])),
    holds: { foot: floor, low: floor, waits: 60, long: HALF * cell.high }, room: { wide: long + 34, deep: 0.47 * deep + 24 }, fromLeft: [], runs: 'after', moves,
    says: {
      works: { title: 'The module charges', line: `The foam under the lid holds all ${word} cells still, and the battery charges.` },
      tight: { title: 'The last cell won’t go in', line: 'The lid comes down on the cell that has no room, so the module can’t be closed.' },
      loose: { title: 'The cells rattle', line: 'There is more room left than the foam can hold them in. On a bad road they knock against the end plates.' },
    },
    sheet: {
      about: 'the battery module, cut open along its middle',
      front: { u: [left - 8, right + 8], z: [0, under + LID + 2] },
      also: [-at, at].map((u) => rod('pins', [u, 0], radius, [FEET, top - 4], PIN)),
      mine: [
        ...[1, -1].map((way) => ({ u: [-1, 1].map((s) => way * (-at + (s * way > 0 ? Math.max(...across) : Math.min(...across)))).sort((a, b) => a - b) as unknown as Vec2, z: [floor, top] as Vec2 })),
        ...Array.from({ length: count }, (_, i) => ({ u: [-inside + spare + i * wide, -inside + spare + (i + 1) * wide] as Vec2, z: [floor, cells] as Vec2 })),
      ],
      names: [
        { text: 'End plate', at: [-at - 2, floor + 30], mine: true }, { text: 'Pin', at: [-at, floor + 12] }, { text: 'Cooling plate', at: [-at + 26, FEET + 2] },
        { text: 'Lid', at: [at - 14, under + LID / 2] }, { text: 'Foam', at: [at - 22, (cells + under) / 2] }, { text: 'Cell', at: [at - 26, floor + 24], mine: true },
      ],
      notes: [
        `${capital(word)} cells stand between the end plates, with ${room.from} to ${room.to} of room left over. The foam can’t hold them with more.`,
        'The pins spread until they are tight, so the holes of the end plates sit right over those in the cooling plate.',
        `Cells vary by up to ${vary} in thickness as they come off the line.`,
      ],
    },
  }
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
