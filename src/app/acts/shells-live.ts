import { controlsOn, edgeHold, type EdgeHold, type EdgeState, firstSegment, openBy, type Part, profileZone, type Vec2 } from '../../engine'
import { type EdgeAsMade, edgeMiddle, edgeZone, exampleEdge } from '../../stage/edge-example'
import type { ShownCylinder } from '../../stage/exaggerate'
import type { PinZone } from '../../stage/scenery'
import { lying, ROOMS, type ShellsPose } from '../../stage/shells-film'
import type { HalfRest, Reject, ShellsLook } from '../../stage/shells-scenery'
import { closed, type Groove, type ShellsShape, shellsShape } from '../../stage/shells-shape'
import { exampleThickness } from '../../stage/thickness'
import { restFactor, valueOn } from './plate-body'
import type { ShellsPlan } from './types'

/** What the as-made rules are varying: the groove by itself or closed around the motor, or what the locked frames hold. The pallet is there to be sorted. */
export type ShellsView = 'pallet' | 'groove' | 'closed' | 'face' | 'holes' | 'outline'
export const isOwnView = (view: ShellsView) => view === 'pallet' || view === 'groove' || view === 'closed'

/** Everything but `half` is a share of what the drawing allows. */
export type ShellsMade = EdgeAsMade & {
  /** Which half on the pallet the lens is on, counted from 1. */
  half: number
  /** From the smallest motor, 0, to the largest. */
  motor: number
  face: number
  thick: number
  /** How far the first hole leans, how far the second one is from its place, and how large both are. */
  square: number
  apart: number
  size: number
  /** Where the outside is, from -1 for furthest in to 1. */
  outline: number
}
export const USUAL_SHELLS: ShellsMade = { half: 1, place: 0, ripple: 0.5, motor: 1, face: 1, thick: 0.5, square: 1, apart: 1, size: 0.5, outline: 0 }

/** How far a groove is let wander where no datum stops it, in mm on the stage. */
const WANDER = 5
const HOLES = [50, 20, 10, 5, 2, 1]

/** What the locked frames allow on a half, in mm. */
export function halfLimits(part: Part, { body: { general, holes: [first, second] } }: ShellsPlan) {
  return {
    face: valueOn(part, part.features.find((f) => f.kind === 'plane')?.id, 'flatness'),
    square: valueOn(part, first?.id, 'perpendicularity'), apart: valueOn(part, second?.id, 'position'), outline: general / 2,
    size: first?.size ?? { min: 0, max: 0 },
  }
}
/** One factor for everything about the two holes. */
export const holesFactor = (part: Part, plan: ShellsPlan): number => { const { square, apart } = halfLimits(part, plan); return HOLES.find((k) => k * Math.max(square, apart) <= 3 + 1e-9) ?? 1 }

/** The room that this drawing's halves need in the picture, along with those on the pallet. */
export function shapeFor(part: Part, feature: string, { body, motor, rejects = [] }: ShellsPlan): ShellsShape {
  const zone = edgeZone(part, feature)
  return shellsShape(body, motor, { outside: Math.max(zone.outside, ...rejects), inside: Math.max(zone.inside, ...rejects.map((d) => -d)) })
}

/** Which of the halves on the pallet a drawing takes back. Without a zone that is held where it belongs, nothing can be measured. */
export function takenBack(part: Part, feature: string, { rejects = [] }: ShellsPlan): boolean[] {
  const frame = controlsOn(part, feature).find((c) => c.characteristic === 'profile-of-a-surface')
  if (!frame || edgeHold(part, feature).free.length) return rejects.map(() => false)
  const { outside, inside } = profileZone(firstSegment(frame))
  return rejects.map((d) => d <= outside + 1e-9 && d >= -inside - 1e-9)
}

/** How a motor of this size goes between two halves that are both this far outside their true profile. In real mm. */
export function closing({ body: { cradle: { radius } } }: Pick<ShellsPlan, 'body'>, offset: number, size: number): { room: number; play: number; open: number } {
  const room = 2 * (radius - offset)
  const all = [0, 1, 2, 3, 4].map(() => offset)
  return { room, play: Math.max(0, room - size), open: size > room + 1e-9 ? openBy(radius, [all, all], size) : 0 }
}

export type ShellsLive = {
  hold: EdgeHold
  zone: { outside: number; inside: number; limited: boolean }
  state: EdgeState
  middle: number
  /** What the motor would do between two of these. */
  fit: { size: number; room: number; play: number; open: number } | undefined
  look: ShellsLook
}

/** The example half where the stage should draw it. */
export function readShellsLive(part: Part, feature: string, made: ShellsMade, view: ShellsView, plan: ShellsPlan, shape: ShellsShape, phase: number): ShellsLive {
  const { body, motor, rejects = [] } = plan
  const { cradle } = body
  const hold = edgeHold(part, feature)
  const zone = edgeZone(part, feature)
  const pair = view === 'closed'
  const own = view === 'groove' || pair
  // Around the groove, as if its stations stood on it.
  const stations = Array.from({ length: cradle.stations }, (_, i): Vec2 => [i, 0])
  const asMade = { ...made, ripple: pair ? 0 : made.ripple }
  const state = own ? exampleEdge(stations, zone, asMade, phase) : view === 'pallet' ? shape.even(rejects[made.half - 1] ?? 0) : shape.even(0)
  const at = own ? drifting(hold, phase) : undefined
  const groove: Groove = { offsets: state, at }
  const start = lying(shape)

  const size = motor && motor.min + made.motor * (motor.max - motor.min)
  const middle = edgeMiddle(zone, asMade)
  const radius = pair && size !== undefined ? shape.drawn(size / 2) : undefined
  const pose: ShellsPose = view === 'pallet' ? { ...start, aside: 1, pallet: { aside: 0, gone: 0 }, room: ROOMS.pallet } : start
  if (radius !== undefined) {
    const [lower] = shape.arcs(groove)
    const { open, rests } = closed(lower, lower, radius)
    Object.assign(pose, { motor: { up: open > 0 ? rests : 0, off: [0, open > 0 ? 0 : rests], turn: 0 }, mate: { aside: 0, up: open }, cut: true, view: 0.62, shift: 12, room: PAIR, clash: isBad(plan, middle, size) ? 1 : 0 })
  }
  return {
    hold, zone, state, middle,
    fit: size === undefined ? undefined : { size, ...closing(plan, middle, size) },
    look: {
      pose: { ...pose, zone: own && zone.limited ? 1 : 0 }, shape, own: groove, ...(pair && { mate: groove }), motor: radius,
      zone: zone.limited ? zone : undefined, rest: own || view === 'pallet' ? undefined : restOf(part, made, view, plan),
      ...(view === 'pallet' && { rejects: sorted(part, feature, plan), picked: made.half - 1 }),
    },
  }
}
const PAIR = { width: 168, height: 122, middle: 26 }

const sorted = (part: Part, feature: string, plan: ShellsPlan): Reject[] => { const back = takenBack(part, feature, plan); return (plan.rejects ?? []).map((offset, i) => ({ offset, passes: back[i] ?? false })) }

/** Whether two halves that are both this far off stay open around this motor, or leave it too much room. */
export function isBad(plan: ShellsPlan, offset: number, size: number | undefined): boolean {
  if (size === undefined) return false
  const { play, open } = closing(plan, offset, size)
  return open > 0 || play > (plan.play ?? Infinity) + 1e-6
}

/** Where the groove goes when nothing holds its zone still: sideways, up, and at an angle. */
function drifting({ free }: EdgeHold, phase: number): Groove['at'] {
  if (!free.length) return undefined
  const can = (way: EdgeHold['free'][number], by: number) => (free.includes(way) ? by : 0)
  const [y, z] = [can('y', WANDER * Math.sin(phase * 0.6 + 1.1)), can('z', 0.8 * WANDER * Math.sin(phase * 0.45 + 0.7))]
  const [turn, tip] = [can('w', 0.8 * WANDER * Math.sin(phase * 0.52 + 1.5)), can('v', 0.7 * WANDER * Math.cos(phase * 0.4))]
  return [[y - turn, z - tip], [y + turn, z + tip]]
}

/** The half with only the errors that this view is about. */
function restOf(part: Part, made: ShellsMade, view: ShellsView, plan: ShellsPlan): HalfRest {
  const { body } = plan
  const limits = halfLimits(part, plan)
  const middle = (body.half.barrel.from + body.half.barrel.to) / 2
  const at = (i: number): Vec2 => { const [x = 0, y = 0] = body.holes[i]?.centers[0] ?? []; return [x - middle, y - body.cradle.at] }
  const plain = (i: number, radius: number): ShownCylinder => ({ top: at(i), bottom: at(i), radius })
  const nominal = (limits.size.min + limits.size.max) / 4
  const none: HalfRest = { dip: 0, limit: 0, back: 0, room: 0, out: 0, band: undefined, holes: [plain(0, nominal), plain(1, nominal)], zones: [] }
  if (view === 'face') {
    const thick = exampleThickness(part, made.thick, made.face * limits.face)
    const [k, kThick] = [restFactor(limits.face), restFactor(2 * (thick?.half ?? 0))]
    return { ...none, dip: k * made.face * limits.face, limit: k * limits.face, back: kThick * (thick?.off ?? 0), room: kThick * (thick?.half ?? 0) }
  }
  if (view === 'outline') {
    const k = restFactor(2 * limits.outline)
    return { ...none, out: k * made.outline * limits.outline, band: [k * limits.outline, k * limits.outline] }
  }
  const k = holesFactor(part, plan)
  const { min, max } = limits.size
  const radius = min / 2 + k * ((made.size * (max - min)) / 2)
  const [[bx, by], [cx, cy]] = [at(0), at(1)]
  // The first one leans from one side of its zone to the other. The second is as far off all the way down.
  const [lean, off] = [k * made.square * limits.square, (k * made.apart * limits.apart) / 2]
  const zones: PinZone[] = [{ at: [bx, by], radius: (k * limits.square) / 2, shape: 'round' }, { at: [cx, cy], radius: (k * limits.apart) / 2, shape: 'round' }]
  return {
    ...none, zones,
    holes: [{ top: [bx + lean * 0.36, by - lean * 0.36], bottom: [bx - lean * 0.34, by + lean * 0.34], radius }, { top: [cx + off * 0.6, cy + off * 0.8], bottom: [cx + off * 0.6, cy + off * 0.8], radius }],
  }
}
