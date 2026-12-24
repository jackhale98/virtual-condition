import type { Vec2 } from '../../engine'
import { EDGE_HEIGHTS } from '../../stage/edge-film'
import { type EdgeLook, EdgeScenery } from '../../stage/edge-scenery'
import { clearOfStops, type EdgeShape, offsetAt } from '../../stage/edge-shape'
import { towardViewer } from '../../stage/scenery'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import type { Director, Moment } from './director'
import { plateCloseUps } from './plate-body'
import { type EdgeMade, type EdgeView, readEdgeLive } from './edge-live'
import { stepSize } from './edge-words'
import type { EdgePlan, EdgeScene } from './types'

/** Where the lens can look, as shares of the way along the edge. */
const SPOTS = [0.12, 0.5, 0.88]
const spotOn = ({ along }: EdgeShape, i: number) => Math.round((SPOTS[i] ?? 0.5) * (along.length - 1))
const { base: BASE, cover: COVER, stops: STOPS } = EDGE_HEIGHTS

export const edgeDirector: Director<EdgeScene, EdgeLook> = {
  scenery: ({ shape }) => new EdgeScenery(shape),
  spots: ({ ends: [from, to] }) => [`Near ${from}`, 'Middle', `Near ${to}`].map((name, i) => ({
    name, where: i === 1 ? 'the middle of the edge' : `the edge near ${i ? to : from}`, next: 'place',
  })),
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** Letters on the seating face and on the two stops. */
function flags({ letters, shape: { size: [w, h], toStage } }: EdgePlan, face: number): Moment<EdgeLook>['flags'] {
  const at = (p: Vec2, z: number): Point3 => [...toStage(p), z]
  return [{ letter: letters.z, at: at([w, 30], face) }, { letter: letters.y, at: at([w * 0.62, -6], STOPS) }, { letter: letters.x, at: at([-6, h * 0.6], STOPS) }]
}

function liveMoment({ part, feature, made, view, shape, plan, alone }: Extract<EdgeScene, { mode: 'live' }>, phase: number): Moment<EdgeLook> {
  // The act that made this scene filled in every value.
  const live = readEdgeLive(part, feature, made as EdgeMade, view as EdgeView, shape, phase, alone)
  const { look, lines, state, hold, zone } = live
  const { lift, outline } = look.pose.cover
  const top = lift + COVER
  const point = (line: readonly Vec2[], i: number, z: number): Point3 | undefined => { const p = line[i]; return p && [...shape.toStage(p), z] }
  const outer = shape.line(() => (zone.limited ? zone.outside : 0))
  const [w, h] = shape.size
  return {
    look, view: 0,
    ...(view !== 'edge' && { close: plateCloseUps(view as Exclude<EdgeView, 'edge'>, [w, h], { face: plan.letters.z, long: plan.letters.y, end: plan.letters.x }, (p, at) => [...shape.toStage(p), at === 'top' ? top : lift]) }),
    flags: flags(plan, alone ? lift : BASE),
    spot: (i) => {
      const [now, home] = [point(lines.edge, spotOn(shape, i), top), point(lines.profile, spotOn(shape, i), top)]
      return now && home && { now, home }
    },
    lens(i) {
      const at = shape.along[spotOn(shape, i)]
      if (!at) return undefined
      const off = offsetAt(state, at.station)
      const free = !zone.limited || hold.free.length > 0
      return {
        kind: 'edge', center: shape.toStage(at.at), cover: outline, profile: clearOfStops([lines.profile]).flat().map(shape.toStage), zone: lines.zone,
        // An edge that is free to wander goes further than one that is held.
        ...(free && view === 'edge' && { reach: 22 }),
        caption: view !== 'edge' ? 'as drawn' : free ? 'free to wander' : Math.abs(off) < 5e-3 ? 'on true profile' : `${Math.abs(off).toFixed(2)} ${off > 0 ? 'out' : 'in'}`,
      }
    },
    tie(note) {
      const some = (share: number) => Math.round(share * (outer.length - 1))
      switch (note.about) {
        case 'zone': return point(hold.free.length ? lines.edge : outer, some(0.3), top + 1)
        case 'loose': return point(lines.edge, some(0.16), top)
        case 'held': return [...shape.toStage([w * 0.9, 0]), STOPS - 2]
        case 'sides': return [...shape.toStage([w * 0.8, 2]), top]
        case 'face': return [...shape.toStage([w, h * 0.12]), lift]
        default: return point(lines.edge, some(0.4), top)
      }
    },
  }
}

function releaseMoment({ timeline, time, lines, worst, shape, plan, scrapping }: Extract<EdgeScene, { mode: 'release' }>): Moment<EdgeLook> {
  const pose = timeline.poseAt(time)
  const { cover, furthest, scrapped } = lines
  const { lift, slide, aside, outline } = pose.cover
  const toward = towardViewer(shape.section.direction)

  /** The strip between two edges. Where the parts are cut open, only what is left of it, a little in front of the cut. */
  const visible = (edge: readonly Vec2[]): Vec2[] => (pose.cut ? edge.slice(shape.section.index) : edge).map(shape.toStage)
    .map((p, i) => (pose.cut && i === 0 ? [p[0] + toward[0] * 0.4, p[1] + toward[1] * 0.4] : p))
  const strip = (outer: readonly Vec2[], inner: readonly Vec2[]) => [...visible(outer), ...visible(inner).reverse()]
  const stepAt = (station: number) => offsetAt(worst.part, station) - offsetAt(worst.against, station)
  const middle = stepAt(shape.along[spotOn(shape, 1)]?.station ?? 0)
  const { proud, recessed } = worst.allowed
  const beyond = middle > proud + 1e-6 ? strip(cover, furthest.out) : middle < -recessed - 1e-6 ? strip(furthest.in, cover) : undefined
  const allowed = { outer: visible(furthest.out), inner: visible(furthest.in), closed: false }
  const seated = lift <= BASE + 0.01 && aside === 0 && slide.every((d) => d < 0.01)
  const own = scrapping && scrapped && outline !== undefined ? scrapped : cover

  return {
    look: {
      pose, zones: pose.allowed > 0.5 ? [allowed] : [], profile: [], beyond: beyond ? [beyond] : [],
      section: { through: shape.section.through, toward },
    },
    view: pose.view,
    ...(pose.base.aside < 0.02 && pose.view < 0.02 && { flags: flags(plan, BASE) }),
    spot: (i) => {
      const [now, home] = [own[spotOn(shape, i)], shape.along[spotOn(shape, i)]?.at]
      return now && home && { now: [...shape.toStage(now), lift + COVER], home: [...shape.toStage(home), lift + COVER] }
    },
    lens(i): LensView | undefined {
      const at = shape.along[spotOn(shape, i)]
      if (!at) return undefined
      const step = stepAt(at.station)
      const bad = pose.clash > 0.5 && beyond !== undefined
      return {
        kind: 'edge', center: shape.toStage(at.at), cover: outline, profile: shape.along.map((p) => shape.toStage(p.at)),
        ...(seated && { housing: pose.base.outline }),
        ...(seated && pose.allowed > 0.5 && { zone: shape.strip(furthest.out, furthest.in) }),
        ...(bad && { beyond: middle > 0 ? shape.strip(cover, furthest.out) : shape.strip(furthest.in, cover) }),
        caption: scrapping ? 'matches, but scrapped' : seated ? stepSize(step) : 'as the shop made it', bad,
      }
    },
    tie: () => undefined,
  }
}
