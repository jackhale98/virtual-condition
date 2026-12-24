import type { Vec2 } from '../engine'
import type { ShownCylinder } from './exaggerate'
import { type Paint, paintLimits, paintShell, type Shell } from './scenery'
import { band, bow, curvedPlate, type Cut, offsetOutline, type Solid } from './solids'

/** Where the drawing lets a part differ from a perfect one, away from the player's own feature. All as drawn, in mm on the stage. */
export type PlateRest = {
  /** The far side of the part from its seating face, above the middle of its limits, and how far from there it may be. */
  top: number
  room: number
  /** How far the seating face arches, or a nozzle's shoulder tilts, and how far apart the two planes are that it stays between. */
  form: number
  limit: number
  /** The outline at the top and at the underside, which differ where a side leans. */
  outline?: { top: Vec2[]; under?: Vec2[] | undefined }
  /** Where the sides must stay. */
  zones: readonly Shell[]
}

/** The part that `rest` describes. It lies on its seating face, unless that is on `top`, and stands on z = 0 when it is perfect. */
export function restSolid(plain: readonly Vec2[], holes: readonly ShownCylinder[], thickness: number, rest: PlateRest | undefined, cut?: Cut, top = false): Solid {
  const outline = rest?.outline?.top ?? plain
  const height = thickness + (rest?.top ?? 0)
  const from = top ? thickness - height : 0
  return rest?.form ? bow(outline, holes, from, height, rest.form, top) : curvedPlate(outline, from, height, { under: rest?.outline?.under, holes, cut })
}

/** Paints how far each of its surfaces may go. */
export function paintRest({ zones, limit, room }: PlateRest, plain: readonly Vec2[], lift: number, thickness: number, paint: Paint, top = false): void {
  for (const zone of zones) paintShell(zone, lift, thickness, paint)
  const edge = offsetOutline(plain, 1.6)
  const [face, far] = top ? [lift + thickness, lift] : [lift, lift + thickness]
  // Two thin planes, so that the bow of the face shows between them.
  if (limit) for (const z of top ? [face, face - limit - 0.7] : [face - 0.7, face + limit]) paint(band(edge, offsetOutline(edge, -1.7), z, 0.7))
  if (room) paintLimits(edge, far, room, paint)
}
