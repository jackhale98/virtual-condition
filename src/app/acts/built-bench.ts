import type { Vec2 } from '../../engine'
import { type BuiltLook, BuiltScenery } from '../../stage/built-scenery'
import { along, BUILT_HEIGHTS } from '../../stage/built-shape'
import { GEARS_AWAY, TEETH } from '../../stage/machines/gear-pair'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import { mm } from '../words'
import { type BuiltMade, type BuiltView, isOwn, readBuiltLive } from './built-live'
import type { CloseUp, Director, Moment } from './director'
import { plateCloseUps } from './plate-body'
import type { BuiltPlan, BuiltScene } from './types'

const { base: BASE, stops: STOPS } = BUILT_HEIGHTS
const add = ([x, y]: Vec2, [u, v]: Vec2): Vec2 => [x + u, y + v]

export const builtDirector: Director<BuiltScene, BuiltLook> = {
  scenery: (plan) => new BuiltScenery(plan),
  spots: ({ letters, from }) => [
    { name: 'Your bore', where: 'the top of your bore', next: 'end' },
    ...(from === undefined ? [] : [{ name: `Bore ${letters.axis ?? ''}`, where: `the top of bore ${letters.axis ?? ''}`, next: 'end' }]),
  ],
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** What the lens sees of one bore from above. */
export function builtGlass({ pose: { part: { holes, slide } }, shape }: BuiltLook, bore: number) {
  const hole = holes[bore]
  const center = shape.centers[bore]
  if (!hole || !center) return undefined
  const [top, bottom] = [add(hole.top, slide), add(hole.bottom, slide)]
  const leans = Math.hypot(top[0] - bottom[0], top[1] - bottom[1]) > 0.05
  return { kind: 'hole' as const, center, reach: hole.radius + 8, hole: { at: top, radius: hole.radius }, ...(leans && { far: { at: bottom, radius: hole.radius } }) }
}

const boreAt = ({ own, from }: BuiltPlan, spot: number) => (spot ? from ?? own : own)

/** The letters of the datums, on whatever finds each one, or else on the part itself. */
export function builtFlags({ body, letters, from }: BuiltPlan, { pose, shape }: BuiltLook, face: number): Moment<BuiltLook>['flags'] {
  const put = (letter: string | undefined, at: Point3) => (letter ? [{ letter, at }] : [])
  const [w, h] = body.size
  const { lift, slide, holes } = pose.part
  const [long, end] = [pose.stops.long, pose.stops.end]
  const place = (p: Vec2, by: Vec2, z: number): Point3 => [...add(shape.toStage(p), by), z]
  const datum = from === undefined ? undefined : holes[from]
  const side = lift + (body.layers[0]?.to ?? 8) / 2
  // On the ends of the stops that show beside a part above them, so that a letter never seems to name a hole in the part.
  return [
    ...put(letters.face, place([w, 26], [0, 0], face)),
    ...put(letters.long, long === undefined ? place([w * 0.9, 0], slide, side) : place([w * 0.93, -6], [long, 0], STOPS)),
    ...put(letters.end, end === undefined ? place([0, h * 0.88], slide, side) : place([-6, h * 0.94], [0, end], STOPS)),
    ...(datum ? put(letters.axis, [...add(add(datum.top, slide), [0, -datum.radius - 2]), lift + shape.depth]) : []),
  ]
}

export function builtMoment(plan: BuiltPlan, look: BuiltLook, lens: Moment<BuiltLook>['lens']): Moment<BuiltLook> {
  const { pose, shape } = look
  const { holes, lift, slide } = pose.part
  const { body: { size: [w, h], layers }, from, own } = plan
  const top = lift + shape.depth
  const base = layers[0]?.to ?? shape.depth
  const on = (p: Vec2, z: number): Point3 => [...add(shape.toStage(p), slide), z]
  return {
    look, view: pose.view, lens,
    spot(i) {
      const [hole, center] = [holes[boreAt(plan, i)], shape.centers[boreAt(plan, i)]]
      return hole && center && { now: [...add(hole.top, slide), top], home: [...center, top] }
    },
    tie(note) {
      const [zone] = look.zones
      const [mine, datum] = [holes[zone?.bore ?? own], from === undefined ? undefined : holes[from]]
      const topOf = (hole: typeof mine): Point3 | undefined => hole && [...add(hole.top, slide), top]
      switch (note.about) {
        case 'zone': return zone && [...add(zone.at, slide), top + (zone.short ? 1 : 24)]
        case 'held': return pose.pin > 0 || !pose.stops.long ? topOf(datum) : [...shape.toStage([w * 0.9, 0]), STOPS - 2]
        case 'face': return on([w, h * 0.12], lift)
        case 'sides': return on([w * 0.8, 1], lift + base)
        case 'outline': return on([w, h * 0.3], lift + base)
        default: return topOf(mine)
      }
    },
  }
}

/** Where the lens looks while the rules change the rest of the part. */
function closeUps({ body, letters, from }: BuiltPlan, view: BuiltView, { pose: { part }, shape }: BuiltLook): CloseUp[] | undefined {
  if (isOwn(view)) return undefined
  const base = body.layers[0]?.to ?? body.thickness
  if (view !== 'datum') {
    const [w, h] = body.size
    // The thickness is measured to the top of the collars, and everything else is on the piece that the part seats with.
    return plateCloseUps(view, body.size, letters, ([x, y], at) => {
      const thick = view === 'face' && at === 'top' ? shape.centers[0] : undefined
      if (thick) return [thick[0] + 17, thick[1], part.lift + body.thickness]
      // The far corner of the outline is cut off, so the lens keeps to where there is metal.
      return [...shape.toStage(x === w && y === h ? [w, h * 0.3] : [x, y]), at === 'top' ? part.lift + base : part.lift]
    })
  }
  const hole = from === undefined ? undefined : part.holes[from]
  const center = from === undefined ? undefined : shape.centers[from]
  if (!hole || !center) return []
  const letter = letters.axis ?? ''
  const edge = (way: Vec2): Point3 => [center[0] + way[0] * hole.radius, center[1] + way[1] * hole.radius, part.lift + shape.depth]
  return [
    { name: `Bore ${letter}`, where: `the edge of bore ${letter}`, at: edge([0, -1]), slider: 'off' },
    { name: `Bore ${letter}`, where: `the other edge of bore ${letter}`, at: edge([-1, 0]), slider: 'first' },
    { name: `Axis ${letter}`, where: `axis ${letter}`, at: [...along(hole, 1), part.lift + shape.depth + 6], slider: 'tilt' },
  ]
}

function liveMoment({ part, feature, made, view: id, shape, plan, alone }: Extract<BuiltScene, { mode: 'live' }>, phase: number): Moment<BuiltLook> {
  // The act that made this scene filled in every value.
  const view = id as BuiltView
  const live = readBuiltLive(part, feature, made as BuiltMade, view, plan, shape, phase, alone)
  const { look, zone, state, first, found } = live
  const { slide } = look.pose.part
  const lens = (i: number): LensView | undefined => {
    const seen = builtGlass(look, boreAt(plan, i))
    if (!seen) return undefined
    if (i && first) {
      const off = Math.max(...first.ends.map((e) => Math.hypot(...e)))
      return { ...seen, caption: look.pose.pin ? `${plan.letters.axis ?? ''}: where all starts` : `${mm(off)} off by itself` }
    }
    const own = zone && { at: add(zone.at, slide), radius: zone.radius, stated: zone.radius, shape: zone.shape }
    const caption = found.unknown ? 'not judged yet' : found.swings ? 'free to swing' : live.free ? 'free to wander'
      : live.distance !== undefined ? `${mm(live.distance)} apart` : `axis ${mm(Math.max(...state.ends.map((e) => Math.hypot(...e))))} off`
    return { ...seen, zone: own, caption }
  }
  return { ...builtMoment(plan, look, lens), close: closeUps(plan, view, look), flags: builtFlags(plan, look, alone ? look.pose.part.lift : BASE) }
}

function releaseMoment({ timeline, time, shape, plan, worst, zone, scrapping }: Extract<BuiltScene, { mode: 'release' }>): Moment<BuiltLook> {
  const pose = timeline.poseAt(time)
  const { pair, from, own } = plan
  const { holes, slide, lift } = pose.part
  const [near, far] = [worst.basic - shape.length(worst.limit), worst.basic + shape.length(worst.limit)]
  const look: BuiltLook = {
    pose, shape, axes: holes.map((_, i) => i), zones: pose.zone && zone ? [zone] : [],
    ...(from !== undefined && { strip: { from, to: own, near, far } }),
  }
  const lens = (i: number): LensView | undefined => {
    const seen = builtGlass(look, boreAt(plan, i))
    if (!seen) return undefined
    const told = pose.strip > 0.5
    const inside = pose.zone && zone && !i
    return {
      ...seen, caption: scrapping ? 'good, but scrapped' : told ? `${mm(worst.distance)} apart` : inside ? 'inside your zone' : 'as the shop made it', bad: told && pose.outside > 0.5,
      ...(inside && { zone: { at: add(zone.at, slide), radius: zone.radius, stated: zone.radius, shape: zone.shape } }),
    }
  }
  const meets = pair && pose.gears.drop < 1 && !pose.cut ? meshAt(pair.machine.teeth, [holes[pair.from], holes[pair.to]].map((h) => (h ? add(h.top, slide) : [0, 0])) as [Vec2, Vec2]) : undefined
  const { aside } = pose.fixture
  const mesh = worst.margin >= -1e-6 ? 'they mesh' : worst.distance < worst.basic ? 'they bind' : 'too much play'
  return {
    ...builtMoment(plan, look, lens),
    // While the gears are in, what counts is where their teeth meet.
    ...(meets && { close: [{ name: 'The teeth', where: 'the teeth', at: [...meets, lift + shape.depth + TEETH], slider: '', caption: mesh }] }),
    ...(Math.abs(aside) < 0.02 && pose.view < 0.02 && pose.gears.drop > GEARS_AWAY - 1 && { flags: builtFlags(plan, look, BASE) }),
  }
}

/** Where the two gears touch: the line between their shafts, shared out as their teeth are. */
function meshAt([a, b]: readonly [number, number], [p, q]: readonly [Vec2, Vec2]): Vec2 {
  const u = a / (a + b)
  return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]
}
