import { wallAround, zoneDiameter } from '../../engine'
import type { RailBody } from '../../parts/rails'
import { axisFrames } from '../../stage/example'
import { BAR, type RailPose } from '../../stage/rail-film'
import { drifted, offOf } from '../../stage/rail-shape'
import { onRail, type RailLook, RailScenery } from '../../stage/rail-scenery'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import { mm } from '../words'
import type { CloseUp, Director, Moment } from './director'
import { isBoreView, type RailMade, type RailView, readRailLive } from './rail-live'
import type { RailPlan, RailScene } from './types'

export const railDirector: Director<RailScene, RailLook> = {
  scenery: ({ body, machine }) => new RailScenery(body, machine),
  spots: ({ letters }) => [{ name: 'Far end', where: 'the far end of the bore', next: 'end' }, { name: `End ${letters.end}`, where: `end ${letters.end} of the bore, where the drill went in`, next: 'end' }],
  moment: (scene) => (scene.mode === 'live' ? liveMoment(scene) : releaseMoment(scene)),
}

/** What the lens sees, looking straight into one end. */
function glass({ pose, shape }: RailLook, i: number) {
  const { radius, up } = pose.rail.bore
  const outside = shape.body.outside.size.min / 2
  return { kind: 'hole' as const, front: true as const, center: [0, 0] as const, hole: { at: [0, up[i ? 0 : 1]] as const, radius }, outside: { at: [0, 0] as const, radius: outside }, reach: outside + 2.5 }
}

/** Places on the rail as it stands on the bench at this moment. */
function places(body: RailBody, pose: RailPose) {
  const half = body.long / 2
  const on = (u: number, v: number, z: number): Point3 => onRail(pose, body, [u, v, z])
  const { up } = pose.rail.bore
  const lastFoot = Math.max(...body.feet.at) - half
  return {
    on, home: (i: number): Point3 => on(i ? -half : half, 0, 0), bore: (i: number): Point3 => on(i ? -half : half, 0, up[i ? 0 : 1]),
    top: on(half - 12, 0, body.outside.size.min / 2), end: on(-half, 0, body.outside.size.min / 2 - 1), foot: on(lastFoot + body.feet.long / 2, body.feet.wide / 2, -body.feet.down),
    outlet: on(Math.max(...body.outlets.at) - half + body.outlets.size / 2, 0, body.outlets.up), corner: on(half, 0, body.outside.size.min / 2),
  }
}

/** The letters stand on the rail itself, or on what finds them. */
const flagsOn = ({ letters, body }: RailPlan, { on }: ReturnType<typeof places>) => [
  { letter: letters.axis, at: on(0, 0, body.outside.size.min / 2) }, { letter: letters.end, at: on(-body.long / 2, 0, body.outside.size.min / 2 - 2) },
  { letter: letters.feet, at: on(Math.max(...body.feet.at) - body.long / 2, body.feet.wide / 2 - 3, body.feet.thick - body.feet.down) },
]

function closeUps(view: RailView, { letters }: RailPlan, { corner, end, foot, outlet, on }: ReturnType<typeof places>, half: number): CloseUp[] {
  switch (view) {
    case 'outside': return [{ name: `Outside ${letters.axis}`, where: 'the outside of the rail', at: on(half - 5, 0, corner[2] - on(half - 5, 0, 0)[2]), slider: 'outside' }, { name: 'Length', where: 'the far end of the rail', at: corner, slider: 'long' }]
    case 'end': return [{ name: `End ${letters.end}`, where: `the top of end ${letters.end}`, at: end, slider: 'end' }]
    case 'feet': return [{ name: `Feet ${letters.feet}`, where: 'the corner of a foot', at: foot, slider: 'feet' }]
    default: return [{ name: 'Outlet', where: 'the last outlet', at: outlet, slider: 'outlets' }]
  }
}

function liveMoment({ part, feature, made: chosen, view: id, shape, plan }: Extract<RailScene, { mode: 'live' }>): Moment<RailLook> {
  // The act that made this scene filled in every value.
  const [made, view] = [chosen as RailMade, id as RailView]
  const look = readRailLive(part, feature, made, view, plan, shape)
  const at = places(plan.body, look.pose)
  const { position } = axisFrames(part, feature)
  const stated = position ? shape.length(position.value) / 2 : 0
  const wall = wallAround(plan.body.outside.size.min, drifted(made.size, made.off))
  const lens = (i: number): LensView => ({
    ...glass(look, i), ...(look.zone !== undefined && { zone: { radius: look.zone, stated, shape: 'round' } }),
    // The end where the drill went in says nothing about how far it has drifted.
    caption: i ? 'where the drill went in' : `${mm(made.off)} off, wall ${mm(Number(wall.toFixed(3)))}`,
  })
  return {
    look, view: 0, lens, spot: (i) => ({ now: at.bore(i), home: at.home(i) }), flags: flagsOn(plan, at),
    ...(!isBoreView(view) && { close: closeUps(view, plan, at, plan.body.long / 2) }),
    tie(note) {
      switch (note.about) {
        case 'zone': return at.on(plan.body.long / 2 + 12, 0, 0)
        case 'lean':
        case 'loose': return at.on(plan.body.long / 2 - 8, 0, look.pose.rail.bore.up[1] + look.pose.rail.bore.radius)
        case 'face': return at.end
        case 'sides': return at.foot
        case 'lengths': return at.corner
        default: return view === 'outlets' ? at.outlet : at.top
      }
    },
  }
}

function releaseMoment({ timeline, time, shape, plan, worst, drawing, scrapping }: Extract<RailScene, { mode: 'release' }>): Moment<RailLook> {
  const pose = timeline.poseAt(time)
  const { body, limit } = { ...plan }
  const now = scrapping && pose.fixture.aside > -1 ? 'scrapped' : 'worst'
  const { position } = axisFrames(drawing, body.bore.id)
  const scrap = timeline.stops.map((s) => s.step).find((s) => s.kind === 'scrap')
  const state = now === 'scrapped' && scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders[0] ?? worst.state : worst.state
  const zone = position && shape.length(zoneDiameter(body.bore, position, state.size)) / 2
  const look: RailLook = { pose, shape, zone, axes: pose.zone > 0.5 }
  const at = places(body, pose)
  // What becomes of it is only said once it has been seen.
  const told = pose.run > 0.95 || pose.cut
  const inspected = pose.zone > 0.5
  const off = mm(offOf(state))
  const caption = now === 'scrapped' ? `${off} off, ${mm(zoneDiameter(body.bore, position ?? { value: 0, diameter: true, datums: [] }, state.size) / 2)} allowed` : told ? `wall ${mm(limit + worst.margin)}, needs ${mm(limit)}` : inspected ? `${off} off, and still in the zone` : 'as the shop drilled it'
  const bad = told && now === 'worst' && worst.margin < -1e-6
  const lens = (i: number): LensView => ({
    ...glass(look, i), caption: i ? 'where the drill went in' : caption, bad: !i && bad,
    ...(inspected && zone !== undefined && { zone: { radius: zone, stated: Infinity, shape: 'round' } }),
    ...(told && now === 'worst' && !inspected && { keep: { at: [0, 0], radius: shape.keep } }),
  })
  const seated = Math.abs(pose.fixture.aside) < 0.02 && Math.abs(pose.rail.foot - BAR) < 0.5
  return {
    look, view: pose.view, lens, tie: () => undefined,
    spot: (i) => (Math.abs(pose.rail.aside) >= 1 ? undefined : { now: at.bore(i), home: at.home(i) }),
    ...(seated && { flags: flagsOn(plan, at) }),
  }
}
