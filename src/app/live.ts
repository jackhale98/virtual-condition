import { featureBounds, type Part, patternHold, requireFeature, type Vec2, zoneDiameter } from '../engine'
import { axisFrames, bodyLimits, exampleState } from '../stage/example'
import type { Exaggeration } from '../stage/exaggerate'
import type { Body, Bounds } from '../stage/stage'
import { HEIGHTS, type Pose } from '../stage/timeline'
import type { View } from './words'

/** The one example part that the as-made rules describe. Everything but the size is a share of what the drawing allows. */
export type Made = {
  size: number
  reach: number
  lean: number
  /** How far the seating face bows, from 0 for flat to 1. */
  face: number
  /** Where the outline is, from -1 for the inside of its band to 1 for the outside. */
  outline: number
}

/** How far an uncontrolled axis is shown wandering, in mm. Only an illustration, since nothing limits it. */
const LOOSE = 0.35

const FACTORS = [100, 50, 20, 10, 5, 2, 1]
/** The face and the outline meet nothing while the player edits, so each can have a factor that suits it. */
export const bodyFactor = (limit: number): number => FACTORS.find((k) => k * limit <= 5 + 1e-9) ?? 1

export type Live = ReturnType<typeof readLive>

/** What the drawing allows, ready to be drawn. */
export function readLive(part: Part, feature: string, size: number, view: View, show: Exaggeration) {
  const pattern = requireFeature(part, feature, 'cylinders')
  const hold = patternHold(part, feature)
  const frames = axisFrames(part, feature)
  const segment = frames.position
  const members = Array.from({ length: hold.covered }, (_, i) => i)
  const limits = bodyLimits(part)
  const zone = segment && hold.located !== 'no'
    ? { radius: show.length(zoneDiameter(pattern, segment, size)) / 2, stated: show.length(segment.value) / 2, shape: hold.located, members, short: view === 'lean' }
    : undefined
  const inner = segment && hold.located === 'round' ? featureBounds(pattern, segment).inner.diameter : 0
  const clear = inner > 0 && view !== 'lean' ? { radius: show.radius(inner), members } : undefined
  const k = { face: bodyFactor(limits.face), outline: bodyFactor(limits.outside + limits.inside) }
  const bounds: Bounds = view === 'body'
    ? { face: k.face * limits.face, outline: { outside: k.outline * limits.outside, inside: k.outline * limits.inside } }
    : { ...(zone && { zone }), ...(clear && { clear }) }
  return { pattern, hold, frames, zone, clear, limits, k, bounds, view }
}

/** The example part where the stage should draw it, with the base below unless `alone`. */
export function livePose(live: Live, made: Made, show: Exaggeration, phase: number, alone = false): { pose: Pose; body: Body } {
  const { pattern, hold, frames, limits, k, view } = live
  const states = exampleState(pattern, frames, hold, { size: made.size, reach: made.reach, lean: made.lean, phase, loose: LOOSE })
  return {
    pose: {
      cover: { holes: states.map((s, i) => show.cylinder(pattern.centers[i] as Vec2, s)), lift: alone ? 22 : HEIGHTS.float, aside: 0, shift: [0, 0], turn: 0, tip: 0 },
      base: { pins: pattern.centers.map((c) => ({ top: c, bottom: c, radius: show.radius(show.reference) })), aside: alone ? 1 : 0 },
      gauge: { radius: 0, rise: 0, aside: -1 }, crate: { aside: -1 }, mark: 0, cut: false, view: 0, clash: 0, left: 6,
    },
    // These errors have a factor of their own, so they are only drawn in the view that says what it is.
    body: view !== 'body' ? { face: 0, outline: 0 } : { face: k.face * limits.face * made.face, outline: k.outline * made.outline * (made.outline > 0 ? limits.outside : limits.inside) },
  }
}
