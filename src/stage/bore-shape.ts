import type { CylinderState, SizeLimits, Vec2 } from '../engine'
import { type Exaggeration, exaggerate, type ShownCylinder } from './exaggerate'
import { RIGHT } from './view'

/**
 * What the bore goes through. A housing sits on its face against two stops, and `at` is where the bore is
 * from them. A nozzle stands on its flange with its boss up, and `boss` is the size its wall is measured from.
 */
export type BoreBody =
  | { form: 'housing'; size: Vec2; at: Vec2; thickness: number }
  | { form: 'nozzle'; flange: number; thickness: number; height: number }

/** Heights on the stage in mm, measured from the bench mat. */
export const BORE_HEIGHTS = { base: 16, float: 40, stops: 56, crate: 4 } as const

/** How high the bore is from end to end. */
export const boreDepth = (body: BoreBody): number => body.thickness + (body.form === 'nozzle' ? body.height : 0)

export type BoreShape = ReturnType<typeof boreShape>

/** What the job asks for: how far the axis may be from true position, or the thinnest wall that will do. In mm. */
export type BoreNeed = { offset?: number | undefined; wall?: number | undefined }

/** A wall that is just thick enough is drawn at its true size, and whatever is spare or missing is magnified. */
export function boreShape(body: BoreBody, factor: number, bore: SizeLimits, { offset, wall }: BoreNeed) {
  const housing = body.form === 'housing'
  const [cx, cy] = housing ? [body.size[0] / 2, body.size[1] / 2] : [0, 0]
  // The housing is turned so that its two stops stand behind it.
  const turn = ([x, y]: Vec2): Vec2 => (housing ? [y, -x] : [x, y])
  const unturn = ([x, y]: Vec2): Vec2 => (housing ? [-y, x] : [x, y])
  const toStage = ([x, y]: Vec2): Vec2 => turn([x - cx, y - cy])
  const center = housing ? toStage(body.at) : ([0, 0] as Vec2)
  const show = exaggerate(factor, bore.max)
  const outer: Exaggeration | undefined = wall === undefined ? undefined : exaggerate(factor, bore.max + 2 * wall)

  /** The bore as drawn. `by` moves the whole of it, in mm on the stage. */
  const hole = ({ size, ends: [top, bottom] }: CylinderState, [dx, dy]: Vec2 = [0, 0]): ShownCylinder => {
    const c = show.cylinder(center, { size, ends: [turn(top), turn(bottom)] })
    return { ...c, top: [c.top[0] + dx, c.top[1] + dy], bottom: [c.bottom[0] + dx, c.bottom[1] + dy] }
  }

  /** A round zone makes every direction equally bad. This one runs straight across the view, where a cut shows all of it. */
  const across = ({ size, ends }: CylinderState): CylinderState => {
    const [x, y] = ends.reduce((a, b) => (Math.hypot(...b) > Math.hypot(...a) ? b : a))
    const [wx, wy] = unturn(RIGHT)
    const by = Math.atan2(wy, wx) - Math.atan2(y, x)
    const rotated = ([px, py]: Vec2): Vec2 => [px * Math.cos(by) - py * Math.sin(by), px * Math.sin(by) + py * Math.cos(by)]
    return { size, ends: [rotated(ends[0]), rotated(ends[1])] }
  }

  return { body, factor, show, outer, offset, wall, center, turn, toStage, hole, across, depth: boreDepth(body) }
}

const FACTORS = [100, 50, 20, 10, 5, 2, 1]

/** The largest factor at which a bore this far off, with this much between its size limits, still looks like the same part. */
export const boreFactor = (off: number, size: SizeLimits, room: number): number => FACTORS.find((k) => k * (off + (size.max - size.min) / 2) <= room + 1e-9) ?? 1

export const ring = ([x, y]: Vec2, radius: number, points = 72): Vec2[] =>
  Array.from({ length: points }, (_, i) => [x + radius * Math.cos((2 * Math.PI * i) / points), y + radius * Math.sin((2 * Math.PI * i) / points)])
