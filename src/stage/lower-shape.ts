import { type CylinderState, threadAxis, type Vec2 } from '../engine'
import { type VesselFit, vesselScale } from '../parts/machines'
import type { ShownCylinder } from './exaggerate'
import type { ShownAxis } from './screw-shape'
import { onBench } from './view'

/** A vessel's flange with the studs in it, and the head that comes down over them. Places are those on the drawing, in mm. */
export type LowerBody = {
  fit: VesselFit
  centers: readonly Vec2[]
  /** The small hole that says which way round each of the two is measured. */
  index: { at: Vec2; size: number; deep: number }
}

export type LowerShape = ReturnType<typeof lowerShape>

/**
 * Both parts are drawn much smaller than they are, and their errors `factor` times larger than that. Studs and the holes
 * they go through share one reference size, and so do the bore and the lip, so the picture touches exactly when they do.
 */
export function lowerShape(body: LowerBody, factor: number) {
  const { fit, centers } = body
  const { scale, foot, face, top } = vesselScale(fit)
  const by = scale * factor
  /** An error, across the view and away from the viewer. */
  const error = ([x, y]: Vec2): Vec2 => [by * x, by * y]
  const place = ([x, y]: Vec2): Vec2 => onBench([scale * x, scale * y])
  const point = (home: Vec2, off: Vec2): Vec2 => { const [x, y] = onBench(error(off)); return [home[0] + x, home[1] + y] }
  const radius = (size: number, reference: number) => (scale * reference + by * (size - reference)) / 2
  const homes = centers.map(place)
  return {
    body, factor, scale, by, foot, face, top, homes, place, point, error, radius,
    /** How high something is above the face, as drawn. */
    height: (real: number) => scale * real,
    index: place(body.index.at),
    stud: radius(fit.stud.size, fit.stud.size), bore: radius(fit.bore, fit.bore), lip: radius(fit.head.lip, fit.bore),
    /** A stud in its thread. `state` has its first end `up` above the face, and its other `long` lower. */
    axis(i: number, { size, ends }: CylinderState, up = 0, long = fit.deep): ShownAxis {
      const on = (z: number) => threadAxis({ size, ends }, long, z - up)
      const [from, next] = [on(0), on(1)]
      const [lx, ly] = onBench([factor * (next[0] - from[0]), factor * (next[1] - from[1])])
      return { at: point(homes[i] as Vec2, from), lean: [lx, ly], radius: radius(size, fit.stud.size) }
    },
    /** A hole in the head, before that is moved over. */
    hole(i: number, { size, ends: [at] }: CylinderState): ShownCylinder {
      const center = point(homes[i] as Vec2, at)
      return { top: center, bottom: center, radius: radius(size, fit.stud.size) }
    },
    /** How far the head has moved over, across the view and away, and how far it has turned. */
    moved: ({ x, y, rotation }: { x: number; y: number; rotation: number }): Slid => ({ slid: error([x, y]), turn: factor * rotation }),
  }
}

export type Slid = { slid: Vec2; turn: number }

/** Where a place on the head is once that has moved over. */
export function carried([x, y]: Vec2, { slid, turn }: Slid): Vec2 {
  const [sx, sy] = onBench(slid)
  return [x * Math.cos(turn) - y * Math.sin(turn) + sx, x * Math.sin(turn) + y * Math.cos(turn) + sy]
}

const FACTORS = [10, 5, 2, 1]
/** The largest factor that keeps a stud this far off, in mm, near the hole it has to go through. */
export const lowerFactor = (fit: VesselFit, off: number): number => FACTORS.find((k) => off * k * vesselScale(fit).scale <= 12 + 1e-9) ?? 1
