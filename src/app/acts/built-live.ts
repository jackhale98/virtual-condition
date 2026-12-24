import { apart, boreHold, type CylinderPattern, type CylinderState, type Freedom, type Measured, measuredFrom, type Part, patternHold, requireFeature, type SizeLimits, type Vec2, zoneDiameter, zoneShift } from '../../engine'
import { boreFactor } from '../../stage/bore-shape'
import { type BuiltShape, builtShape, BUILT_HEIGHTS } from '../../stage/built-shape'
import type { BuiltLook, BuiltRest, BuiltZone } from '../../stage/built-scenery'
import type { BuiltPose } from '../../stage/built-film'
import type { ShownCylinder } from '../../stage/exaggerate'
import { axisFrames, exampleState } from '../../stage/example'
import { GEARS_AWAY } from '../../stage/machines/gear-pair'
import type { Shell } from '../../stage/scenery'
import { offsetOutline } from '../../stage/solids'
import { exampleThickness } from '../../stage/thickness'
import { pitchRadii } from '../../parts/machines'
import { type PlateMade, plateLimits, type PlateView, restFactor, USUAL_PLATE } from './plate-body'
import type { BuiltPlan } from './types'

/** What the as-made rules are varying. `datum` is the bore that the player's own one can be measured from. */
export type BuiltView = 'place' | 'lean' | 'datum' | PlateView

/** The one example part the as-made rules describe. Everything but the two sizes is a share of what the drawing allows. */
export type BuiltMade = PlateMade & {
  size: number
  reach: number
  lean: number
  /** The same three for the bore that is a datum. */
  first: number
  off: number
  tilt: number
}

/** How far a loose zone is shown wandering, how far a loose axis, both in mm on the stage, and how far a zone swings around a datum. */
const [WANDER, LOOSE, SWING] = [6, 5, 0.16]

export const middle = ({ min, max }: SizeLimits) => (min + max) / 2
export const isOwn = (view: BuiltView): view is 'place' | 'lean' => view === 'place' || view === 'lean'

export function usualBuilt(part: Part, feature: string, { body, from }: BuiltPlan): BuiltMade {
  const size = (id: string) => middle(requireFeature(part, id, 'cylinders').size)
  const first = from === undefined ? undefined : body.bores[from]
  return { size: size(feature), reach: 1, lean: boreHold(part, feature).square ? 0 : 1, first: first ? size(first.id) : 0, off: 1, tilt: 1, ...USUAL_PLATE }
}

/** How the player's frame finds the bore. */
export type Found = {
  how: Measured
  /** It is measured from the other bore, and nothing in the frame stops the part from turning about that. */
  swings: boolean
  /** It names the other bore. */
  named: boolean
  /** The game cannot tell yet what these datums do in this order. */
  unknown: boolean
}

export function foundBy(part: Part, feature: string, { letters }: BuiltPlan): Found {
  const { position } = axisFrames(part, feature)
  const used = position?.datums.map((d) => d.letter) ?? []
  const named = letters.axis !== undefined && used.includes(letters.axis)
  const measured = position && measuredFrom(part, feature, position)
  const stops = used.some((l) => l === letters.long || l === letters.end)
  return { how: measured?.how ?? 'apart', named, swings: named && measured !== undefined && !stops, unknown: named && !measured }
}

/** One factor for both bores and their zones. */
export function builtShapeFor(part: Part, feature: string, { body, from }: BuiltPlan): BuiltShape {
  const widest = (id: string) => {
    const pattern = requireFeature(part, id, 'cylinders')
    const { position } = axisFrames(part, id)
    return position ? Math.max(...[pattern.size.min, pattern.size.max].map((s) => zoneDiameter(pattern, position, s))) / 2 : 0
  }
  const first = from === undefined ? undefined : body.bores[from]
  return builtShape(body, boreFactor(widest(feature) + (first ? widest(first.id) : 0), requireFeature(part, feature, 'cylinders').size, 10))
}

/** The state of `exampleState` turns with its phase, so this one makes it point a given way. */
const phaseToward = ([x, y]: Vec2) => (Math.atan2(y, x) - 0.6) / 0.35

/** Where the zone of the player's bore is once the other bore has been made, on the part and as drawn. */
export function zoneOf(part: Part, feature: string, { own, from }: BuiltPlan, shape: BuiltShape, how: Measured, size: number, first: CylinderState | undefined, by: Vec2 = [0, 0], short = false): BuiltZone | undefined {
  const { position } = axisFrames(part, feature)
  const center = shape.centers[own]
  const hold = boreHold(part, feature)
  if (!position || !center || hold.zone === 'no') return undefined
  const [a, b] = first && from !== undefined ? zoneShift(how, first) : [[0, 0] as Vec2, [0, 0] as Vec2]
  const [top, bottom] = [shape.turn(a), shape.turn(b)]
  const at = (k: 0 | 1) => center[k] + by[k] + shape.length((top[k] + bottom[k]) / 2)
  return {
    bore: own, at: [at(0), at(1)], lean: [shape.length(top[0] - bottom[0]), shape.length(top[1] - bottom[1])],
    radius: shape.length(zoneDiameter(requireFeature(part, feature, 'cylinders'), position, size)) / 2, shape: hold.zone, short,
  }
}

export type BuiltLive = {
  found: Found
  /** Whether the zone can wander. */
  free: boolean
  state: CylinderState
  first: CylinderState | undefined
  zone: BuiltZone | undefined
  /** Between the two axes, at the end where it is furthest from what the drawing asks for. */
  distance: number | undefined
  look: BuiltLook
}

/** The example part where the stage should draw it. `alone` leaves out whatever it goes on. */
export function readBuiltLive(part: Part, feature: string, made: BuiltMade, view: BuiltView, plan: BuiltPlan, shape: BuiltShape, phase: number, alone = false): BuiltLive {
  const { body, own, from, letters, pair } = plan
  const pattern = requireFeature(part, feature, 'cylinders')
  const datum = from === undefined ? undefined : body.bores[from]
  const found = foundBy(part, feature, plan)
  const hold = boreHold(part, feature)
  const loose = LOOSE / shape.factor
  const example = (of: CylinderPattern, id: string, { size, reach, lean }: { size: number; reach: number; lean: number }, at: number) =>
    exampleState(of, axisFrames(part, id), patternHold(part, id), { size, reach, lean, phase: at, loose })[0] as CylinderState

  // Bores measured from the edges start by coming toward each other, and one that follows the other by going away from it, as in the release.
  const [here, there] = [pattern.centers[0] ?? [0, 0], datum?.at ?? [0, 0]] as [Vec2, Vec2]
  const toward: Vec2 = [there[0] - here[0], there[1] - here[1]]
  const first = datum && example(requireFeature(part, datum.id, 'cylinders'), datum.id, { size: made.first, reach: made.off, lean: made.tilt }, phaseToward([-toward[0], -toward[1]]))
  const side = found.how === 'apart' ? 1 : -1
  const inside = example(pattern, feature, made, (datum ? phaseToward([side * toward[0], side * toward[1]]) : 0) + phase)
  const [a, b] = first ? zoneShift(found.how, first) : [[0, 0] as Vec2, [0, 0] as Vec2]
  const state: CylinderState = { ...inside, ends: [[inside.ends[0][0] + a[0], inside.ends[0][1] + a[1]], [inside.ends[1][0] + b[0], inside.ends[1][1] + b[1]]] }

  const by = shape.turn(wandering(found.swings ? undefined : hold.zone === 'no' ? [] : hold.free, phase, [-toward[0], -toward[1]]))
  const holes = body.bores.map((bore, i): ShownCylinder => (i === own ? shape.hole(i, state, by) : shape.hole(i, i === from && first ? first : { size: middle(bore.size), ends: [[0, 0], [0, 0]] })))
  const mine = isOwn(view)
  // Something nobody can judge yet has no zone to show.
  const zone = found.unknown ? undefined : zoneOf(part, feature, plan, shape, found.how, made.size, first, by, view === 'lean')
  const ends = datum && first ? apart(datum.at, here, first, state) : undefined
  const basic = Math.hypot(...toward)

  // Whatever the frame names holds the part. In the other views that is what the locked frames name.
  const used = mine ? axisFrames(part, feature).position?.datums.map((d) => d.letter) ?? [] : [letters.long, letters.end]
  const pinned = mine && found.named && from !== undefined && !alone
  const slide = pinned ? homeOn(shape, holes, from) : ([0, 0] as Vec2)
  const stop = (letter: string | undefined, at: number) => (!alone && letter !== undefined && used.includes(letter) ? at : undefined)
  const pose: BuiltPose = {
    part: { holes, lift: alone ? 22 : BUILT_HEIGHTS.float, slide, swing: 0, aside: 0, tip: 0 },
    pin: pinned ? 1 : 0, stops: { long: stop(letters.long, slide[0]), end: stop(letters.end, slide[1]) },
    fixture: { aside: alone ? 1 : 0 }, crate: { aside: -1 }, marks: { face: 0, long: 0, end: 0, axis: 0 },
    zone: false, gears: { drop: GEARS_AWAY, turn: [0, 0], egg: 0 }, clash: 0, strip: 0, outside: 0, cut: false, view: 0, left: 6,
  }
  return {
    found, state, first, zone, free: !zone || found.swings || hold.free.length > 0,
    distance: ends && (Math.abs(ends[0] - basic) >= Math.abs(ends[1] - basic) ? ends[0] : ends[1]),
    look: {
      pose, shape, axes: mine ? body.bores.map((_, i) => i) : view === 'datum' && from !== undefined ? [from] : [],
      zones: mine && zone ? [zone] : view === 'datum' && datum && from !== undefined ? datumZone(part, datum.id, from, shape, made.first) : [],
      ...(mine && pair && { pitch: { from: pair.from, to: pair.to, radii: pitchRadii(pair.machine) } }),
      ...(!mine && view !== 'datum' && { rest: builtRest(part, made, view, shape) }),
    },
  }
}

/** Where the part goes so that the middle of one of its bores is where a perfect one would be. */
export function homeOn(shape: BuiltShape, holes: readonly ShownCylinder[], bore: number): Vec2 {
  const [hole, center] = [holes[bore], shape.centers[bore]]
  return hole && center ? [center[0] - (hole.top[0] + hole.bottom[0]) / 2, center[1] - (hole.top[1] + hole.bottom[1]) / 2] : [0, 0]
}

/** On the drawing: along whatever way is free, or around the other bore, which is `arm` away. */
function wandering(free: readonly Freedom[] | undefined, phase: number, arm: Vec2): Vec2 {
  if (free) return [free.includes('x') ? WANDER * Math.sin(phase * 0.7 + 1.1) : 0, free.includes('y') ? WANDER * Math.sin(phase * 0.55 + 0.8) : 0]
  const turn = SWING * Math.sin(phase * 0.6 + 1.1)
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  // `arm` runs from the other bore to this one.
  return [arm[0] * c - arm[1] * s - arm[0], arm[0] * s + arm[1] * c - arm[1]]
}

const datumZone = (part: Part, id: string, bore: number, shape: BuiltShape, size: number): BuiltZone[] => {
  const { position } = axisFrames(part, id)
  const center = shape.centers[bore]
  return position && center ? [{ bore, at: center, lean: [0, 0], radius: shape.length(zoneDiameter(requireFeature(part, id, 'cylinders'), position, size)) / 2, shape: 'round', short: false }] : []
}

/** The rest of the part, with only the errors that this view is about. */
function builtRest(part: Part, made: BuiltMade, view: PlateView, shape: BuiltShape): BuiltRest {
  const limits = plateLimits(part)
  const none: BuiltRest = { top: 0, room: 0, form: 0, limit: 0, zones: [] }
  const { pieces, turn, depth, body: { size: [w, h] } } = shape
  if (view === 'face') {
    const thick = exampleThickness(part, made.thick, made.face * limits.face)
    const [k, kThick] = [restFactor(limits.face), restFactor(2 * (thick?.half ?? 0))]
    return { ...none, form: k * made.face * limits.face, limit: k * limits.face, top: kThick * (thick?.off ?? 0), room: kThick * (thick?.half ?? 0) }
  }
  const stage = ([x, y]: Vec2): Vec2 => turn([x - w / 2, y - h / 2])
  /** Sides B and C lie along the bottom and the left of the drawing, which are the back of the stage. */
  const [back, right] = [stage([0, 0])[0], stage([0, 0])[1]]
  const base = pieces[0]
  if (!base) return none
  const [onLong, onEnd] = [(p: Vec2) => Math.abs(p[0] - back) < 1e-6, (p: Vec2) => Math.abs(p[1] - right) < 1e-6]
  if (view === 'sides') {
    const [long, end] = [restFactor(limits.long) * limits.long, restFactor(limits.end) * limits.end]
    const lean = (p: Vec2): Vec2 => [p[0] + (onLong(p) ? made.long * long : 0), p[1] - (onEnd(p) ? made.end * end : 0)]
    const reach = (on: (p: Vec2) => boolean) => base.outline.filter(on)
    const shell = (points: readonly Vec2[], by: Vec2) => ({ shell: { outer: points, inner: points.map(([x, y]): Vec2 => [x + by[0], y + by[1]]), closed: false } satisfies Shell, from: base.from, to: base.to })
    return { ...none, outlines: [{ top: base.outline.map(lean), under: base.outline }], zones: [shell(reach(onLong), [long, 0]), shell(reach(onEnd), [0, -end])] }
  }
  const k = restFactor(limits.outside + limits.inside)
  const [out, inner] = [k * limits.outside, k * limits.inside]
  /** Every side but the two that are datums, which everything here is measured from. */
  const moved = (outline: Vec2[], by: number, datums: boolean) => offsetOutline(outline, by).map((p, i): Vec2 => {
    const was = outline[i] as Vec2
    return datums ? [onLong(was) ? back : Math.max(back, p[0]), onEnd(was) ? right : Math.min(right, p[1])] : p
  })
  const now = made.outline * (made.outline > 0 ? out : inner)
  return {
    ...none, outlines: pieces.map((p, i) => ({ top: moved(p.outline, now, !i) })),
    zones: pieces.map((p, i) => ({ shell: { outer: moved(p.outline, out, !i), inner: moved(p.outline, -inner, !i), closed: true }, from: p.from, to: Math.min(p.to, depth) })),
  }
}
