import { type ChainLink, checkDrawing, type Part, type RoomShare, roomShares, type SizeLimits, type Vec2 } from '../../engine'
import { formatMm } from '../../drawing/format'
import { layersOf, openingsOf, outlineOf } from '../../parts/built'
import { isKit } from '../../parts/machines'
import type { Puzzle } from '../../puzzle/load'
import type { RowPose } from '../../stage/row-film'
import { type RowMade, type RowPlan, rowShape, type RowShape } from '../../stage/row-shape'
import type { RowLook } from '../../stage/row-scenery'
import type { Chosen, Slider } from './types'

/** The view of all the parts together. The others are each of one part, and start with its name. */
export const TOGETHER = 'row'

/** The three links of a row: what gives the room, what stands at both ends of it, and what stands in it. */
export type RowLinks = { under: ChainLink; plate: Extract<ChainLink, { from: string }>; cell: Extract<ChainLink, { across: string }>; from: number; to: number }

export function rowLinks({ requirements }: Pick<Puzzle['problem'], 'requirements'>): RowLinks {
  const need = requirements.find((r) => r.type === 'leaves-room')
  const under = need?.links.find((l) => l.gives)
  const plate = need?.links.find((l): l is RowLinks['plate'] => !l.gives && 'from' in l)
  const cell = need?.links.find((l): l is RowLinks['cell'] => 'across' in l)
  if (!need || need.links.length !== 3 || !under || !plate || !cell || plate.times !== 2) throw new Error('This bench shows a row between two places, with the same plate at both ends of it')
  return { under, plate, cell, from: need.from, to: need.to }
}

/** What each part may take of the room, or give, by these drawings. `plate` is left out where nothing on its drawing says so. */
export type RowShares = { under: RoomShare; plate: RoomShare | undefined; cell: RoomShare }
export function rowShares({ under, plate, cell }: RowLinks, parts: readonly Part[]): RowShares {
  const known = new Map(parts.map((p) => [p.id, p]))
  const of = (link: ChainLink) => roomShares([link], known)[0] as RoomShare
  const drawing = known.get(plate.part)
  return { under: of(under), cell: of(cell), plate: drawing && checkDrawing(drawing, { anySide: true }).length === 0 ? of(plate) : undefined }
}

const middle = ({ least, most }: RoomShare) => (least + most) / 2
/** How far either way of the middle. */
export const eitherWay = ({ least, most }: RoomShare) => (most - least) / 2

/** The least and the most that these drawings leave over. */
export function roomsOf({ under, plate, cell }: { under: RoomShare; plate: RoomShare; cell: RoomShare }): Vec2 {
  const [plates, cells] = [plate.link.times, cell.link.times]
  return [under.least - plates * plate.most - cells * cell.most, under.most - plates * plate.least - cells * cell.least]
}

/** The row as the machine of this puzzle holds it. */
export function rowPlan({ problem, machine }: Pick<Puzzle, 'problem' | 'machine'>, links: RowLinks): RowPlan {
  const { reference, also = [], parts } = problem
  const drawn = [reference, ...also.map((o) => o.reference), ...parts]
  const part = (id: string): Part => { const found = drawn.find((p) => p.id === id); if (!found) throw new Error(`There is no ${id}`); return found }
  const [plate, cell] = [part(links.plate.part), part(links.cell.part)]
  const shares = rowShares(links, [part(links.under.part), plate, cell])
  const [layer] = layersOf(plate) ?? []
  const bore = plate.features.find((f) => f.id === links.plate.from)
  if (!machine || !isKit(machine) || !shares.plate || !layer || bore?.kind !== 'cylinders' || !plate.thickness || !cell.thickness) throw new Error('A row of parts needs a machine, and plates made from pieces')
  const [hx, hy] = bore.centers[0] ?? [0, 0]
  /** The left plate, turned so that the side that the row touches is on its right. */
  const turned = ([x, y]: Vec2): Vec2 => [hy - y, x - hx]
  const layers = layersOf(cell) ?? []
  const outlines = layers.map(outlineOf)
  const [body = []] = outlines
  const most = (points: readonly Vec2[], k: 0 | 1) => Math.max(...points.map((p) => p[k]))
  const [deep, thick] = [most(body, 0), (cell.thickness.min + cell.thickness.max) / 2]
  return {
    scale: machine.holds.long / most(body, 1), span: shares.under.basic, reach: shares.plate.basic, count: links.cell.times, room: { from: links.from, to: links.to },
    cell: {
      pieces: layers.map(({ from, to }, i) => ({
        along: i ? [from / thick, to / thick] : [0, 1], section: (outlines[i] ?? []).map(([x, y]): Vec2 => [x - deep / 2, y]),
        // The two terminals, one of each kind.
        ...(i && { color: i % 2 ? '#e58a2c' : '#33413c' }),
      })),
      deep, high: most(body, 1), tip: Math.max(...outlines.map((o) => most(o, 1))),
    },
    plate: {
      outline: outlineOf(layer).map(turned), open: openingsOf(plate).map(({ at, radius }) => ({ at: turned(at), radius })),
      hole: (bore.size.min + bore.size.max) / 2, high: (plate.thickness.min + plate.thickness.max) / 2,
    },
    floor: machine.holds.foot, machine,
  }
}

/** A block that stands at each end in the handbook, in mm: how thick, how deep and how high, and how far it goes on past the row. */
const STOP = { thick: 16, deep: 60, high: 42, floor: 6 }
/** So many of the same block between two stops, with no machine around them. In the middle of their limits they leave the middle of the room. */
export function rowStanding(block: Part, size: SizeLimits, count: number, room: RowPlan['room']): { plan: RowPlan; shape: RowShape; made: (thick: number) => RowMade } {
  const [layer] = layersOf(block) ?? []
  const outline = layer ? outlineOf(layer) : []
  const [deep, high] = [Math.max(...outline.map((p) => p[0])), Math.max(...outline.map((p) => p[1]))]
  const reach = STOP.thick / 2
  const span = 2 * reach + (count * (size.min + size.max) + room.from + room.to) / 2
  const [u, v] = [reach, STOP.deep / 2]
  const plan: RowPlan = {
    scale: 1, span, reach, count, room, cell: { pieces: [{ along: [0, 1], section: outline.map(([x, y]): Vec2 => [x - deep / 2, y]) }], deep, high, tip: high },
    plate: { outline: [[-u, -v], [u, -v], [u, v], [-u, v]], open: [], hole: 0, high: STOP.high }, floor: STOP.floor,
  }
  const made = (thick: number): RowMade => ({ span, reach: [reach, reach], cells: Array.from({ length: count }, () => thick) })
  return { plan, shape: rowShape(plan, { off: 0, sizes: size, rooms: [roomIn(made(size.max)), roomIn(made(size.min))] }), made }
}

/** One factor for all of these drawings, so that nothing changes size while a rule is moved. Without a frame on the plates they are drawn as `usual` has them. */
export const shapeFor = (plan: RowPlan, { under, plate, cell }: RowShares, usual: RoomShare): RowShape => {
  const held = plate ?? usual
  return rowShape(plan, { off: Math.max(held.most - held.basic, held.basic - held.least), sizes: { min: cell.least, max: cell.most }, rooms: roomsOf({ under, plate: held, cell }) })
}

/** What the as-made rules say, each as a share of what the drawing allows. */
type Set = { cells: number; plates: number; under: number }
export const USUAL_ROW: Set = { cells: 0.5, plates: 0, under: 0 }

/** How far the plates wander on their pins while nothing holds their holes, in mm as drawn at full size. */
const LOOSE = 4
export const wander = ({ plan, factor }: RowShape, phase: number): [number, number] => [plan.reach + (LOOSE / factor) * Math.sin(0.8 * phase), plan.reach + (LOOSE / factor) * Math.sin(0.8 * phase + 2)]

export function rowMade({ under, plate, cell }: RowShares, set: Set, plan: RowPlan): RowMade {
  const reach = plate ? middle(plate) + set.plates * eitherWay(plate) : plan.reach
  return { span: middle(under) + set.under * eitherWay(under), reach: [reach, reach], cells: Array.from({ length: plan.count }, () => cell.least + set.cells * (cell.most - cell.least)) }
}
export const roomIn = ({ span, reach, cells }: RowMade) => span - reach[0] - reach[1] - cells.reduce((a, b) => a + b, 0)

export function rowSliders({ under, plate, cell }: RowShares, chosen: Chosen, near: string, small: boolean): Slider[] {
  const set = { ...USUAL_ROW, ...chosen }
  const either = (key: 'plates' | 'under', label: string, share: RoomShare | undefined): Slider => {
    const value = set[key]
    const now = share && middle(share) + value * eitherWay(share)
    return {
      key, label, value, min: -1, max: 1, step: 0.02, ends: ['closer', 'further'],
      spoken: now === undefined ? 'Nothing on the drawing limits this' : `${formatMm(now)} millimetres`, readout: now === undefined ? 'no limit' : now.toFixed(2),
    }
  }
  const thick = cell.least + set.cells * (cell.most - cell.least)
  return [
    { key: 'cells', label: small ? 'Every cell' : 'Every cell, as made', value: set.cells, min: 0, max: 1, step: 0.02, ends: ['thinnest', 'thickest'], spoken: `${formatMm(thick)} millimetres`, readout: thick.toFixed(3) },
    either('plates', small ? `Hole to ${near}` : `Hole to side ${near}, both plates`, plate),
    either('under', small ? 'Base' : 'Holes in the base', under),
  ]
}

/** The row on the bench while nothing is being made. */
export function readRowLive(shape: RowShape, made: RowMade): RowLook {
  const row = shape.draw(made)
  const { room } = shape.plan
  const left = roomIn(made)
  const wrong = left < room.from - 1e-6 || left > room.to + 1e-6
  const pose: RowPose = {
    row, plates: [0, 0], cells: row.cells.map(() => 0), out: 0, machine: { aside: 0 }, crate: { aside: -1 }, thrown: undefined, drop: 0,
    start: 0, run: 0, fate: 'works', band: 1, clash: wrong ? 1 : 0, cut: false, view: 0,
  }
  return { pose, shape }
}
