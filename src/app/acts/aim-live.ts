import { boreHold, type CylinderState, missOf, type Part, type Vec2 } from '../../engine'
import type { AimLook } from '../../stage/aim-scenery'
import type { BuiltShape } from '../../stage/built-shape'
import { type BuiltMade, type BuiltView, phaseToward, readBuiltLive } from './built-live'
import type { AimPlan } from './types'

/** The part against its stops, the part at work with its beam on, and the rest of the part. */
export type AimView = Exclude<BuiltView, 'datum'> | 'machine'

export type AimLive = {
  state: CylinderState
  /** Whether the frames say where the bore is and which way it points. Without that, the beam can land anywhere. */
  held: boolean
  /** Where the beam lands, from the middle of its mark, on the drawing. */
  miss: Vec2
  look: AimLook
}

/** To the side of the machine that is worst to miss by: to the right as that is seen, which is to the left on the drawing. */
const WORST: Vec2 = [-1, 0]

export const missBy = ([x, y]: Vec2) => Math.hypot(x, y)

export const isHeld = (part: Part, feature: string): boolean => {
  const { zone, free, square } = boreHold(part, feature)
  return zone === 'round' && free.length === 0 && square
}

/** The example part where the stage should draw it. */
export function readAimLive(part: Part, feature: string, made: BuiltMade, view: AimView, plan: AimPlan, shape: BuiltShape, phase: number): AimLive {
  const held = isHeld(part, feature)
  const runs = view === 'machine'
  // In the machine it stands still, off the worst way, unless nothing holds it.
  const at = runs ? phaseToward(WORST) + (held ? 0 : phase) : phase
  const { look: built, state } = readBuiltLive(part, feature, made, runs ? 'place' : view, plan, shape, at)
  const miss = missOf(state, plan.depth, plan.distance)
  const pose: AimLook['pose'] = { machine: { aside: runs ? 0 : 1 }, source: runs ? 0 : 1, beam: runs ? 1 : 0, start: 1, run: 0, fate: 'works', clash: 0, check: 0, wide: runs ? 1 : 0, cut: false, view: 0 }
  if (!runs) return { state, held, miss, look: { built, shape, pose, miss } }
  const { foot } = plan.machine.holds
  return {
    state, held, miss,
    look: {
      shape, pose, miss,
      built: { ...built, axes: [], zones: [], pose: { ...built.pose, part: { ...built.pose.part, lift: foot }, stops: { long: undefined, end: undefined }, fixture: { aside: 1 } } },
    },
  }
}
