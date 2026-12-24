import { type BoreHold, boreHold, controlsOn, type CylinderState, featureBounds, firstSegment, type Part, patternHold, requireFeature, type Vec2, wallAround, zoneDiameter } from '../../engine'
import { COLLET } from '../../stage/bore-film'
import type { BoreLook, BoreRest } from '../../stage/bore-scenery'
import { BORE_HEIGHTS, type BoreShape } from '../../stage/bore-shape'
import { axisFrames, bodyLimits, exampleState } from '../../stage/example'
import { exampleThickness } from '../../stage/thickness'
import type { Shell } from '../../stage/scenery'

/** What the as-made rules are varying. A housing has a face, sides and an outline. A nozzle has a boss, a flange and a shoulder. */
export type BoreView = 'place' | 'lean' | 'face' | 'sides' | 'outline' | 'boss' | 'flange'

/** The one example part the as-made rules describe. Everything but the two sizes is a share of what the drawing allows. */
export type BoreMade = {
  size: number
  reach: number
  lean: number
  /** The size of the boss, where there is one. */
  boss: number
  /** How far a housing's face bows, or a nozzle's shoulder tilts, from 0 to 1. */
  face: number
  /** From 0 for the thinnest to 1. */
  thick: number
  /** How far each side on a stop leans, from 0 for square to 1. */
  long: number
  end: number
  /** Where the free sides are, from -1 for furthest in to 1. */
  outline: number
  /** How tall the boss is and how large the flange, from 0 for the least to 1, then how far the flange is off the boss. */
  height: number
  flange: number
  off: number
}

const FACTORS = [100, 50, 20, 10, 5, 2, 1]
/** Nothing else is drawn beside these errors, so each can have a factor that suits it. */
export const restFactor = (limit: number): number => FACTORS.find((k) => k * limit <= 5 + 1e-9) ?? 1

/** How far a loose zone and a loose axis are shown wandering, in mm on the stage. Only an illustration, since nothing limits them. */
const [WANDER, LOOSE] = [6, 5]

/** What the locked frames and sizes allow on the rest of the part. In mm. */
export function restLimits(part: Part) {
  const value = (feature: string | undefined, name: string) => {
    const control = feature === undefined ? undefined : controlsOn(part, feature).find((c) => c.characteristic === name)
    return control ? firstSegment(control).value : 0
  }
  const plane = (normal: 'x' | 'y') => part.features.find((f) => f.kind === 'plane' && f.normal === normal)?.id
  const round = (id: string) => part.features.find((f) => f.id === id && f.kind === 'cylinders')
  const [boss, flange] = [round('boss'), round('flange')]
  return {
    ...bodyLimits(part),
    long: value(plane('y'), 'perpendicularity'), end: value(plane('x'), 'perpendicularity'),
    square: value('face', 'perpendicularity'), off: value('flange', 'position'),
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
function restOf(part: Part, made: BoreMade, view: BoreView, { body }: BoreShape): BoreRest {
  const limits = restLimits(part)
  const none: BoreRest = { top: 0, room: 0, form: 0, limit: 0, zones: [], boss: 0, bossRoom: 0 }
  if (body.form === 'nozzle') {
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

  const [w, h] = body.size
  const stage = ([x, y]: Vec2): Vec2 => [y - h / 2, w / 2 - x]
  /** The outline with its two stopped sides moved in and its two free sides moved out. */
  const outline = (long: number, end: number, out: number): Vec2[] => ([[end, long], [w + out, long], [w + out, h + out], [end, h + out]] as Vec2[]).map(stage)
  if (view === 'face') {
    const thick = exampleThickness(part, made.thick, made.face * limits.face)
    const [k, kThick] = [restFactor(limits.face), restFactor(2 * (thick?.half ?? 0))]
    return { ...none, form: k * made.face * limits.face, limit: k * limits.face, top: kThick * (thick?.off ?? 0), room: kThick * (thick?.half ?? 0) }
  }
  if (view === 'sides') {
    const [long, end] = [restFactor(limits.long) * limits.long, restFactor(limits.end) * limits.end]
    const shell = (outer: Vec2[], inner: Vec2[]): Shell => ({ outer: outer.map(stage), inner: inner.map(stage), closed: false })
    return {
      ...none, outline: { top: outline(made.long * long, made.end * end, 0), under: outline(0, 0, 0) },
      zones: [shell([[0, 0], [w, 0]], [[0, long], [w, long]]), shell([[0, 0], [0, h]], [[end, 0], [end, h]])],
    }
  }
  const k = restFactor(limits.outside + limits.inside)
  const [out, inside] = [k * limits.outside, k * limits.inside]
  const free = (by: number): Vec2[] => ([[w + by, 0], [w + by, h + by], [0, h + by]] as Vec2[]).map(stage)
  return { ...none, outline: { top: outline(0, 0, made.outline * (made.outline > 0 ? out : inside)) }, zones: [{ outer: free(out), inner: free(-inside), closed: false }] }
}
