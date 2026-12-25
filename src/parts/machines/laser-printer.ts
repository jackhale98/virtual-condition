import type { Vec2 } from '../../engine'
import { between, box, type Kit, type Lying, type Moves, type Now, type Piece, type Placement, type Printed } from './kit'

export type PrinterFit = {
  /** The drum from its left end: how long each length of it is, and its diameter. A journal, a flange, the drum itself, a flange and a journal. */
  shaft: readonly { long: number; across: number }[]
  /** What the player's surface is called, and how far it may move. */
  drum: { feature: string; limit: number }
  /** How far the developer roller moves by itself. */
  roller: number
}

const [IVORY, SHADE, FRAME, BASE, CARTRIDGE, LID, TONER, BRONZE, RUBBER, GEAR, STEEL, SCREEN, GLOW, PAPER, INK] =
  ['#e8dcc0', '#cdbf9f', '#8fa3a6', '#5f6f73', '#5b7a8a', '#46616f', '#35303d', '#c9855a', '#57505a', '#e7be70', '#c9ced0', '#33413c', '#b7d977', '#fbf7ea', '#4a4458'] as const
/** How high the axis is, how long the drum is drawn, and how far its surface is from the developer roller. */
const [AXIS, LONG, GAP] = [36, 190, 4] as const
/** The developer roller and the roller under the paper. */
const [DEVELOPER, TRANSFER] = [6, 5.5] as const
/** The front of the tray, and how high the paper lies there. */
const [FRONT, LOW] = [-132, 5] as const
/** The width and length of the paper, in real mm, and its margin as drawn. */
const [WIDE, TALL, MARGIN] = [210, 297, 6] as const
/** How often the drum turns. The machine speeds up until the first of these shares of the run, and slows down from the second. */
const TURNS = 3
const [FAST, SLOW] = [0.14, 0.86] as const

const pathOf = (path: readonly Vec2[]) => path.slice(1).reduce((sum, [v, z], i) => { const [a, b] = path[i] as Vec2; return sum + Math.hypot(v - a, z - b) }, 0)
const arc = (radius: number, from: number, to: number, steps = 32): Vec2[] => Array.from({ length: steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps; return [radius * Math.cos(a), AXIS + radius * Math.sin(a)] })
/** Teeth around the axis, as a section that can turn. */
const teeth = (count: number, root: number, tip: number): Vec2[] => Array.from({ length: count }, (_, i) => [[root, -0.32], [root, -0.24], [tip, -0.11], [tip, 0.11], [root, 0.24]].map(([r, at]): Vec2 => {
  const a = ((i + (at as number)) * 2 * Math.PI) / count
  return [(r as number) * Math.cos(a), AXIS + (r as number) * Math.sin(a)]
})).flat()

/** A laser printer with its front open. Toner jumps from the developer roller to the drum, and the drum puts it on the paper. */
export function laserPrinterKit({ shaft, drum, roller }: PrinterFit): Kit {
  const scale = LONG / shaft.reduce((sum, s) => sum + s.long, 0)
  const ends = shaft.reduce((list, s) => [...list, (list.at(-1) ?? 0) + s.long * scale], [-LONG / 2])
  const [a, b, c, d, e, f] = ends as [number, number, number, number, number, number]
  const [journal, flange, radius] = shaft.map((s) => (s.across * scale) / 2) as [number, number, number]
  const across = shaft[2]?.across ?? 0
  /** Where the paper lies under the drum, and the axis and the top of the developer roller. */
  const paper = AXIS - radius
  const [middle, over] = [AXIS + radius + GAP + DEVELOPER, AXIS + radius + GAP + 2 * DEVELOPER]
  /** The lowest of the toner in its box, and the top of the box. */
  const [fill, lid] = [over + 2, over + 25] as const

  const sheet = { wide: WIDE * scale, long: TALL * scale, margin: MARGIN }
  const path: Vec2[] = [[0, paper], [-13, paper - 0.6], [FRONT, LOW]]
  const round = 2 * Math.PI * radius
  const prints: Printed = { path, sheet, round, begins: 2 * Math.PI * (TURNS - pathOf(path) / round), paper: PAPER, ink: INK }

  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const along = (moves: string, u: Vec2, section: Lying['section'], color: string): Lying => ({ moves, u, section, color })
  const roll = (moves: string, u: Vec2, r: number, color: string, z: number, bore = 0): Lying => ({ moves, u, section: { at: [0, z], radius: r, bore }, color })

  /** What a journal lies in, open at the top, and what closes over it with the cartridge. */
  const cheek: Vec2[] = [[-journal, AXIS], [-13, AXIS], [-13, 6], [44, 6], [44, AXIS], [journal, AXIS], ...arc(journal, 2 * Math.PI, Math.PI)]
  const cap: Vec2[] = [[journal, AXIS], [44, AXIS], [44, fill + 6], [-9, fill + 6], [-13, AXIS + 8], [-13, AXIS], [-journal, AXIS], ...arc(journal, Math.PI, 0)]
  /** The two sides of the printer. The one on the right has its buttons. */
  const [inner, outer] = [f + 1.5, f + 21]

  const pieces: Piece[] = [
    solid('case', [-outer, outer], [-16, 54], [0, 6], BASE),
    solid('case', [-outer, -inner], [-20, 54], [6, lid + 2], IVORY), solid('case', [inner, outer], [-20, 54], [6, lid + 2], IVORY),
    solid('case', [-outer, outer], [54, 58], [6, lid + 2], SHADE),
    // A screen and two buttons, on the front of the side at the right.
    solid('case', [inner + 3.5, outer - 3.5], [-21.2, -20], [lid - 17, lid - 6], SCREEN),
    solid('light', [inner + 5, outer - 5], [-21.8, -21.2], [lid - 14.5, lid - 8.5], GLOW),
    ...[0, 1].map((i) => solid('case', [inner + 4 + 7 * i, inner + 8.5 + 7 * i], [-21.6, -20], [lid - 25, lid - 21], i ? BRONZE : GEAR)),
    solid('case', [-sheet.wide / 2 - 4, sheet.wide / 2 + 4], [FRONT - 5, FRONT - 1], [0, LOW + 5], SHADE),
    solid('box', [c - 2, d + 2], [40, 43], [AXIS + radius + 8, lid - 3], CARTRIDGE), solid('box', [c - 2, d + 2], [-12, -9], [fill + 2, lid - 3], CARTRIDGE),
    solid('box', [c - 4, d + 4], [-14, 45], [lid - 3, lid], LID), solid('box', [-16, 16], [-17, -12], [lid - 9, lid - 3], LID),
    solid('toner', [c + 1, d - 1], [-9, 40], [fill, lid - 9], TONER),
    ...[[c - 2, c + 1], [d - 1, d + 2]].map((u) => solid('box', u as [number, number], [-9, 40], [fill, lid - 3], CARTRIDGE)),
  ]
  const lying: Lying[] = [
    along('case', [-sheet.wide / 2 - 4, sheet.wide / 2 + 4], [[FRONT - 1, 0], [-16, 0], [-16, paper - 1.8], [FRONT - 1, LOW - 1]], SHADE),
    ...([[a + 0.6, b - 1], [e + 1, f - 0.6]] as const).flatMap((u) => [along('case', u, cheek, FRAME), along('box', u, cap, CARTRIDGE)]),
    roll('case', [c + 2, d - 2], TRANSFER, RUBBER, paper - 1.2 - TRANSFER), roll('case', [b, e], 2, STEEL, paper - 1.2 - TRANSFER),
    roll('box', [c + 2, d - 2], DEVELOPER, BRONZE, middle), roll('box', [b, e], 2, STEEL, middle),
    along('gear', [d + 0.6, e - 0.8], teeth(20, 12, 14.4), GEAR),
  ]
  const moves = ({ start, run, lift = 0 }: Now): Moves => {
    const far = (t: number) => (t < FAST ? t ** 2 / (2 * FAST) : t < SLOW ? t - FAST / 2 : 1 - FAST / 2 - (1 - SLOW) / 2 - (1 - t) ** 2 / (2 * (1 - SLOW)))
    const turn = 2 * Math.PI * TURNS * (far(run) / far(1))
    const on = 1 - (1 - between(start, 0.08, 0.7)) ** 3
    const lowered: Placement = { shift: [0, 0, 74 * (1 - on)], gone: start < 0.081 }
    return {
      turn,
      groups: { box: lowered, toner: lowered, gear: { shift: [0, 0, lift], spin: turn }, light: { gone: start < 0.85 } },
      fed: Math.max(0, ((turn - prints.begins) / (2 * Math.PI)) * round),
    }
  }

  const every = Math.round(Math.PI * across)
  const gap = Number((drum.limit + roller).toFixed(4))
  return {
    name: 'printer', pieces, lying, prints,
    holds: { foot: AXIS, low: AXIS, waits: 34, long: LONG }, room: { wide: 2 * outer + 4, deep: 58 }, fromLeft: ['gear'], runs: 'after', moves,
    runsIn: { [drum.feature]: { touch: 'roller', opening: radius + GAP, called: 'developer roller', color: BRONZE, fault: 'bands', uneven: 'pale' } },
    says: {
      works: { title: 'Every page is clean', line: 'The same gray from the first turn of the drum to the last, and from one side of the page to the other.' },
      bands: { title: 'A band at every turn', line: `As the drum turns, the gap gets narrow and wide again. So the page gets dark and pale again, every ${every} mm.` },
      pale: { title: 'One side is pale', line: 'The drum is thinner at one end. The gap is wider there, so less toner gets across, all the way down the page.' },
    },
    wasteful: 'Every page is clean, but it is wasteful',
    sheet: {
      about: 'the printer with the drum in it, cut open along the drum',
      front: { u: [-outer, outer], z: [0, lid + 2] },
      also: [along('sheet', [-sheet.wide / 2, sheet.wide / 2], [[-13, paper - 1], [9, paper - 1], [9, paper], [-13, paper]], PAPER)],
      mine: ends.slice(1).map((to, i) => { const r = [journal, flange, radius, flange, journal][i] as number; return { u: [ends[i] as number, to] as Vec2, z: [AXIS - r, AXIS + r] as Vec2 } }),
      names: [
        { text: 'Toner', at: [c + 22, (fill + lid) / 2 - 4] }, { text: 'Developer roller', at: [18, middle] }, { text: 'Drum', at: [c + 30, AXIS], mine: true },
        { text: 'Bearing', at: [(e + f) / 2 + 0.2, AXIS - journal - 6] }, { text: 'Paper', at: [-sheet.wide / 2 + 30, paper - 0.5] },
      ],
      notes: [
        `Toner jumps the gap from the developer roller to the drum. If the gap changes by more than ${gap} in all, anywhere along the page, the print shows it.`,
        `Both turn in the same side plates. The developer roller uses ${roller} of that by itself.`,
      ],
    },
  }
}
