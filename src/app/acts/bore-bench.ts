import { toHundredth } from '../../drawing/format'
import type { Vec2 } from '../../engine'
import type { BorePose } from '../../stage/bore-film'
import { type BoreLook, boreScenery } from '../../stage/bore-scenery'
import { BORE_HEIGHTS, boreDepth } from '../../stage/bore-shape'
import type { Circle } from '../../stage/exaggerate'
import type { Point3 } from '../../stage/stage'
import { RIGHT } from '../../stage/view'
import type { LensView } from '../Lens'
import { mm } from '../words'
import { type BoreMade, type BoreView, readBoreLive } from './bore-live'
import type { CloseUp, Director, Moment } from './director'
import { plateCloseUps, type PlateView } from './plate-body'
import type { BorePlan, BoreScene } from './types'

const { base: BASE, stops: STOPS } = BORE_HEIGHTS

export const boreDirector: Director<BoreScene, BoreLook> = {
  scenery: ({ body }) => boreScenery(body),
  spots: () => [{ name: 'Top of the bore', where: 'the top of the bore', next: 'end' }, { name: 'Bottom', where: 'the bottom of the bore', next: 'end' }],
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** The two ends of the bore as circles, the one the lens looks at first. */
const endsOf = ({ part: { hole } }: BorePose, i: number): [Circle, Circle] => {
  const [top, bottom] = [{ at: hole.top, radius: hole.radius }, { at: hole.bottom, radius: hole.radius }]
  return i ? [bottom, top] : [top, bottom]
}

/** What the lens sees of the part itself, at one end of the bore. */
function glass({ pose, shape }: BoreLook, i: number) {
  const [hole, far] = endsOf(pose, i)
  const leans = Math.hypot(hole.at[0] - far.at[0], hole.at[1] - far.at[1]) > 0.05
  return { kind: 'hole' as const, center: shape.center, hole, ...(leans && { far }), ...(shape.outer && { outside: { at: [0, 0] as Vec2, radius: pose.part.outer }, reach: pose.part.outer + 2.5 }) }
}

/** The letters of the datums, on whatever finds each one. */
function flags({ body, letters }: BorePlan, toStage: (p: Vec2) => Vec2, face: number, outer: number): Moment<BoreLook>['flags'] {
  const put = (letter: string | undefined, at: Point3) => (letter ? [{ letter, at }] : [])
  if (body.form === 'housing') {
    const [w, h] = body.size
    const at = (p: Vec2, z: number): Point3 => [...toStage(p), z]
    return [...put(letters.face, at([w, 26], face)), ...put(letters.long, at([w * 0.62, -6], STOPS)), ...put(letters.end, at([-6, h * 0.6], STOPS))]
  }
  const side = (r: number, z: number): Point3 => [RIGHT[0] * r, RIGHT[1] * r, z]
  return [...put(letters.axis, side(outer, body.thickness + 19)), ...put(letters.shoulder, side(body.flange - 2.5, body.thickness))]
}

function moment(plan: BorePlan, look: BoreLook, lens: Moment<BoreLook>['lens'], zone?: BoreLook['zone']): Moment<BoreLook> {
  const { pose, shape } = look
  const { hole, lift, outer } = pose.part
  const depth = boreDepth(plan.body)
  const top = lift + depth
  return {
    look, view: pose.view, lens,
    spot: (i) => ({ now: [...(i ? hole.bottom : hole.top), i ? lift : top], home: [...shape.center, i ? lift : top] }),
    tie(note) {
      const out = Math.SQRT1_2 * (look.boundary ?? 0)
      const { body } = plan
      switch (note.about) {
        case 'zone': return [...(zone?.at ?? shape.center), top + (zone?.short ? 1 : 24)]
        case 'boundary': return [shape.center[0] - out, shape.center[1] - out, top + 0.6]
        case 'held': return body.form === 'housing' ? [...shape.toStage([body.size[0] * 0.9, 0]), STOPS - 2] : [-outer, 0, top - 6]
        case 'face': return body.form === 'housing' ? [...shape.toStage([body.size[0], body.size[1] * 0.12]), lift] : [-RIGHT[0] * body.flange, -RIGHT[1] * body.flange, body.thickness]
        case 'sides': return body.form === 'housing' ? [...shape.toStage([body.size[0] * 0.8, 2]), top] : undefined
        case 'outline': return body.form === 'housing' ? [...shape.toStage([body.size[0], body.size[1] * 0.3]), top] : [0, -body.flange, body.thickness]
        case 'lengths': return [-RIGHT[0] * outer, -RIGHT[1] * outer, top - 4]
        default: return [...hole.top, top]
      }
    },
  }
}

/** Where the lens looks while the rules change the rest of the part. */
function closeUps({ body, letters }: BorePlan, view: BoreView, toStage: (p: Vec2) => Vec2, lift: number, outer: number): CloseUp[] | undefined {
  if (view === 'place' || view === 'lean') return undefined
  if (body.form === 'housing') return plateCloseUps(view as PlateView, body.size, letters, (p, at) => [...toStage(p), at === 'top' ? lift + body.thickness : lift])
  const side = (r: number, z: number): Point3 => [RIGHT[0] * r, RIGHT[1] * r, z]
  const end = body.thickness + body.height
  if (view === 'boss') return [
    { name: 'Boss', where: 'the end of the boss', at: side(outer, end), slider: 'height' }, { name: 'Boss', where: 'the side of the boss', at: side(outer, body.thickness + body.height / 2), slider: 'boss' },
  ]
  if (view === 'flange') return [{ name: 'Flange', where: 'the rim of the flange', at: side(body.flange, body.thickness), slider: 'off' }, { name: 'Flange', where: 'the other side of the flange', at: side(-body.flange, body.thickness), slider: 'flange' }]
  return [{ name: `Shoulder ${letters.shoulder ?? ''}`, where: 'the high side of the shoulder', at: side(body.flange, body.thickness), slider: 'face' }, { name: 'Thickness', where: 'the low side of the shoulder', at: side(-body.flange, body.thickness), slider: 'thick' }]
}

function liveMoment({ part, feature, made: chosen, view, shape, plan, alone }: Extract<BoreScene, { mode: 'live' }>, phase: number): Moment<BoreLook> {
  // The act that made this scene filled in every value.
  const made = chosen as BoreMade
  const live = readBoreLive(part, feature, made, view as BoreView, shape, phase, alone)
  const { look, zone, hold, state, stated } = live
  const free = !zone || hold.free.length > 0
  const own = look.axis
  const lens = (i: number): LensView => {
    const off = Math.hypot(...state.ends[i ? 1 : 0])
    return {
      ...glass(look, i), zone: own && zone ? { ...zone, stated } : undefined,
      ...(look.boundary && { clear: look.boundary }),
      caption: free ? 'free to wander' : live.wall !== undefined ? `${mm(toHundredth(off))} off, wall ${mm(toHundredth(live.wall))}` : `axis ${mm(off)} off`,
    }
  }
  const { lift, outer } = look.pose.part
  // On a page of the handbook there are no stops to put B and C on.
  const stops = !alone || plan.body.form === 'nozzle'
  return { ...moment(plan, look, lens, zone), close: closeUps(plan, view as BoreView, shape.toStage, lift, outer), ...(stops && { flags: flags(plan, shape.toStage, alone ? lift : BASE, outer) }) }
}

function releaseMoment({ timeline, time, shape, plan, worst, scrapping }: Extract<BoreScene, { mode: 'release' }>): Moment<BoreLook> {
  const pose = timeline.poseAt(time)
  const look: BoreLook = { pose, shape, axis: true }
  const { margin, limit } = worst
  const { hole, outer } = pose.part
  const lens = (i: number): LensView => {
    const checking = pose.check > 0.5
    const bad = pose.clash > 0.5
    const caption = scrapping ? 'good, but scrapped' : !checking ? 'as the shop made it'
      : shape.wall !== undefined ? `wall ${mm(limit + margin)}, needs ${mm(limit)}` : `${mm(limit - margin)} off, ${mm(limit)} allowed`
    return {
      ...glass(look, i), caption, bad,
      ...(checking && shape.wall !== undefined && { keep: { at: [0, 0], radius: outer - shape.wall } }),
      ...(checking && shape.offset !== undefined && { zone: { radius: shape.show.length(shape.offset), stated: Infinity, shape: 'round' } }),
    }
  }
  const { aside } = pose.fixture
  return {
    ...moment(plan, look, lens), spot: (i) => ({ now: [...(i ? hole.bottom : hole.top), pose.part.lift + (i ? 0 : shape.depth)], home: [...shape.center, pose.part.lift + (i ? 0 : shape.depth)] }),
    ...(Math.abs(aside) < 0.02 && pose.view < 0.02 && { flags: flags(plan, shape.toStage, BASE, outer) }),
  }
}
