import { type CylinderState, threadAxis, type Vec2 } from '../engine'
import type { Exaggeration, ShownCylinder } from './exaggerate'

/** A plate with tapped holes, seen with its seating face up, and what its screws go through. In mm. */
export type ScrewBody = {
  size: Vec2
  centers: readonly Vec2[]
  /** As drawn, which is the middle of its limits. */
  thickness: number
  /** The shortest a thread can be, which lets a screw lean the most. */
  depth: number
  /** The thickest part that goes on top. */
  cover: number
}

/** An axis as drawn: where it comes out of the face, and how far it goes sideways for each mm up. */
export type ShownAxis = { at: Vec2; lean: Vec2; radius: number }
export const axisAt = ({ at, lean }: ShownAxis, z: number): Vec2 => [at[0] + lean[0] * z, at[1] + lean[1] * z]

/** How far below the face the end of a screw is, and how high it hangs before it goes in. */
export const SCREW = { end: 14, high: 58 } as const

export type ScrewShape = ReturnType<typeof screwShape>

/** Screws and the holes they go through share one reference size, so the picture touches exactly when the parts do. */
export function screwShape(body: ScrewBody, show: Exaggeration) {
  const [w, h] = body.size
  // Turned like the housing, so that the two sides it is measured from are at the back.
  const turn = ([x, y]: Vec2): Vec2 => [y, -x]
  const toStage = ([x, y]: Vec2): Vec2 => turn([x - w / 2, y - h / 2])
  const centers = body.centers.map(toStage)
  const corners: Vec2[] = ([[0, 0], [w, 0], [w, h], [0, h]] as Vec2[])

  /** `state` has its first end `top` above the face and its other `length` lower. */
  const axis = (i: number, { size, ends }: CylinderState, top = 0, length = body.depth): ShownAxis => {
    const on = (z: number) => threadAxis({ size, ends }, length, z - top)
    const [from, up] = [on(0), on(1)]
    const [lx, ly] = turn([up[0] - from[0], up[1] - from[1]])
    return { at: show.point(centers[i] as Vec2, turn(from)), lean: [show.length(lx), show.length(ly)], radius: show.radius(size) }
  }
  const hole = (i: number, { size, ends: [a, b] }: CylinderState): ShownCylinder => show.cylinder(centers[i] as Vec2, { size, ends: [turn(a), turn(b)] })
  /** The outline of the part on top, once it has slid and turned this far to line up. */
  const outline = ({ x, y, rotation } = { x: 0, y: 0, rotation: 0 }): Vec2[] => corners.map((p) => {
    const [dx, dy] = turn([x - rotation * p[1], y + rotation * p[0]])
    return show.point(toStage(p), [dx, dy])
  })
  return { body, show, factor: show.factor, centers, plain: corners.map(toStage), turn, toStage, axis, hole, outline }
}
