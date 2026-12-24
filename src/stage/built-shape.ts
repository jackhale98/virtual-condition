import type { CylinderState, Layer, Opening, SizeLimits, Vec2 } from '../engine'
import { openingsIn, outlineOf } from '../parts/built'
import { ring } from './bore-shape'
import { exaggerate, type ShownCylinder } from './exaggerate'

/** A part made from pieces, as its recipe has it. All in mm on the drawing. */
export type BuiltBody = {
  layers: readonly Layer[]
  /** The room it takes from its two sides, and its thickness. */
  size: Vec2
  thickness: number
  bores: readonly { id: string; at: Vec2; size: SizeLimits }[]
  /** Holes that are only drawn. */
  openings?: readonly Opening[]
}

/** Heights on the stage in mm, measured from the bench mat. */
export const BUILT_HEIGHTS = { base: 16, float: 42, stops: 34, crate: 4 } as const

/** One piece of the part on the stage. `bores` go through it. A round one belongs to a bore and is drawn around it. */
export type Piece = { from: number; to: number; outline: Vec2[]; bores: number[]; round?: { bore: number; radius: number }; /** Other holes straight through it, which are only drawn. */ open?: ShownCylinder[] }

export type BuiltShape = ReturnType<typeof builtShape>

/** `reference` is the size that is drawn as it is, which is the largest bore itself unless something else has to go through it. */
export function builtShape(body: BuiltBody, factor: number, reference?: number) {
  const [cx, cy] = [body.size[0] / 2, body.size[1] / 2]
  // Turned so that its two stops stand behind it, as every flat part on this bench is.
  const turn = ([x, y]: Vec2): Vec2 => [y, -x]
  const toStage = ([x, y]: Vec2): Vec2 => turn([x - cx, y - cy])
  const centers = body.bores.map((b) => toStage(b.at))
  const shows = body.bores.map((b) => exaggerate(factor, reference ?? b.size.max))

  const pieces = body.layers.map((layer): Piece => {
    const outline = outlineOf(layer).map(toStage)
    const bores = body.bores.flatMap((b, i) => (inside(outlineOf(layer), b.at) ? [i] : []))
    const own = 'round' in layer ? body.bores.findIndex((b) => b.at.join() === layer.round.join()) : -1
    const open = openingsIn(layer, body.openings ?? []).filter((o) => o.from < layer.to && o.to > layer.from).map((o): ShownCylinder => {
      if (o.from > layer.from || o.to < layer.to) throw new Error(`The opening at ${o.at.join(', ')} ends inside a piece, which this bench cannot show. Split the piece there`)
      return { top: toStage(o.at), bottom: toStage(o.at), radius: o.radius }
    })
    return { from: layer.from, to: layer.to, outline, bores, ...(open.length && { open }), ...('round' in layer && own >= 0 && { round: { bore: own, radius: layer.radius } }) }
  })

  /** A bore as drawn. `by` moves the whole of it, in mm on the stage. */
  const hole = (i: number, { size, ends: [top, bottom] }: CylinderState, [dx, dy]: Vec2 = [0, 0]): ShownCylinder => {
    const [show, center] = [shows[i], centers[i]]
    if (!show || !center) throw new Error(`This part has no bore ${i}`)
    const c = show.cylinder(center, { size, ends: [turn(top), turn(bottom)] })
    return { ...c, top: [c.top[0] + dx, c.top[1] + dy], bottom: [c.bottom[0] + dx, c.bottom[1] + dy] }
  }
  return { body, factor, centers, pieces, turn, toStage, hole, depth: body.thickness, length: (real: number) => factor * real }
}

const inside = (outline: readonly Vec2[], [x, y]: Vec2) => outline.every(([ax, ay], i) => {
  const [bx, by] = outline[(i + 1) % outline.length] as Vec2
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0
})

/** Where the axis of a bore is at one height, from 0 at the seating face to 1 at the top. */
export const along = ({ top, bottom }: ShownCylinder, u: number): Vec2 => [bottom[0] + (top[0] - bottom[0]) * u, bottom[1] + (top[1] - bottom[1]) * u]

/** The outline of a piece. The collar around a bore goes wherever the bore does, so that it never breaks out of it. */
export const outlineOn = ({ outline, round }: Piece, holes: readonly ShownCylinder[]): Vec2[] => {
  const hole = round && holes[round.bore]
  return round && hole ? ring(along(hole, 0.5), round.radius) : outline
}
