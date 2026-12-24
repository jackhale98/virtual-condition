import type { CylinderState, SizeLimits, Turned, Vec2 } from '../engine'
import { exaggerate } from './exaggerate'
import { RIGHT } from './view'

/**
 * Something round that goes into something else. A pin or a rod comes down into a bushing or a block that
 * stands on the bench. A boss stands on its plate, and a cap comes down over it. All lengths are in mm.
 */
export type PlugBody =
  | { form: 'pin'; length: number; into: PlugMate; /** Its height above the bench once it is in, and how far above its opening it waits. */ foot?: number; waits?: number; ends?: PlugEnds }
  | { form: 'boss'; length: number; plate: number; thickness: number; into: PlugMate }
/** `depth` is how long the opening is, and `low` how high it starts. A flanged bushing stands on its flange. */
export type PlugMate = { outer: number; depth: number; low?: number; flange?: { radius: number; thickness: number } }
/** A head, a neck or a nose: how far in from the end, and the radius there. */
export type PlugEnds = { top: Turned; foot: Turned }

/** How far apart the two wait: while the drawing is edited, and once the worst part is made. A cap hangs higher, or it would hide the boss. */
export const PLUG_FLOAT = { pin: 10, boss: 22, release: 16, crate: 4 } as const

export type PlugShape = ReturnType<typeof plugShape>

/** The opening is drawn at its true size, and everything that is spare or missing is magnified. */
export function plugShape(body: PlugBody, factor: number, opening: number) {
  const show = exaggerate(factor, opening)

  /** Where the axis is at `share` of the way up, from 0 at the foot to 1 at the top. `angle` is the way it bends. */
  const axis = ({ ends: [top, bottom], bow = 0 }: CylinderState, angle: number) => (share: number): Vec2 => {
    const out = factor * bow * (0.5 - (2 * share - 1) ** 2)
    const at = (k: 0 | 1) => factor * (bottom[k] + (top[k] - bottom[k]) * share)
    return [at(0) + out * Math.cos(angle), at(1) + out * Math.sin(angle)]
  }

  /** The same part, turned so that it bends and leans straight across the view, where a cut shows all of it. */
  const across = (state: CylinderState): CylinderState => {
    const [top, bottom] = state.ends
    const half = Math.hypot(top[0] - bottom[0], top[1] - bottom[1]) / 2
    return { ...state, ends: [[RIGHT[0] * half, RIGHT[1] * half], [-RIGHT[0] * half, -RIGHT[1] * half]] }
  }

  return { body, factor, show, axis, across, opening }
}

/** The way across the view, as an angle on the bench. */
export const ACROSS = Math.atan2(RIGHT[1], RIGHT[0])

/** Where the foot of a pin ends up, and how far that is below the top of its opening. A boss stays where it is, and its cap comes down. */
export function plugDrop(body: PlugBody): { foot: number; far: (waits: number) => number; reach: number; waits: number } {
  const { depth, low = 0 } = body.into
  const foot = body.form === 'pin' ? body.foot ?? 0 : 0
  const reach = body.form === 'pin' ? low + depth - foot : depth
  const waits = (body.form === 'pin' && body.waits) || PLUG_FLOAT[body.form]
  return { foot, reach, waits, far: (above) => reach + above }
}

const FACTORS = [100, 50, 20, 10, 5, 2, 1]
/** The largest factor at which a part this far from the opening's own size still looks like the same part. A thicker part can take more. */
export const plugFactor = (reach: number, size = 10): number => FACTORS.find((k) => k * reach <= 4.5 * Math.sqrt(Math.max(1, size / 10)) + 1e-9) ?? 1

/** Sizes on the drawing against the opening. A size typed far away from it needs a smaller factor. */
export const sizeReach = (size: SizeLimits, opening: SizeLimits): number =>
  Math.max(opening.min - size.min, size.max - opening.min, opening.max - opening.min)

/**
 * How much of a part goes in before it binds, from 0 to 1. Only what is already in has to fit, and a short
 * length of a bent or leaning part takes less room than the whole of it.
 */
export function howFarIn({ size, ends: [a, b], bow = 0 }: CylinderState, opening: number, square: boolean): number {
  const room = opening - size
  if (room < -1e-9) return 0
  const lean = square ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0
  // Some of the room goes to the lean, by the length that is in, and some to the bend, by the square of that.
  if (bow < 1e-9) return lean < 1e-9 ? 1 : Math.min(1, Math.max(0, room) / lean)
  return Math.min(1, (Math.sqrt(lean * lean + 4 * bow * Math.max(0, room)) - lean) / (2 * bow))
}

/** Every height at which a bent part is drawn, as shares of its length. */
export const BENDS = 28
