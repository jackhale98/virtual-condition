import type { Vec2 } from '../../engine'
import type { Circle } from '../../stage/exaggerate'
import { type PlugLook, plugPlaces, PlugScenery } from '../../stage/plug-scenery'
import type { Point3 } from '../../stage/stage'
import { RIGHT } from '../../stage/view'
import type { LensView } from '../Lens'
import { mm } from '../words'
import type { CloseUp, Director, Moment } from './director'
import { type PlugMade, type PlugView, readPlugLive } from './plug-live'
import type { PlugPlan } from './plug-words'
import type { PlugScene } from './types'

/** The two places the lens can look at, as shares of the height. */
const placesOf = ({ body }: PlugPlan) => (body.form === 'boss' ? [1, 0] : [1, 0.5]) as [number, number]

export const plugDirector: Director<PlugScene, PlugLook> = {
  scenery: ({ body, machine }) => new PlugScenery(body, false, machine),
  spots: ({ body, called }) => (body.form === 'boss'
    ? [{ name: `Top of the ${called}`, where: `the top of the ${called}`, next: 'end' }, { name: 'Foot', where: `the foot of the ${called}`, next: 'end' }]
    : [{ name: `Top of the ${called}`, where: `the top of the ${called}`, next: 'place' }, { name: 'Middle', where: `the middle of the ${called}`, next: 'place' }]),
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** The part at one height, with where the other place on it is. The glass shows it against the whole opening, even when it stopped part of the way in. */
function glass(plan: PlugPlan, look: PlugLook, i: number) {
  const { axis, opening } = plugPlaces({ ...look, pose: { ...look.pose, within: 1 } })
  const { part, mate } = look.pose
  const [here, there] = i ? [...placesOf(plan)].reverse() as [number, number] : placesOf(plan)
  const radius = look.shape.show.radius(part.state.size)
  const [body, far]: [Circle, Circle] = [{ at: axis(here), radius }, { at: axis(there), radius }]
  const apart = Math.hypot(body.at[0] - far.at[0], body.at[1] - far.at[1]) > 0.05
  return { view: { kind: 'plug' as const, center: [0, 0] as Vec2, reach: 0.82 * look.shape.opening, body, ...(apart && { far }) }, hole: { at: opening, radius: look.shape.show.radius(mate.opening) } }
}

function moment(plan: PlugPlan, look: PlugLook, lens: Moment<PlugLook>['lens']): Moment<PlugLook> {
  const { pose, shape, envelope = 0 } = look
  const { body } = plan
  const base = body.form === 'boss' ? body.thickness : 0
  const [foot, top] = [pose.part.lift + base, pose.part.lift + base + body.length]
  const { axis } = plugPlaces(look)
  const out = shape.show.radius(pose.part.state.size)
  return {
    look, view: pose.view, lens,
    spot(i) {
      const share = placesOf(plan)[i ? 1 : 0]
      const z = foot + share * body.length
      return { now: [...axis(share), z], home: [0, 0, z] }
    },
    tie({ about }): Point3 {
      const beside = (r: number, z: number): Point3 => [-RIGHT[0] * r, -RIGHT[1] * r, z]
      switch (about) {
        // What holds the rod up hides the very top of it.
        case 'zone': return [...axis(1), top + (plan.machine?.runs === 'entering' ? -10 : 2)]
        case 'boundary': return beside(envelope, foot + body.length * 0.72)
        case 'lengths': return beside(out, top - 1)
        case 'outline': return body.form === 'boss' ? beside(body.plate, base - 3) : beside(out, foot)
        case 'face': return body.form === 'boss' ? beside(body.plate * 0.86, base) : beside(out, foot)
        default: return beside(out * 0.98, foot + body.length * 0.5)
      }
    },
  }
}

/** The letters of the datums, on whatever finds each one. */
function flags({ body, letters }: PlugPlan, lift: number): Moment<PlugLook>['flags'] {
  const side = (r: number, z: number): Point3 => [RIGHT[0] * r, RIGHT[1] * r, z]
  return body.form === 'boss' && letters.face ? [{ letter: letters.face, at: side(body.plate - 3, lift + body.thickness) }] : []
}

/** Where the lens looks while the rules change the rest of the part. */
function closeUps({ body, letters, called }: PlugPlan, view: PlugView, lift: number, out: number): CloseUp[] | undefined {
  const side = (r: number, z: number): Point3 => [RIGHT[0] * r, RIGHT[1] * r, z]
  const base = lift + (body.form === 'boss' ? body.thickness : 0)
  const rim = body.form === 'boss' ? body.plate : out
  switch (view) {
    case 'ends': return [{ name: 'Length', where: `the top end of the ${called}`, at: side(out, base + body.length), slider: 'length' }, { name: 'End', where: `the other side of that end`, at: side(-out, base + body.length), slider: 'end' }]
    case 'height': return [{ name: 'Height', where: `the top of the ${called}`, at: side(out, base + body.length), slider: 'length' }]
    case 'plate': return [{ name: 'Plate', where: 'the rim of the plate', at: side(rim, base), slider: 'off' }, { name: 'Plate', where: 'the other side of the plate', at: side(-rim, base), slider: 'plate' }]
    case 'face': return [{ name: `Face ${letters.face ?? ''}`, where: 'the edge of the face', at: side(rim, base), slider: 'face' }, { name: 'Thickness', where: 'the other edge of the face', at: side(-rim, base), slider: 'thick' }]
    default: return undefined
  }
}

function liveMoment({ part, feature, made, view, shape, plan, alone = false, inside = false }: Extract<PlugScene, { mode: 'live' }>, phase: number): Moment<PlugLook> {
  // The act that made this scene filled in every value.
  const { look, hold, state } = readPlugLive(part, feature, made as PlugMade, view as PlugView, shape, phase, { alone, inside })
  const boss = plan.body.form === 'boss'
  const lens = (i: number): LensView => {
    const lean = Math.hypot(state.ends[0][0] - state.ends[1][0], state.ends[0][1] - state.ends[1][1])
    const { view: seen, hole } = glass(plan, look, i)
    if (inside) return { ...seen, center: hole.at, opening: hole, caption: `${mm(shape.opening - state.size)} of play` }
    return {
      ...seen,
      ...(look.zone !== undefined && { zone: look.zone }), ...(look.envelope !== undefined && { envelope: look.envelope }),
      caption: boss ? (hold.upright ? `leans ${mm(lean)}` : 'free to lean') : (state.bow ?? 0) < 5e-4 ? 'straight' : `bent by ${mm(state.bow ?? 0)}`,
    }
  }
  const { lift, state: { size } } = look.pose.part
  return { ...moment(plan, look, lens), flags: flags(plan, 0), close: inside ? undefined : closeUps(plan, view as PlugView, lift, shape.show.radius(size)) }
}

function releaseMoment({ timeline, time, shape, plan, worst, scrapping }: Extract<PlugScene, { mode: 'release' }>): Moment<PlugLook> {
  const pose = timeline.poseAt(time)
  const plays = 'pins' in worst
  const needs = plays ? pose.part.state.size : worst.needs
  const look: PlugLook = { pose, shape, angle: Math.atan2(RIGHT[1], RIGHT[0]), axis: true, needs: shape.show.radius(needs), alone: false }
  const { body } = plan
  const lens = (i: number): LensView => {
    const { view, hole } = glass(plan, look, i)
    const caption = scrapping ? 'good, but scrapped' : plays ? `${mm(worst.clearance)} of play, ${mm(worst.limit)} allowed`
      : pose.check > 0.5 ? `needs ⌀${mm(worst.needs)}, gets ⌀${mm(worst.opening)}` : 'as the shop made it'
    const bad = pose.clash > 0.5
    return { ...view, caption, bad, ...(pose.within > 0.02 && { center: hole.at, opening: hole }), ...(!plays && !scrapping && pose.check > 0.5 && { envelope: look.needs, short: bad }) }
  }
  return {
    ...moment(plan, look, lens),
    ...(body.form === 'boss' && Math.abs(pose.part.aside) < 0.02 && pose.view < 0.02 && pose.part.tip < 0.02 && pose.part.lift < 0.02 && { flags: flags(plan, 0) }),
  }
}
