import type { SizeLimits, SkinShape, StepLimit, Vec2 } from '../../engine'
import { skinAt } from '../skins'

/** The skin around a panel, in the air. The air comes from the left, so it meets the front edge of the panel first. */
export type WingInAir = {
  use: 'wing-in-air'
  shape: SkinShape
  /** How wide the panel is, along the wing. */
  wide: SizeLimits
  opening: { gap: number; around: number; wide: SizeLimits }
  /** How far the panel may stand above the skin next to it, or lie below it, at each of its two edges. */
  steps: { front: StepLimit; rear: StepLimit }
}

/** The same limits, as the air sees them: `into` is the most it may run into, and `down` the most it may drop off. */
export type AirSteps = { into: number; down: number }

/**
 * At the front edge the air runs into a panel that stands up. At the rear edge it runs into the skin behind one that lies
 * low. The sheet of the air only says how large either kind of step may be, so both edges have to agree on it.
 */
export function inAir({ front, rear }: WingInAir['steps']): AirSteps {
  if (front.proud !== rear.recessed || front.recessed !== rear.proud) throw new Error('A step that the air runs into has to have the same limit at both edges of the panel, and so does one that it drops off')
  return { into: front.proud, down: front.recessed }
}

const curve = ([ax, ay]: Vec2, [bx, by]: Vec2, [cx, cy]: Vec2, [dx, dy]: Vec2, steps = 14): Vec2[] => Array.from({ length: steps + 1 }, (_, i): Vec2 => {
  const t = i / steps
  const [p, q, r, s] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
  return [p * ax + q * bx + r * cx + s * dx, p * ay + q * by + r * cy + s * dy]
})

/**
 * A slice of the wing around the panel, as it is shown on the sheet and on the bench. Only its skin next to the panel is
 * on the drawings. `upper` runs from the nose back to the tail, and `lower` from there to the nose again.
 */
export function wingAround(shape: SkinShape): { upper: Vec2[]; lower: Vec2[]; floor: number } {
  const { long: l } = shape
  const [from, to, floor, nose] = [-0.3 * l, 1.6 * l, -0.2 * l, -0.49 * l]
  const top: Vec2 = [from, skinAt(shape, from)]
  const slope = (skinAt(shape, from + 1) - top[1])
  const tip: Vec2 = [nose, (top[1] + floor) / 2]
  const back: Vec2 = [to, skinAt(shape, to)]
  const tail: Vec2 = [1.76 * l, floor + 0.022 * l]
  const steps = 60
  const over = Array.from({ length: steps + 1 }, (_, i): Vec2 => { const x = from + ((to - from) * i) / steps; return [x, skinAt(shape, x)] })
  return {
    floor,
    upper: [...curve(tip, [nose, tip[1] + 0.07 * l], [from - 0.1 * l, top[1] - 0.1 * l * slope], top).slice(0, -1), ...over, ...curve(back, [1.66 * l, back[1] - 0.026 * l], [1.7 * l, tail[1] + 0.03 * l], tail, 6).slice(1)],
    lower: [[tail[0], floor], ...curve([-0.2 * l, floor], [-0.36 * l, floor], [nose, floor + 0.03 * l], tip)],
  }
}
