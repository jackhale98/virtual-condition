import type { SizeLimits, Vec2 } from '../../engine'
import type { HalfBody } from '../halves'

/** A drill: a motor between two halves of a housing. One half is made to the drawing, and the other as its mirror image. */
export type Drill = {
  use: 'cordless-drill'
  /** Across the motor. */
  motor: SizeLimits
  /** How much room the motor may have between the halves, straight across. */
  play: number
  /** The half that is drawn. */
  body: HalfBody
}

/** Everything on a drill that is not its housing, measured as the half is drawn. Nothing is judged by it. */
export type DrillParts = {
  /** Round things on the motor's axis, from the nose on: from where to where, and the radius at both ends. */
  nose: readonly { x: Vec2; radius: Vec2; what: 'collar' | 'chuck' | 'bit' }[]
  /** Under the foot: along it, down from it, and how far it sticks out on both sides of where the halves meet. */
  battery: { x: Vec2; y: Vec2; half: number }
  /** In front of the grip, as an outline, and how wide it is on both sides of where the halves meet. */
  trigger: { outline: Vec2[]; half: number }
}

export function drillParts({ half: { barrel, grip }, high }: HalfBody): DrillParts {
  const foot = Math.min(...grip.map((p) => p[1]))
  const on = grip.filter((p) => p[1] === foot).map((p) => p[0])
  const [x = 0, top = 0] = grip.at(-1) ?? []
  const [bx = x, by = foot] = grip.at(-2) ?? []
  /** Along the front of the grip, this far down from the barrel. */
  const front = (down: number) => x + ((bx - x) * down) / (top - by)
  const nose = barrel.to
  return {
    nose: [
      { x: [nose, nose + 9], radius: [19, 17], what: 'collar' },
      { x: [nose + 9, nose + 25], radius: [15, 15], what: 'chuck' },
      { x: [nose + 25, nose + 34], radius: [15, 7.5], what: 'chuck' },
      { x: [nose + 34, nose + 46], radius: [3, 3], what: 'bit' },
    ],
    battery: { x: [Math.min(...on) - 3, Math.max(...on) + 3], y: [foot - 26, foot], half: high + 2 },
    trigger: { outline: [[front(26) - 2, top - 26], [front(26) + 6, top - 24], [front(4) + 9, top - 4], [front(4) + 6, top - 1], [front(1) - 2, top - 1]], half: 7 },
  }
}
/** How high the motor's axis is above the bench when the drill stands on its battery. */
export const standing = (body: HalfBody): number => body.cradle.at - drillParts(body).battery.y[0]
