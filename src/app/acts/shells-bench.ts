import type { Vec2 } from '../../engine'
import { silhouetteOf } from '../../parts/halves'
import { PLATE, type ShellsPose } from '../../stage/shells-film'
import { cutAt, middleX, onPallet, onStage, type ShellsLook, ShellsScenery } from '../../stage/shells-scenery'
import type { Groove } from '../../stage/shells-shape'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import { mm } from '../words'
import type { CloseUp, Director, Moment, Spot } from './director'
import { isBad, isOwnView, readShellsLive, type ShellsMade, type ShellsView } from './shells-live'
import { depthWords } from './shells-words'
import type { ShellsPlan, ShellsScene } from './types'

const GROOVE: Spot = { name: 'Your groove', where: 'your groove, seen along it', next: 'place' }
const RIM: Spot = { name: 'The rim', where: 'the rim of your groove', next: 'place' }
const PICKED: Spot = { name: 'This half', where: 'the groove of the half you picked', next: 'place' }

export const shellsDirector: Director<ShellsScene, ShellsLook> = {
  scenery: (plan) => new ShellsScenery(plan),
  spots: () => [GROOVE, RIM],
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** What the lens sees, looking back from the nose. It turns as the half is turned over, and as the drill is rolled onto its battery. */
function glass({ shape, own, mate, motor, pose, zone }: ShellsLook, spot: 'groove' | 'rim', { together = false, rejected = false }: { together?: boolean; rejected?: boolean }): Omit<Extract<LensView, { kind: 'pair' }>, 'caption'> {
  const { body: { cradle, half: { barrel } } } = shape
  const a = (pose.roll / 2 + pose.own.over) * Math.PI
  const turn = ([s, z]: Vec2): Vec2 => [s * Math.cos(a) - z * Math.sin(a), s * Math.sin(a) + z * Math.cos(a)]
  /** The other half is the mirror image, as far away as the two stay apart. */
  const over = ([s, z]: Vec2): Vec2 => [s, pose.mate.up - z]
  const [, far] = shape.arcs(own)
  const [, upper] = mate ? shape.arcs(mate) : [far, far]
  const truth: Groove = { offsets: shape.even(0), at: own.at }
  const [, line] = shape.arcs(truth)
  const [, band] = zone ? shape.zone(zone, own.at) : []
  const [side, open] = [shape.drawn(cradle.radius), together && pose.mate.up > 1e-3 ? pose.mate.up : 0]
  const [y, z] = pose.motor.off
  const at: Vec2 = [y, z + pose.motor.up]
  const loose = together && open === 0 && rejected
  return {
    kind: 'pair', center: turn(spot === 'rim' ? [side, open / 2] : [0, together ? open / 2 : -side * 0.36]),
    reach: spot === 'rim' ? 9 + open / 2 : together ? barrel.wide / 2 + 3 + open / 2 : barrel.wide / 2 + 1,
    own: shape.across(far).map(turn), ...(together && { mate: shape.across(upper).map(over).map(turn) }),
    ...(motor !== undefined && pose.motor.up < 60 && { round: { at: turn(at), radius: motor } }),
    ...(band && { zones: (together ? [band, band.map(over)] : [band]).map((b) => b.map(turn)) }),
    ...(!together && { profiles: [line.map(turn)] }),
    ...(open > 0 && rejected && { touches: [far[0], far.at(-1), ...[upper[0], upper.at(-1)].map((p) => p && over(p))].flatMap((p) => (p ? [turn(p)] : [])) }),
    ...(loose && { room: [...far, ...upper.map(over).reverse()].map(turn) }),
  }
}

/** Places on the half as it stands on the bench at this moment. */
function places(plan: ShellsPlan, { pose, shape, own }: ShellsLook) {
  const { half: { barrel }, cradle, holes, high } = plan.body
  const middle = middleX(plan.body)
  const [near, far] = shape.arcs(own)
  const end = (pose.cut ? cutAt(plan.body) : barrel.to) - middle
  const on = (x: number, y: number, z: number): Point3 => onStage(pose, [x, y, z])
  const hole = (i: 0 | 1): Point3 => { const [x = 0, y = 0] = holes[i]?.centers[0] ?? []; return on(x - middle, y - cradle.at, 0) }
  /** On the surface of the groove at its open end: a share of the way from its rim at the top of the housing to the other one. */
  const groove = (share: number, along = 1): Point3 => { const list = along > 0.5 ? far : near; const [s = 0, z = 0] = list[Math.round(share * (list.length - 1))] ?? []; return on(along * end + (1 - along) * (cradle.from - middle), s, z) }
  const corner = silhouetteOf(plan.body).reduce((a, b) => (b[0] - b[1] > a[0] - a[1] && b[1] < cradle.at - barrel.wide ? b : a), [0, 1e3] as Vec2)
  return {
    on, hole, groove, top: on(end - 24, 0, pose.mate.up + high), foot: on(corner[0] - middle, corner[1] - cradle.at, 0), back: on(corner[0] - middle, corner[1] - cradle.at, -high),
    side: on(20, -barrel.wide / 2, 0), motor: on(end, pose.motor.off[0], pose.motor.off[1] + pose.motor.up),
  }
}

const flagsOn = ({ letters }: ShellsPlan, { hole, on }: ReturnType<typeof places>, body: ShellsPlan['body']) => {
  const lifted = ([x, y, z]: Point3): Point3 => [x, y, z + 9]
  return [{ letter: letters.face, at: lifted(on(body.half.barrel.from - middleX(body) + 4, body.half.barrel.wide / 2 - 4, 0)) }, { letter: letters.first, at: lifted(hole(0)) }, { letter: letters.second, at: lifted(hole(1)) }]
}

function closeUps(view: ShellsView, { letters }: ShellsPlan, { hole, foot, back }: ReturnType<typeof places>): CloseUp[] {
  switch (view) {
    case 'face': return [
      { name: `Face ${letters.face}`, where: `the edge of face ${letters.face}`, at: foot, slider: 'face' },
      { name: 'Thickness', where: 'the back of the half', at: back, slider: 'thick' },
    ]
    case 'holes': return [
      { name: `Hole ${letters.first}`, where: `hole ${letters.first}`, at: hole(0), slider: 'square' }, { name: `Hole ${letters.second}`, where: `hole ${letters.second}`, at: hole(1), slider: 'apart' },
      { name: 'Hole size', where: `the size of hole ${letters.second}`, at: hole(1), slider: 'size' },
    ]
    default: return [{ name: 'Outside', where: 'the corner of the foot', at: foot, slider: 'outline' }]
  }
}

function liveMoment({ part, feature, made: chosen, view: id, shape, plan }: Extract<ShellsScene, { mode: 'live' }>, phase: number): Moment<ShellsLook> {
  // The act that made this scene filled in every value.
  const [made, view] = [chosen as ShellsMade, id as ShellsView]
  const { look, hold, zone, middle, fit } = readShellsLive(part, feature, made, view, plan, shape, phase)
  const { pose } = look
  const at = places(plan, look)
  const free = !zone.limited || hold.free.length > 0
  if (view === 'pallet') {
    const count = plan.rejects?.length ?? 0
    const spot = onPallet(pose, shape, made.half - 1, count, true)
    const passes = look.rejects?.[made.half - 1]?.passes
    return {
      look, view: 0, spots: [PICKED], spot: () => ({ now: spot, home: spot }),
      lens: () => ({ ...glass({ ...look, zone: free ? undefined : look.zone }, 'groove', {}), caption: `${depthWords(plan.rejects?.[made.half - 1] ?? 0)}, ${passes ? 'taken back' : 'turned down'}`, bad: !passes }),
      tie: (note) => (note.about === 'zone' ? spot : undefined),
    }
  }
  if (!isOwnView(view)) {
    return {
      look, view: 0, spot: () => ({ now: at.foot, home: at.foot }), lens: () => undefined, close: closeUps(view, plan, at), flags: flagsOn(plan, at, plan.body),
      tie: (note) => (note.about === 'lean' ? at.hole(0) : note.about === 'sides' ? at.hole(1) : note.about === 'outline' ? at.side : at.foot),
    }
  }
  const pair = view === 'closed'
  const bad = pair && !free && isBad(plan, middle, fit?.size)
  const caption = free ? 'free to wander' : !pair || !fit ? depthWords(middle) : fit.open > 0 ? `stays ${mm(fit.open)} open` : fit.play < 5e-4 ? 'no room to spare' : `${mm(fit.play)} of room`
  return {
    look, view: pose.view,
    spot: (i) => { const p = at.groove(i ? 0 : 0.62); return { now: p, home: p } },
    lens: (i) => ({ ...glass(look, i ? 'rim' : 'groove', { together: pair, rejected: bad }), caption, bad }),
    ...(!pair && { flags: flagsOn(plan, at, plan.body) }),
    tie(note) {
      if (note.about === 'held') return at.hole(0)
      if (note.about === 'boundary' || (pair && note.about === 'zone')) return note.about === 'zone' ? at.top : at.motor
      return at.groove(note.about === 'loose' && pair ? 0.02 : 0.92, pair ? 1 : 0.8)
    },
  }
}

function releaseMoment({ timeline, time, shape, plan, worst, zone, passes }: Extract<ShellsScene, { mode: 'release' }>): Moment<ShellsLook> {
  const pose: ShellsPose = timeline.poseAt(time)
  const { halves: [lower, upper], size, margin, why, limit } = worst
  const look: ShellsLook = {
    pose, shape, own: { offsets: lower }, mate: { offsets: upper }, motor: shape.drawn(size / 2), zone,
    ...(pose.pallet.aside < 1 && { rejects: (plan.rejects ?? []).map((offset, i) => ({ offset, passes: passes[i] ?? false })) }),
  }
  const at = places(plan, look)
  // The lens shows both halves just before they meet, and says how that went once they have.
  const together = pose.mate.aside < 0.01 && pose.mate.up < 30
  const landed = together && (pose.clash > 0.5 || pose.mate.up < 0.5)
  const fails = margin < -1e-6
  const caption = !landed ? (pose.zone > 0.5 ? 'inside your zone' : 'as the shop made it') : why === 'tight' ? (fails ? `stays ${mm(worst.open)} open` : margin < 5e-4 ? 'the motor just fits' : `${mm(margin)} to spare`) : `${mm(limit - margin)} of room`
  const checking = Math.abs(pose.plate.aside) < 0.02 && pose.own.over > 0.99
  // Upside down on its plate, everything about the half is on the other side of the motor's axis.
  const flipped = (i: 0 | 1): Point3 => { const [x = 0, y = 0] = plan.body.holes[i]?.centers[0] ?? []; return onStage(pose, [x - middleX(plan.body), plan.body.cradle.at - y, PLATE - pose.lift + plan.body.high + 16]) }
  const corner = onStage(pose, [middleX(plan.body) + 8, plan.body.cradle.at - 2, PLATE - pose.lift + 9])
  return {
    look, view: pose.view,
    spots: [GROOVE, RIM],
    spot: (i) => { const p = Math.abs(pose.aside) >= 1 ? undefined : at.groove(i ? 0 : 0.62); return p && { now: p, home: p } },
    // Once the drill has left, there is only the pallet to look at.
    lens: (i) => (pose.aside <= -1 ? undefined : { ...glass({ ...look, zone: pose.zone > 0.5 || pose.cut ? zone : undefined, ...(pose.motor.up >= 60 && { motor: undefined }) }, i ? 'rim' : 'groove', { together, rejected: landed && fails }), caption, bad: landed && fails }),
    tie: () => undefined,
    ...(checking && { flags: [{ letter: plan.letters.face, at: corner }, { letter: plan.letters.first, at: flipped(0) }, { letter: plan.letters.second, at: flipped(1) }] }),
  }
}
