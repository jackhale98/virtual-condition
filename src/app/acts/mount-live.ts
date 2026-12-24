import { type Axis, boreHold, type CylinderState, type Part, patternHold, requireFeature, type Skew, skewShift, type Vec2, zoneDiameter } from '../../engine'
import { axisFrames, exampleState } from '../../stage/example'
import { AXIS_OF, type MountPose, type MountSeat } from '../../stage/mount-film'
import type { MountLook } from '../../stage/mount-scenery'
import { contact, drawnSkew, drawnTurn, holeIn, type Made, type MountShape, MOUNT, type Turn } from '../../stage/mount-shape'
import type { Point3 } from '../../stage/stage'
import { middle, phaseToward } from './built-live'
import { builtRest } from './built-rest'
import { type PlateMade, type PlateView, USUAL_PLATE, valueOn } from './plate-body'
import type { MountPlan } from './types'

/** How it lies when it is measured, how it lies where it is used, and the rest of the part. */
export type MountView = 'measured' | 'wing' | PlateView
export type MountMade = PlateMade & { size: number; reach: number; lean: number; /** Where the side behind is, from -1 for furthest in to 1. Only for a part where that is a datum. */ behind: number }
export const isLying = (view: MountView): view is 'measured' | 'wing' => view === 'measured' || view === 'wing'

export const usualMount = (part: Part, feature: string): MountMade =>
  ({ ...USUAL_PLATE, size: middle(requireFeature(part, feature, 'cylinders').size), reach: 1, lean: boreHold(part, feature).square ? 0 : 1, behind: 1 })

const SEATS = ['face', 'long', 'end'] as const
/** Which of the three supports the player's frame names, in its order. */
export function seatsOf(part: Part, feature: string, { letters }: MountPlan): MountSeat[] {
  const named = axisFrames(part, feature).position?.datums.map((d) => d.letter) ?? []
  return [...new Set(named.flatMap((letter) => SEATS.filter((s) => letters[s] === letter || (s === 'long' && letters.behind === letter))))]
}
/** Whether its frame starts from the side behind, and not from its long side. */
export function fromBehind(part: Part, feature: string, { letters: { long, behind } }: MountPlan): boolean {
  const first = axisFrames(part, feature).position?.datums.map((d) => d.letter).find((l) => l === long || l === behind)
  return first !== undefined && first === behind
}
/** How far that side may be out, and in. */
export const behindRoom = (part: Part): number => valueOn(part, part.features.find((f) => f.kind === 'plane' && f.behind !== undefined)?.id, 'profile-of-a-surface') / 2

/** How far the bracket, and how far its hole, drifts where nothing holds it. In mm on the stage. */
const [DRIFT, LOOSE] = [4.5, 5]
const STILL: Turn = [0, 0, 0]

export type MountLive = {
  seats: MountSeat[]
  /** Whether it is held by the side behind, in place of its long side. */
  far: boolean
  state: CylinderState
  /** Whether the frame holds the bracket well enough to say where its hole is on the wing. */
  held: boolean
  /** The largest pin that goes straight down this one where it has to, in real mm. */
  room: number | undefined
  look: MountLook
}

/** The example bracket where the stage should draw it. */
export function readMountLive(part: Part, feature: string, made: MountMade, view: MountView, plan: MountPlan, shape: MountShape, phase: number): MountLive {
  const pattern = requireFeature(part, feature, 'cylinders')
  const { position } = axisFrames(part, feature)
  const hold = boreHold(part, feature)
  const seats = seatsOf(part, feature, plan)
  const far = fromBehind(part, feature, plan)
  const every = [...seats, ...SEATS.filter((s) => !seats.includes(s))]
  const order = every.map((s): Axis => AXIS_OF[s])
  const held = hold.zone !== 'no' && hold.free.length === 0 && hold.square

  // Most of what its frame allows the end is spent along its length, which is what turns the bracket, and the rest through the thickness.
  const { sides } = shape
  const skew: Skew = { long: made.long * sides.long.within, end: 0.3 * made.end * sides.end.within, turn: 0.7 * made.end * sides.end.within }
  const [top, bottom] = skewShift({ sides, order, center: pattern.centers[0] ?? [0, 0] }, skew)
  const most = Math.hypot(...top) >= Math.hypot(...bottom) ? top : bottom
  // The hole is off the same way as the bracket is, or straight across the view.
  const way = phaseToward(Math.hypot(...most) > 1e-6 ? most : [0, 1])
  const [state = { size: made.size, ends: [[0, 0], [0, 0]] }] = exampleState(pattern, axisFrames(part, feature), patternHold(part, feature),
    { size: made.size, reach: made.reach, lean: made.lean, phase: way + 0.5 * Math.sin(phase * 0.7), loose: LOOSE / shape.factor })

  const has = (seat: MountSeat) => seats.includes(seat)
  const drift = (k: number) => Math.sin(phase * (0.7 - 0.12 * k) + 1.1 + k)
  const drawn = drawnSkew(shape, plan.letters.behind === undefined ? skew : { ...skew, behind: made.behind * behindRoom(part) })
  // A turn that neither of its two supports stops is as loose as the bracket itself.
  const free: Turn = [has('face') || has('long') ? 0 : 0.04, has('face') || has('end') ? 0 : 0.03, has('long') || has('end') ? 0 : 0.05]
  // The side behind is only ever drawn straight, so a part that is held by it is not turned.
  const still = far ? STILL : drawnTurn(shape, skew, order)
  const turn = still.map((a, i) => (free[i as 0 | 1 | 2] ? free[i as 0 | 1 | 2] * drift(i) : a)) as [number, number, number]
  const away: Point3 = [has('end') ? 0 : 7 + DRIFT * drift(0), has('long') ? 0 : 7 + DRIFT * drift(1), has('face') ? 0 : 12 + 3 * drift(2)]
  // The bracket drifts with its hole in it, so where that is on the bracket itself has nothing to do with the drifting.
  const ends = state.ends.map(([x, y]): Vec2 => [x * shape.factor, y * shape.factor]) as [Vec2, Vec2]
  const bracket: Made = { skew: drawn, hole: holeIn(shape, made.size, ends, still, contact(shape, drawn, still, far)) }

  const used = [0, 1].map((i): Vec2 => { const [e, s] = [state.ends[i as 0 | 1], [top, bottom][i] as Vec2]; return [e[0] + s[0], e[1] + s[1]] })
  const room = held ? made.size - 2 * Math.max(...used.map((e) => Math.hypot(...e))) : undefined
  const wing = view === 'wing'
  const base: Omit<MountPose, 'brackets' | 'part'> = {
    stops: { face: true, long: true, end: true }, fixture: { aside: 0 }, machine: { aside: 1 }, crate: { aside: -1 },
    start: 0, run: 0, fate: 'works', line: { at: [0, 0], through: 3, deep: 0 }, zone: false, touch: 0, clash: 0, check: 0, largest: undefined, wide: 0, cut: false, view: 0, left: 6,
  }
  const lift = { state, lift: 0, aside: 0 }
  if (!isLying(view)) {
    // Something that lies still, with only the errors that this view is about.
    const plain: Made = { skew: { long: 0, end: 0, turn: 0 }, hole: { ...shape.hole(0, { size: made.size, ends: [[0, 0], [0, 0]] }) } }
    return { seats, far, state, held, room, look: {
      shape, pose: { ...base, brackets: [{ made: plain, turn: STILL, away: [0, 0, 26], foot: MOUNT.base, aside: 0 }], part: lift },
      rest: builtRest(part, made, view, { layers: shape.body.layers, depth: shape.depth, toStage: shape.toStage }),
    } }
  }
  const [center = [0, 0] as Vec2] = shape.centers
  return {
    seats, far, state, held, room,
    look: {
      shape,
      pose: {
        ...base, part: lift, touch: 0.8,
        ...(!wing && { stops: { face: has('face'), long: has('long') && !far, end: has('end') }, behind: far }),
        ...(wing && { stub: { pin: shape.pin / 2 }, clash: room !== undefined && room < shape.pin - 1e-6 ? 1 : 0 }),
        brackets: [{ made: bracket, turn: wing ? STILL : turn, away: wing ? [0, 0, 0] : away, foot: MOUNT.base, aside: 0, ...(far && !wing && { far }) }],
      },
      ...(!wing && position && hold.zone !== 'no' && { zone: { at: center, radius: (shape.factor * zoneDiameter(pattern, position, made.size)) / 2, shape: hold.zone, short: false } }),
    },
  }
}
