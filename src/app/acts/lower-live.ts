import { boreHold, controlsOn, type CylinderPattern, type CylinderState, featureBounds, firstSegment, measuredFrom, movedOver, type Part, patternHold, patternShift, requireFeature, threadAxis, type Vec2, zoneDiameter } from '../../engine'
import { flangeOf } from '../../parts/flanges'
import { axisFrames, bodyLimits, exampleState } from '../../stage/example'
import type { LowerLook, VesselRest } from '../../stage/lower-scenery'
import type { LowerShape } from '../../stage/lower-shape'
import type { ShownAxis } from '../../stage/screw-shape'
import { exampleThickness } from '../../stage/thickness'
import { onBench } from '../../stage/view'
import { zoneSpan } from './screws-live'
import type { LowerPlan } from './types'

/**
 * What the as-made rules are varying: where the studs point, or one of the other surfaces of the flange. In `lowering`, only
 * how high the head is, over studs that are off as far as the outside of the flange is.
 */
export type LowerView = 'studs' | 'outside' | 'middle' | 'index' | 'face' | 'lowering'

/** Everything but `head` is a share of what the drawing allows. */
export type LowerMade = {
  reach: number
  lean: number
  /** How high above its seat the outlined head is held, in mm. */
  head: number
  /** How far the middle of the outside is off, and how large the outside is. */
  out: number
  wide: number
  bore: number
  square: number
  hole: number
  place: number
  face: number
  thick: number
}

/** Up to this much higher than the tips of the studs a head can be looked at, in mm. */
export const OVER = 20
/** How far a loose axis and a loose zone are shown wandering, in mm on the stage, and how far a loose pattern turns. Only an illustration, since nothing limits them. */
const [LOOSE, WANDER, SWING] = [5, 6, 0.07]

const FACTORS = [500, 200, 100, 50, 20, 10, 5, 2, 1]
/** Nothing else is drawn beside these errors, so each can have a factor that suits it. `limit` is in mm. */
export const flangeFactor = (limit: number, scale: number): number => FACTORS.find((k) => k * scale * limit <= 5 + 1e-9) ?? 1

export const vesselHold = (part: Part, feature: string) => ({ ...patternHold(part, feature), ...(({ free, turns }) => ({ free, turns }))(boreHold(part, feature)) })

/** What the locked frames allow on the other surfaces. In mm. */
export function vesselLimits(part: Part) {
  const body = flangeOf(part)
  if (!body) throw new Error(`${part.id} is not a round flange`)
  const [bore, index, outside] = [body.center, body.index, body.outside]
  const value = ({ id }: CylinderPattern, name: string) => { const c = controlsOn(part, id).find((x) => x.characteristic === name); return c ? firstSegment(c).value : 0 }
  return { bore: bore.size, square: value(bore, 'perpendicularity'), index: index.size, place: value(index, 'position'), outside: outside.size, out: value(outside, 'position'), face: bodyLimits(part).face, thick: body.thickness }
}

/** Whether the threads are placed by this feature, such as the outside of the flange, and what that says about them. */
export function placedFrom(part: Part, feature: string) {
  const { position } = axisFrames(part, feature)
  return position && measuredFrom(part, feature, position)
}

const share = ({ min, max }: { min: number; max: number }, by: number) => min + by * (max - min)

/** The other surfaces of the flange, as far from perfect as the rules of this view say. */
function restOf(part: Part, made: LowerMade, view: LowerView, shape: LowerShape): VesselRest | undefined {
  const limits = vesselLimits(part)
  const { scale } = shape
  /** A size drawn with its own factor. */
  const radius = (size: number, middle: number, k: number) => (scale * middle + k * scale * (size - middle)) / 2
  const about = ({ min, max }: { min: number; max: number }) => (min + max) / 2
  switch (view) {
    case 'studs': return undefined
    case 'lowering':
    case 'outside': {
      const { outside, out } = limits
      const at = (size: number) => shape.radius(size, about(outside))
      return { outside: { by: shape.error([(made.out * out) / 2, 0]), radius: at(share(outside, made.wide)), zone: (shape.by * out) / 2, between: [at(outside.min), at(outside.max)], quiet: view === 'lowering' } }
    }
    case 'middle': {
      const [k, kSize] = [limits.square, limits.bore.max - limits.bore.min].map((l) => flangeFactor(l, scale)) as [number, number]
      const by = (made.square * k * scale * limits.square) / 2
      return { bore: { ends: [[by, 0], [-by, 0]], radius: radius(share(limits.bore, made.bore), limits.bore.min, kSize), zone: (k * scale * limits.square) / 2 } }
    }
    case 'index': {
      const k = flangeFactor(limits.place, scale)
      return { index: { by: [made.place * k * scale * limits.place * 0.35, made.place * k * scale * limits.place * 0.357], radius: radius(share(limits.index, made.hole), limits.index.min, k), zone: (k * scale * limits.place) / 2 } }
    }
    case 'face': {
      const thick = exampleThickness(part, made.thick, made.face * limits.face)
      const [k, kThick] = [flangeFactor(limits.face, scale), flangeFactor(2 * (thick?.half ?? 0), scale)]
      return { face: { dish: made.face * k * scale * limits.face, limit: k * scale * limits.face, up: kThick * scale * (thick?.off ?? 0), room: kThick * scale * (thick?.half ?? 0) } }
    }
  }
}

const turned = ([x, y]: Vec2, by: number): Vec2 => [x * Math.cos(by) - y * Math.sin(by), x * Math.sin(by) + y * Math.cos(by)]

/** One vessel that the drawing allows, with its studs in, and the outline of the head that has to come down over them. */
export function readLower(part: Part, feature: string, made: LowerMade, view: LowerView, plan: LowerPlan, shape: LowerShape, phase: number) {
  const { lowered, opening, body: { centers } } = plan
  const { stud: size, stands, depth, through } = lowered
  const pattern = { ...requireFeature(part, feature, 'cylinders'), size: { min: size, max: size } }
  const hold = vesselHold(part, feature)
  const frames = axisFrames(part, feature)
  const segment = frames.position
  const own = view === 'studs'
  const hung = own || view === 'lowering'
  const [low, high] = zoneSpan(segment, depth)
  // A zone with no height at all is a mistake that the shop sends back. Until then it is drawn as if it had some.
  const long = Math.max(high - low, 0.5)
  const from = placedFrom(part, feature)
  const limits = vesselLimits(part)

  const goes = (view === 'outside' || view === 'lowering') && from?.by === 'outside' ? from : undefined
  const by: Vec2 = [(made.out * limits.out) / 2, 0]
  // In the other views every thread is exactly where its datums say that it belongs.
  const states: CylinderState[] = own ? exampleState(pattern, frames, hold, { size, reach: made.reach, lean: made.lean, phase, loose: LOOSE / shape.by })
    : centers.map((at) => ({ size, ends: goes ? patternShift(goes, [by, by], at) : [[0, 0], [0, 0]] }))
  const whole = hold.located !== 'no' && hold.covered === centers.length && !hold.free.length && !hold.turns

  const can = (way: 'x' | 'y') => own && segment !== undefined && hold.free.includes(way)
  const drift = onBench([can('x') ? WANDER * Math.sin(phase * 0.7 + 1.1) : 0, can('y') ? WANDER * Math.sin(phase * 0.55 + 0.8) : 0])
  const swing = own && segment !== undefined && hold.turns ? SWING * Math.sin(phase * 0.5 + 1.2) : 0
  const moved = (at: Vec2, i: number): Vec2 => { if (i >= hold.covered) return at; const [x, y] = turned(at, swing); return [x + drift[0], y + drift[1]] }
  const [up, tall] = own ? [low + long, long] : [0, depth]
  const studs = states.map((s, i): ShownAxis => { const axis = shape.axis(i, s, up, tall); return own ? { ...axis, at: moved(axis.at, i) } : axis })

  /** A head whose holes leave as little open as any legal one, and that hangs or sits as well as it can. */
  const at = hung ? made.head : 0
  const standing = states.map((s): CylinderState => ({ size, ends: [threadAxis(s, tall, stands - up), threadAxis(s, tall, -up)] }))
  const rings = states.map((): CylinderState => ({ size: opening, ends: [[0, 0], [0, 0]] }))
  const over = whole || goes ? movedOver(lowered, standing, rings, Math.min(stands, at)) : undefined
  const ghost: LowerLook['ghost'] = hung || view === 'outside' ? { ...shape.moved(over ?? { x: 0, y: 0, rotation: 0 }), at: shape.height(at), hangs: hung, ring: shape.radius(opening, size) } : undefined
  const zone: LowerLook['zone'] = own && segment && hold.located !== 'no'
    ? { radius: (shape.by * zoneDiameter(pattern, segment, size)) / 2, shape: hold.located, from: shape.height(low), to: shape.height(low + long), at: shape.homes.slice(0, hold.covered).map(moved) } : undefined
  const look: LowerLook = {
    shape, zone, ghost, rest: restOf(part, made, view, shape), line: onBench([1, 0]), studs: hung || view === 'outside', headed: false,
    pose: {
      vessel: { studs, lift: 0, aside: 0, tip: 0 }, studs: 0, head: { holes: [], lift: 0, aside: 1, slid: [0, 0], turn: 0 }, nuts: 0, machine: { aside: 0 }, crate: { aside: -1 },
      check: own ? 1 : 0, clash: 0, start: 0, run: 0, fate: 'works', cut: hung || view === 'middle', view: 0, wide: 0,
    },
  }
  return {
    hold, look, studs, zone, ghost, whole,
    /** The highest place where that head goes round a stud, in mm above the face. */
    level: Math.min(stands, at + through),
    /** How far that head has moved over, and by how much it still misses the worst stud, in mm. Negative where there is room left. */
    over: over && { by: Math.hypot(over.x, over.y), misses: over.value },
  }
}

/** The least that any hole in the head can leave open. */
export const openingOf = ({ hole, holeFrame }: LowerPlan['lowered']): number => featureBounds(hole, holeFrame).inner.diameter
