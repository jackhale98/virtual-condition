import type { Vec2 } from '../../engine'
import { outlineOf } from '../../parts/built'
import { type MountLook, MountScenery } from '../../stage/mount-scenery'
import { contact, holeAt, MOUNT, type MountShape } from '../../stage/mount-shape'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import { mm } from '../words'
import type { CloseUp, Director, Moment } from './director'
import { isLying, type MountMade, type MountView, readMountLive } from './mount-live'
import { plateCloseUps } from './plate-body'
import type { MountPlan, MountScene } from './types'

export const mountDirector: Director<MountScene, MountLook> = {
  scenery: (plan) => new MountScenery(plan),
  spots: () => [{ name: 'Your hole', where: 'the top of the hole', next: 'end' }, { name: 'Its foot', where: 'the foot of the hole', next: 'end' }],
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** Where the hole of the first bracket is on the bench, at one height of it. */
function holeOf({ pose: { brackets: [bracket] }, shape }: MountLook, u: number): Point3 {
  if (!bracket) return [0, 0, 0]
  const { made, turn, away, foot, far } = bracket
  const by = contact(shape, made.skew, turn, far)
  const [x, y, z] = holeAt(shape, made, turn, [by[0] + away[0], by[1] + away[1], by[2] + away[2]], u)
  return [x, y, z + foot]
}

/** What the lens sees of the hole from above, or from its foot up. */
function glass(look: MountLook, spot: number) {
  const { shape, pose: { brackets: [bracket] } } = look
  const radius = bracket?.made.hole.radius ?? 0
  const [here, there] = [holeOf(look, spot ? 0 : 1), holeOf(look, spot ? 1 : 0)]
  const leans = Math.hypot(here[0] - there[0], here[1] - there[1]) > 0.05
  return { kind: 'hole' as const, center: shape.centers[0] ?? [0, 0] as Vec2, reach: radius + 7, hole: { at: [here[0], here[1]] as Vec2, radius }, ...(leans && { far: { at: [there[0], there[1]] as Vec2, radius } }) }
}

/** The letters of the datums: on whatever finds each one, or on the bracket itself where the frame does not name it or where it is held up to be looked at. */
function flags({ letters }: MountPlan, { pose, shape, rest }: MountLook): Moment<MountLook>['flags'] {
  const [w, h] = shape.body.size
  const { stub, brackets: [bracket] } = pose
  const stops = rest ? { face: false, long: false, end: false } : pose.stops
  const lift = (bracket?.foot ?? 0) + (bracket?.away[2] ?? 0)
  const on = (p: Vec2, z: number): Point3 => [...shape.toStage(p), z]
  const put = (letter: string | undefined, at: Point3) => (letter ? [{ letter, at }] : [])
  return [
    ...put(letters.face, stops.face || stub ? on(stub ? [shape.flat[0] * 0.7, h + 2] : [w * 0.5, h + 8], MOUNT.base) : on([w * 0.5, h], lift)),
    ...put(letters.long, stops.long || stub ? on([shape.flat[0] * 0.55, -5], stub ? MOUNT.base + shape.depth + 5 : shape.stops) : on([shape.flat[0] * 0.55, 0], lift + shape.depth)),
    // A letter on a side is where that side is, on its stop or on the part.
    ...put(letters.behind, on([shape.flat[0] * 0.55, pose.behind && !rest ? h + 6 : h], pose.behind && !rest ? shape.stops : lift + shape.depth)),
    ...put(letters.end, stops.end || stub ? on([-5, h * 0.6], stub ? MOUNT.base + 1.7 * shape.depth : shape.stops) : on([0, h * 0.6], lift + shape.depth)),
  ]
}

function moment(look: MountLook, lens: Moment<MountLook>['lens']): Moment<MountLook> {
  const { pose, shape, zone } = look
  const [bracket] = pose.brackets
  const [w, h] = shape.body.size
  const [cx = 0, cy = 0] = shape.centers[0] ?? []
  const foot = (bracket?.foot ?? 0) + (bracket?.away[2] ?? 0)
  const top = foot + shape.depth
  const on = (p: Vec2, z: number): Point3 => [...shape.toStage(p), z]
  return {
    look, view: pose.view, lens,
    spot: (i) => ({ now: holeOf(look, i ? 0 : 1), home: [cx, cy, i ? foot : top] }),
    tie(note) {
      switch (note.about) {
        case 'zone': return zone ? [zone.at[0], zone.at[1], top + 24] : [cx, cy, top + 12]
        case 'held': return on([shape.flat[0] * 0.75, h + 3], pose.stops.face || pose.stub ? MOUNT.base - 1 : foot)
        case 'face': return on([w, h * 0.35], foot)
        case 'sides': return on([shape.flat[0] * 0.8, 1], top)
        case 'outline': return on([w, h * 0.35], top)
        default: return holeOf(look, 1)
      }
    },
  }
}

/** The place on the outline that is nearest to this one, since a lug has no corners for the lens to look at. */
function onOutline({ body }: MountShape, [x, y]: Vec2): Vec2 {
  const [base] = body.layers
  const points = base ? outlineOf(base) : []
  return points.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? b : a), points[0] ?? [0, 0])
}

function closeUps({ letters }: MountPlan, view: MountView, { shape, pose: { brackets: [bracket] } }: MountLook): CloseUp[] | undefined {
  if (isLying(view)) return undefined
  const [w, h] = shape.body.size
  const lift = (bracket?.foot ?? 0) + (bracket?.away[2] ?? 0)
  return plateCloseUps(view, [w, h], letters, ([x, y], at) => {
    // The long side is only straight as far as the lug.
    const place = view === 'sides' && x === w ? ([shape.flat[0] - 2, 0] as Vec2) : onOutline(shape, [x, y])
    return [...shape.toStage(place), at === 'top' ? lift + shape.depth : lift]
  })
}

function liveMoment({ part, feature, made, view: id, shape, plan }: Extract<MountScene, { mode: 'live' }>, phase: number): Moment<MountLook> {
  // The act that made this scene filled in every value.
  const view = id as MountView
  const { look, state, room, held } = readMountLive(part, feature, made as MountMade, view, plan, shape, phase)
  const { zone, pose } = look
  const [center = [0, 0] as Vec2] = shape.centers
  const lens = (i: number): LensView => {
    const seen = glass(look, i)
    if (pose.stub) {
      const short = room !== undefined && room < shape.pin - 1e-6
      return { ...seen, pin: { at: center, radius: shape.pin / 2 }, bad: short, caption: room === undefined ? 'could be anywhere' : `room for ⌀${mm(room)}` }
    }
    return {
      ...seen, zone: zone && { at: zone.at, radius: zone.radius, stated: zone.radius, shape: zone.shape },
      caption: held ? `axis ${mm(Math.max(...state.ends.map((e) => Math.hypot(...e))))} off` : 'free to wander',
    }
  }
  return { ...moment(look, lens), close: closeUps(plan, view, look), flags: flags(plan, look) }
}

function releaseMoment({ timeline, time, shape, plan, worst, zone, scrapping }: Extract<MountScene, { mode: 'release' }>): Moment<MountLook> {
  const pose = timeline.poseAt(time)
  const [center = [0, 0] as Vec2] = shape.centers
  const look: MountLook = { pose, shape, ...(pose.zone && { zone: { at: center, radius: zone, shape: 'round', short: false } }) }
  const lens = (i: number): LensView => {
    const seen = glass(look, i)
    const bad = pose.clash > 0.5
    // The pin is over the hole from the start of its way down, whether it gets through or not.
    const pinned = pose.start > 0.75 && !scrapping
    return {
      ...seen, bad, caption: scrapping ? 'good, but scrapped' : pinned ? `room for ⌀${mm(worst.pin + worst.margin)}` : pose.zone ? 'inside the zone' : 'as the shop made it',
      ...(pinned && { pin: { at: [center[0] + pose.line.at[0], center[1] + pose.line.at[1]] as Vec2, radius: shape.pin / 2 } }),
      ...(pose.zone && { zone: { at: center, radius: zone, stated: zone, shape: 'round' as const } }),
    }
  }
  return { ...moment(look, lens), ...(Math.abs(pose.fixture.aside) < 0.02 && pose.wide < 0.02 && { flags: flags(plan, look) }) }
}
