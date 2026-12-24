import type { Vec2 } from '../engine'
import type { Paint } from './scenery'
import type { Ring } from './shaft-shape'
import { rail, sheets, type Solid, wires } from './solids'
import { HOME } from './view'

/*
 * What the stage draws around anything that turns about an axis lying along the bench: the open bearings it is
 * checked in, and the space its surface has to stay in.
 */

export type P3 = [number, number, number]
/** Where the axis runs: along the bench, across that toward the viewer, and how high it is in its bearings. */
export type Bed = { along: Vec2; side: Vec2; axis: number }

export const pointOn = ({ along, side }: Bed, u: number, across: number, up: number): P3 => [along[0] * u + side[0] * across, along[1] * u + side[1] * across, up]

export const arc = (radius: number, from: number, to: number, steps = 40): Vec2[] =>
  Array.from({ length: steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps; return [radius * Math.sin(a), radius * Math.cos(a)] })
export const circle = ({ center: [x, y] }: Pick<Ring, 'center'>, radius: number): Vec2[] => arc(radius, 0, 2 * Math.PI, 60).slice(0, -1).map(([s, z]) => [s + x, z + y])
export const raise = (points: readonly Vec2[], by: number): Vec2[] => points.map(([s, z]) => [s, z + by])
export const loop = (bed: Bed, u: number, points: readonly Vec2[], height: number) =>
  points.map((p, i) => { const q = points[(i + 1) % points.length] as Vec2; return [pointOn(bed, u, p[0], height + p[1]), pointOn(bed, u, q[0], height + q[1])] as const })

/** One bearing, open at the top. Its seat is as wide as the journal is drawn. */
export function bearing(bed: Bed, journal: number, u: readonly [number, number], cut: boolean): Solid {
  const { axis } = bed
  const seat = raise(arc(journal, Math.PI / 2, cut ? Math.PI : (3 * Math.PI) / 2).map(([s, z]): Vec2 => [-s, z]), axis)
  const wall = journal + 6
  const outline: Vec2[] = cut
    ? [[0, 0], ...[...seat].reverse(), [-wall, axis], [-wall, 11], [-wall - 7, 7], [-wall - 7, 0]]
    : [[wall + 7, 0], [wall + 7, 7], [wall, 11], [wall, axis], ...[...seat].reverse(), [-wall, axis], [-wall, 11], [-wall - 7, 7], [-wall - 7, 0]]
  const at = (x: number, up: number) => pointOn(bed, x, 0.02, up)
  const face = cut ? sheets([[at(u[0], 0), at(u[1], 0), at(u[1], axis - journal), at(u[0], axis - journal)]]) : undefined
  face?.computeVertexNormals()
  return { body: rail(outline, u, bed.along, bed.side), ...(face && { section: face }) }
}

/** Marking blue where a journal rests in its bearing. */
export function paintSeat(bed: Bed, journal: number, [from, to]: readonly [number, number], mark: number, paint: Paint): void {
  const half = (r: number) => arc(r, Math.PI / 2, (3 * Math.PI) / 2)
  paint(rail(raise([...half(journal + 1.5 * mark), ...half(journal - 0.4).reverse()], bed.axis), [from + 1.2, to - 1.2], bed.along, bed.side))
}

/** The space for a surface: rings of their own, or one sleeve when they are joined. */
export function paintSpace(bed: Bed, { rings, joined }: { rings: readonly Ring[]; joined: boolean }, height: number, paint: Paint): void {
  const { along, side } = bed
  for (const ring of rings) {
    const wide = joined ? 0.25 : 0.9
    paint(rail(raise(circle(ring, ring.outer), height), [ring.u - wide, ring.u + wide], along, side, raise(circle(ring, ring.inner), height)))
    if (joined) paint(wires(loop(bed, ring.u, circle(ring, ring.outer), height), 0.5), 'line')
  }
  if (!joined) return
  // The two ways across it that show at its outline in the usual view.
  const facing = Math.cos(HOME.azimuth) * side[0] + Math.sin(HOME.azimuth) * side[1]
  const [a, b] = [-Math.sin(HOME.elevation), facing * Math.cos(HOME.elevation)]
  const outline: Vec2 = [a / Math.hypot(a, b), b / Math.hypot(a, b)]
  const pairs = rings.slice(1).map((q, i) => [rings[i] as Ring, q] as const)
  const at = (r: Ring, radius: number): P3 => pointOn(bed, r.u, r.center[0] + radius * outline[0], height + r.center[1] + radius * outline[1])
  paint(sheets(pairs.flatMap(([p, q]) => [1, -1].map((way) => [at(p, way * p.inner), at(q, way * q.inner), at(q, way * q.outer), at(p, way * p.outer)] as const))))
  paint(wires(pairs.flatMap(([p, q]) => [1, -1].flatMap((way) => [[at(p, way * p.outer), at(q, way * q.outer)], [at(p, way * p.inner), at(q, way * q.inner)]] as const)), 0.5), 'line')
}
