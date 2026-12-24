import { type BoreHold, boreHold, type CylinderState, featureBounds, type Part, patternHold, requireFeature, type Vec2, wallAround, zoneDiameter } from '../../engine'
import { COLLET } from '../../stage/bore-film'
import type { BoreLook, BoreRest } from '../../stage/bore-scenery'
import { BORE_HEIGHTS, type BoreShape } from '../../stage/bore-shape'
import { axisFrames, exampleState } from '../../stage/example'
import { exampleThickness } from '../../stage/thickness'
import { type PlateMade, plateLimits, plateRest, type PlateView, restFactor, valueOn } from './plate-body'

/** What the as-made rules are varying. A housing has a face, sides and an outline. A nozzle has a boss, a flange and a shoulder. */
export type BoreView = 'place' | 'lean' | 'face' | 'sides' | 'outline' | 'boss' | 'flange'

/** The one example part the as-made rules describe. Everything but the two sizes is a share of what the drawing allows. */
export type BoreMade = PlateMade & {
  size: number
  reach: number
  lean: number
  /** The size of the boss, where there is one. */
  boss: number
  /** How tall the boss is and how large the flange, from 0 for the least to 1, then how far the flange is off the boss. */
  height: number
  flange: number
  off: number
}

/** How far a loose zone and a loose axis are shown wandering, in mm on the stage. Only an illustration, since nothing limits them. */
const [WANDER, LOOSE] = [6, 5]

/** What the locked frames and sizes allow on the rest of the part. In mm. */
export function restLimits(part: Part) {
  const round = (id: string) => part.features.find((f) => f.id === id && f.kind === 'cylinders')
  const [boss, flange] = [round('boss'), round('flange')]
  return {
    ...plateLimits(part), square: valueOn(part, 'face', 'perpendicularity'), off: valueOn(part, 'flange', 'position'),
    ...(boss?.kind === 'cylinders' && { boss }), ...(flange?.kind === 'cylinders' && { flange }),
  }
}

export type BoreLive = { hold: BoreHold; state: CylinderState; zone: BoreLook['zone']; stated: number; wall: number | undefined; look: BoreLook }

/** The example part where the stage should draw it. `alone` leaves out whatever it goes on. */
export function readBoreLive(part: Part, feature: string, made: BoreMade, view: BoreView, shape: BoreShape, phase: number, alone = false): BoreLive {
  const pattern = requireFeature(part, feature, 'cylinders')
  const hold = boreHold(part, feature)
  const frames = axisFrames(part, feature)
  const state = exampleState(pattern, frames, patternHold(part, feature), { size: made.size, reach: made.reach, lean: made.lean, phase, loose: LOOSE / shape.factor })[0] as CylinderState
  const can = (way: 'x' | 'y') => hold.zone !== 'no' && hold.free.includes(way)
  const drift = shape.turn([can('x') ? WANDER * Math.sin(phase * 0.7 + 1.1) : 0, can('y') ? WANDER * Math.sin(phase * 0.55 + 0.8) : 0])
  const hole = shape.hole(state, drift)
  const at: Vec2 = [shape.center[0] + drift[0], shape.center[1] + drift[1]]
  const own = view === 'place' || view === 'lean'
  const segment = frames.position
  const zone = segment && hold.zone !== 'no'
    ? { at, radius: shape.show.length(zoneDiameter(pattern, segment, made.size)) / 2, shape: hold.zone, short: view === 'lean' } : undefined
  const outer = segment && hold.zone === 'round' && !hold.free.length && shape.wall !== undefined ? featureBounds(pattern, segment).outer.diameter : undefined
  const housing = shape.body.form === 'housing'
  return {
    hold, state, zone, stated: segment ? shape.show.length(segment.value) / 2 : 0,
    wall: shape.wall === undefined ? undefined : wallAround(made.boss, state),
    look: {
      shape, axis: own, zone: own ? zone : undefined,
      boundary: view === 'place' && outer !== undefined ? shape.show.radius(outer) : undefined,
      pose: {
        part: { hole, outer: shape.outer?.radius(made.boss) ?? 0, lift: !housing ? 0 : alone ? 22 : BORE_HEIGHTS.float, slide: [0, 0], aside: 0, tip: 0 },
        fixture: { aside: housing && !alone ? 0 : 1, gap: COLLET.high, open: 1 }, crate: { aside: -1 },
        marks: { face: 0, long: 0, end: 0, axis: 0, shoulder: 0 }, check: 0, clash: 0, cut: false, view: 0, left: 6,
      },
      rest: own ? undefined : restOf(part, made, view, shape),
    },
  }
}

/** The rest of the part, with only the errors that this view is about. */
function restOf(part: Part, made: BoreMade, view: Exclude<BoreView, 'place' | 'lean'>, { body, turn }: BoreShape): BoreRest {
  if (body.form === 'housing') return { ...plateRest(part, body.size, made, view as PlateView, turn), boss: 0, bossRoom: 0 }
  const limits = restLimits(part)
  const none: BoreRest = { top: 0, room: 0, form: 0, limit: 0, zones: [], boss: 0, bossRoom: 0 }
  if (view === 'boss') {
    const { height } = limits.boss ?? {}
    const half = height ? (height.max - height.min) / 2 : 0
    const k = restFactor(2 * half)
    return { ...none, boss: k * half * (2 * made.height - 1), bossRoom: k * half }
  }
  if (view === 'flange') {
    const { size } = limits.flange ?? {}
    const half = size ? (size.max - size.min) / 2 : 0
    const k = restFactor(Math.max(half, limits.off))
    const by = (k * made.off * limits.off) / 2
    return { ...none, flange: { radius: body.flange + (k * half * (2 * made.flange - 1)) / 2, at: [0.6 * by, -0.8 * by], zone: (k * limits.off) / 2 } }
  }
  const thick = exampleThickness(part, made.thick, made.face * limits.square)
  const [k, kThick] = [restFactor(limits.square), restFactor(2 * (thick?.half ?? 0))]
  return { ...none, form: k * made.face * limits.square, limit: k * limits.square, top: kThick * (thick?.off ?? 0) }
}
