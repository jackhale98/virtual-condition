import { type AimLook, AimScenery } from '../../stage/aim-scenery'
import { beamPath } from '../../stage/aim-film'
import { along } from '../../stage/built-shape'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import { mm } from '../words'
import { type AimView, missBy, readAimLive } from './aim-live'
import { builtDirector, builtFlags, builtGlass, builtMoment } from './built-bench'
import { type BuiltMade, isOwn } from './built-live'
import type { Director, Moment, Spot } from './director'
import type { AimPlan, AimScene } from './types'

const BORE: Spot = { name: 'Your bore', where: 'the top of your bore', next: 'place' }
const MARK: Spot = { name: 'The mark', where: 'the mark that the beam has to hit', next: 'place' }

export const aimDirector: Director<AimScene, AimLook> = {
  scenery: (plan) => new AimScenery(plan),
  spots: () => [BORE, MARK],
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** What the lens sees of the mark, from above: where the beam lands, and the ring that it should land in. */
function markGlass({ machine: { beam }, limit }: AimPlan, { miss, shape }: AimLook, landed = true): LensView {
  const center = shape.centers[0] ?? [0, 0]
  const [x, y] = shape.turn(miss)
  const off = missBy(miss)
  const ring = limit * beam.shown
  return {
    kind: 'mark', center, ring, reach: Math.max(ring * 1.45, off * beam.shown * 1.2),
    ...(landed && { spot: { at: [center[0] + x * beam.shown, center[1] + y * beam.shown] } }),
    bad: landed && off > limit + 1e-6, caption: landed ? `the beam lands ${mm(off)} off` : 'no beam yet',
  }
}

/** Where the beam lands on the bench, or the way that it goes where the mark is not on the bench. */
function lands({ machine }: AimPlan, { built, miss, shape, pose }: AimLook): Point3 {
  const [[cx, cy] = [0, 0] as const, hole] = [shape.centers[0], built.pose.part.holes[0]]
  if (pose.machine.aside > 0.5 || !hole) return hole ? [...along(hole, 1.5), built.pose.part.lift + 1.5 * shape.depth] : [cx, cy, 0]
  const [x, y] = shape.turn(miss)
  const { upper: [, [u, v, z]] } = beamPath(machine, (h) => { const [px, py] = along(hole, h / shape.depth); return [py - cy, cx - px] }, [y * machine.beam.shown, -x * machine.beam.shown])
  return [cx - v, cy + u, z]
}

/** `first` is what the lens starts on: the mark wherever the picture is about how the bore leans. */
function moment(plan: AimPlan, look: AimLook, bore: (i: number) => LensView | undefined, first: 'bore' | 'mark', landed = true): Moment<AimLook> {
  const { shape, pose, built } = look
  const { mark } = plan.machine.beam
  const center = shape.centers[0] ?? [0, 0]
  const own = builtMoment(plan, built, bore)
  const spots = first === 'mark' ? [MARK, BORE] : [BORE, MARK]
  const isMark = (i: number) => spots[i] === MARK
  const inside = pose.machine.aside < 0.5
  return {
    look, view: pose.view, spots,
    lens: (i) => (isMark(i) ? markGlass(plan, look, landed) : bore(0)),
    spot: (i) => (isMark(i) ? { now: lands(plan, look), home: [...center, inside ? mark : built.pose.part.lift + 1.5 * shape.depth] } : own.spot(0)),
    tie(note, project) {
      if (!inside) return own.tie(note, project)
      const [hole] = built.pose.part.holes
      return note.about === 'lean' && hole ? [...along(hole, 1), built.pose.part.lift + shape.depth] : lands(plan, look)
    },
  }
}

function liveMoment({ part, feature, made, view: id, shape, plan }: Extract<AimScene, { mode: 'live' }>, phase: number): Moment<AimLook> {
  // The act that made this scene filled in every value.
  const view = id as AimView
  const live = readAimLive(part, feature, made as BuiltMade, view, plan, shape, phase)
  const { look, held } = live
  // The part itself is shown just as any other part made from pieces.
  const own = builtDirector.moment({ kind: 'built', mode: 'live', plan, shape, part, feature, made, view: view === 'machine' ? 'place' : view }, phase)
  if (view === 'machine') {
    const bore = (): LensView | undefined => { const seen = builtGlass(look.built, 0); return seen && { ...seen, caption: held ? `leans ${mm(missBy([live.state.ends[0][0] - live.state.ends[1][0], live.state.ends[0][1] - live.state.ends[1][1]]))}` : 'free to wander' } }
    return moment(plan, look, bore, 'mark')
  }
  if (!isOwn(view)) return { ...own, look }
  return { ...moment(plan, look, own.lens, view === 'lean' ? 'mark' : 'bore'), flags: own.flags, tie: own.tie }
}

function releaseMoment({ timeline, time, shape, plan, worst, zone, scrapping }: Extract<AimScene, { mode: 'release' }>): Moment<AimLook> {
  const pose = timeline.poseAt(time)
  const { state } = pose.part
  const { distance, depth } = worst
  const miss: [number, number] = [0, 1].map((k) => (state.ends[1][k] ?? 0) + (((state.ends[0][k] ?? 0) - (state.ends[1][k] ?? 0)) * distance) / depth) as [number, number]
  const look: AimLook = { shape, pose, miss, built: { pose: pose.built, shape, axes: pose.source > 0.99 ? [0] : [], zones: pose.built.zone && zone ? [zone] : [] } }
  const lit = pose.beam > 0.99
  const bore = (): LensView | undefined => {
    const seen = builtGlass(look.built, 0)
    return seen && {
      ...seen, caption: scrapping ? 'good, but scrapped' : pose.built.zone ? 'inside your zone' : 'as the shop made it',
      ...(pose.built.zone && zone && { zone: { at: zone.at, radius: zone.radius, stated: zone.radius, shape: zone.shape } }),
    }
  }
  // Until there is a beam, the lens stays on the bore.
  const now = moment(plan, look, bore, pose.source < 0.99 ? 'mark' : 'bore', lit)
  return { ...now, ...(Math.abs(pose.built.fixture.aside) < 0.02 && { flags: builtFlags(plan, look.built, 16) }) }
}
