import { boreHold, controlsOn, type Part, type PatternHold, patternHold, requireFeature, type Segment, type Vec2, zoneDiameter } from '../../engine'
import { axisFrames, exampleState } from '../../stage/example'
import type { ScrewLook } from '../../stage/screw-scenery'
import type { ScrewShape } from '../../stage/screw-shape'
import { type PlateMade, plateRest, type PlateView } from './plate-body'

/** What the as-made rules are varying: where the threads point, or one of the views every flat part has. */
export type ScrewView = 'screws' | PlateView

export type ScrewMade = PlateMade & { reach: number; lean: number }

/** How far a loose axis and a loose zone are shown wandering, in mm on the stage. Only an illustration, since nothing limits them. */
const [LOOSE, WANDER] = [3.5, 6]

export type ScrewHold = PatternHold & { /** The ways the whole pattern can still slide, because no datum in the frame stops it. */ free: readonly string[] }

export const screwHold = (part: Part, feature: string): ScrewHold => ({ ...patternHold(part, feature), free: boreHold(part, feature).free })

/** The heights above the face that the zone runs between. Without a projected one, it is as long as the thread. */
export const zoneSpan = (segment: Segment | undefined, depth: number): readonly [number, number] => (segment?.projected === undefined ? [-depth, 0] : [0, segment.projected])

/** How far off a screw can be at the top of what it goes through, once it has crossed its zone. */
export function mostOff(segment: Segment, depth: number, cover: number): number {
  const [low, high] = zoneSpan(segment, depth)
  return high <= low ? 0 : (segment.value / 2) * (1 + (2 * Math.max(0, cover - high)) / (high - low))
}

export type ScrewLive = ReturnType<typeof readScrewLive>

/** One base that the drawing allows, with its screws in and no cover on them. */
export function readScrewLive(part: Part, feature: string, made: ScrewMade, view: ScrewView, shape: ScrewShape, opening: number | undefined, phase: number) {
  const pattern = requireFeature(part, feature, 'cylinders')
  const { depth, cover, centers: at } = shape.body
  const hold = screwHold(part, feature)
  const frames = axisFrames(part, feature)
  const segment = frames.position
  const own = view === 'screws'
  const [low, high] = zoneSpan(segment, depth)
  // A zone with no height at all is a mistake that the shop sends back. Until then it is drawn as if it had some.
  const long = Math.max(high - low, 0.5)
  const states = exampleState(pattern, frames, hold, { size: pattern.size.max, reach: made.reach, lean: made.lean, phase, loose: LOOSE / shape.factor })
  const can = (way: string) => segment !== undefined && hold.free.includes(way)
  const drift = shape.turn([can('x') ? WANDER * Math.sin(phase * 0.7 + 1.1) : 0, can('y') ? WANDER * Math.sin(phase * 0.55 + 0.8) : 0])
  const moved = ([x, y]: Vec2, i: number): Vec2 => (i < hold.covered ? [x + drift[0], y + drift[1]] : [x, y])
  const axes = own
    ? states.map((state, i) => { const axis = shape.axis(i, state, low + long, long); return { ...axis, at: moved(axis.at, i) } })
    : at.map((_, i) => shape.axis(i, { size: pattern.size.max, ends: [[0, 0], [0, 0]] }))
  const zone: ScrewLook['zone'] = own && segment && hold.located !== 'no'
    ? { radius: shape.show.length(zoneDiameter(pattern, segment, pattern.size.max)) / 2, shape: hold.located, from: low, to: low + long, at: shape.centers.slice(0, hold.covered).map(moved) } : undefined
  const front = Math.min(...shape.centers.map((c) => c[1]))
  const look: ScrewLook = {
    shape, screws: own, zone, ring: own && opening !== undefined ? shape.show.radius(opening) : undefined,
    // Cut along the row at the front, so that the zones and the threads inside the part can be seen.
    line: { through: [0, front], direction: [1, 0] },
    rest: own ? undefined : plateRest(part, shape.body.size, made, view, shape.turn),
    pose: {
      base: { axes, lift: own ? 0 : 20, aside: 0, tip: 0 },
      cover: { holes: [], outline: shape.plain, lift: 0, aside: -1 }, screws: { lift: 0, aside: 0, spin: 0, heads: false }, crate: { aside: -1 },
      mark: 0, check: 0, clash: 0, cut: own, view: 0,
    },
  }
  return { hold, look, axes, zone, cover, framed: controlsOn(part, feature).length > 0 }
}
