import { type CylinderState, featureBounds, type Part, patternHold, requireFeature, standBolts, type Vec2, zoneDiameter } from '../../engine'
import { axisFrames, bodyLimits, exampleState } from '../../stage/example'
import { exampleThickness } from '../../stage/thickness'
import type { Exaggeration } from '../../stage/exaggerate'
import type { Body, Bounds } from '../../stage/plate-scenery'
import { HEIGHTS, type Pose } from '../../stage/timeline'

/** With bolts, the part goes over a second one like itself, and the bolts stand in that. */
type Setting = { alone?: boolean | undefined; bolted?: boolean | undefined }

/** What the as-made rules are varying: size and place, size and lean, the seating face with the thickness, or the outline. */
export type View = 'place' | 'lean' | 'face' | 'outline'

/** The one example part that the as-made rules describe. Everything but the size is a share of what the drawing allows. */
export type Made = {
  size: number
  reach: number
  lean: number
  /** How far the seating face bows, from 0 for flat to 1. */
  face: number
  /** How thick the plate is, from 0 for the thinnest to 1. */
  thick: number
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
  const { half } = exampleThickness(part, 0, 0) ?? { half: 0 }
  const k = { face: bodyFactor(limits.face), outline: bodyFactor(limits.outside + limits.inside), thick: bodyFactor(2 * half) }
  const bounds: Bounds = view === 'face' ? { face: k.face * limits.face, top: k.thick * half }
    : view === 'outline' ? { outline: { outside: k.outline * limits.outside, inside: k.outline * limits.inside } }
    : { ...(zone && { zone }), ...(clear && { clear }) }
  return { part, pattern, hold, frames, zone, clear, limits, k, bounds, view }
}

/** The example part where the stage should draw it, with the base below unless `alone`. */
export function livePose(live: Live, made: Made, show: Exaggeration, phase: number, { alone = false, bolted = false }: Setting = {}): { pose: Pose; body: Body } {
  const { pattern, hold, frames, limits, k, view } = live
  const states = exampleState(pattern, frames, hold, { size: made.size, reach: made.reach, lean: made.lean, phase, loose: LOOSE })
  const draw = (list: readonly CylinderState[]) => list.map((state, i) => show.cylinder(pattern.centers[i] as Vec2, state))
  // The other plate is made to the same drawing. It is shown off the other way, which leaves the bolts the least room.
  const under = states.map(({ size, ends }): CylinderState => ({ size, ends: [[-ends[1][0], -ends[1][1]], [-ends[0][0], -ends[0][1]]] }))
  const bolts = standBolts(pattern.centers, states, under, show.reference, { x: 0, y: 0, rotation: 0 })
  return {
    pose: {
      cover: { holes: draw(states), lift: alone ? 22 : HEIGHTS.float, aside: 0, shift: [0, 0], turn: 0, tip: 0 },
      base: bolted
        ? { pins: draw(bolts), holes: draw(under), aside: 0 }
        : { pins: pattern.centers.map((c) => ({ top: c, bottom: c, radius: show.radius(show.reference) })), aside: alone ? 1 : 0 },
      gauge: { radius: 0, rise: 0, aside: -1 }, crate: { aside: -1 }, mark: 0, cut: false, view: 0, clash: 0, left: 6,
    },
    // These errors have factors of their own, so each is only drawn in the view that says what it is.
    body: {
      face: view === 'face' ? k.face * limits.face * made.face : 0,
      top: view === 'face' ? k.thick * (exampleThickness(live.part, made.thick, made.face * limits.face)?.off ?? 0) : 0,
      outline: view === 'outline' ? k.outline * made.outline * (made.outline > 0 ? limits.outside : limits.inside) : 0,
    },
  }
}
