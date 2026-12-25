import { type Vec2, zoneDiameter } from '../../engine'
import { formatMm, toHundredth } from '../../drawing/format'
import { axisFrames } from '../../stage/example'
import type { LowerPose } from '../../stage/lower-film'
import { type LowerLook, LowerScenery } from '../../stage/lower-scenery'
import { carried } from '../../stage/lower-shape'
import { axisAt } from '../../stage/screw-shape'
import type { Point3 } from '../../stage/stage'
import { onBench } from '../../stage/view'
import type { LensView } from '../Lens'
import type { CloseUp, Director, Moment, Spot } from './director'
import { type LowerMade, type LowerView, readLower } from './lower-live'
import { zoneSpan } from './screws-live'
import type { LowerPlan, LowerScene } from './types'

const two = (mm: number) => formatMm(toHundredth(mm))

export const lowerDirector: Director<LowerScene, LowerLook> = {
  scenery: ({ body, machine }) => new LowerScenery(body, machine),
  spots: ({ body: { centers } }) => studSpots(centers.length),
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

const studSpots = (count: number): Spot[] => Array.from({ length: count }, (_, i) => ({ name: `Stud ${i + 1}`, where: `stud ${i + 1} of ${count}, at the highest place where the head goes round it`, next: 'stud' }))

/** What the stage, the lens and the tags have in common, whether the head is there or only outlined. `level` is how high up the lens looks, as drawn. */
function moment({ plan: { letters }, shape }: LowerScene, look: LowerLook, level: number, lens: Moment<LowerLook>['lens']): Moment<LowerLook> {
  const { pose, zone } = look
  const { studs, lift, aside, tip } = pose.vessel
  const on = (u: number, v: number, z: number): Point3 => [...onBench([u, v]), z]
  const put = (letter: string | undefined, at: Point3) => (letter ? [{ letter, at }] : [])
  const wide = shape.height(shape.body.fit.outside) / 2
  const still = Math.abs(aside) < 0.02 && lift === 0 && tip === 0
  return {
    look, view: pose.view, lens,
    spot: (i) => { const [axis, home] = [studs[i], shape.homes[i]]; return axis && home && still ? { now: [...axisAt(axis, level), shape.face + level], home: [...home, shape.face + level] } : undefined },
    tie(note, project) {
      const reach = zone?.at.length ?? 0
      const held = studs.map((axis, i) => ({ i, axis, x: project([...axis.at, shape.face])[0] })).sort((a, b) => a.x - b.x)
      // What is nearer than the cut is not there. A tag about loose threads hangs from a loose one, and the others from one that is held.
      const seen = held.filter(({ i }) => !pose.cut || Math.sin((2 * Math.PI * i) / studs.length) > -1e-6)
      const fits = seen.filter(({ i }) => (note.about === 'loose' && reach < studs.length ? i >= reach : i < reach))
      const wanted = (note.about === 'lean' ? fits.at(-1) : fits[0]) ?? seen[0]
      if (look.rest?.outside) return note.about === 'zone' ? on(0, 0, shape.face + 14) : wanted && [...axisAt(wanted.axis, shape.height(shape.body.fit.stud.stands.max)), shape.face + shape.height(shape.body.fit.stud.stands.max)]
      if (look.rest?.bore) return note.about === 'zone' ? on(0, 0, shape.face - 6) : on(-shape.bore, 0, shape.face)
      if (look.rest?.index) return [...shape.index, shape.face]
      if (look.rest?.face) return on(-wide * 0.92, wide * 0.2, shape.face)
      if (!wanted) return undefined
      if (note.about === 'zone') return [...(zone?.at[wanted.i] ?? wanted.axis.at), shape.face + ((zone?.from ?? 0) < 0 ? 0 : (zone?.to ?? 0) / 2)]
      return [...axisAt(wanted.axis, level), shape.face + level]
    },
    ...(still && !look.headed && { flags: [
      ...put(letters.face, on(-wide * 0.55, wide * 0.72, shape.face)), ...put(letters.middle, on(0, shape.bore, shape.face - 4)), ...put(letters.index, [...shape.index, shape.face]),
      ...put(letters.outside, on(-wide * 0.985, wide * 0.17, shape.face - 10)),
    ] }),
  }
}

/** What the lens sees of one stud at this height above the face, looking down on it. */
function glass({ pose, shape }: LowerLook, i: number, level: number) {
  const [axis, center] = [pose.vessel.studs[i], shape.homes[i]]
  if (!axis || !center) return undefined
  const leans = Math.hypot(...axis.lean) * level > 0.05
  return { kind: 'hole' as const, center, pin: { at: axisAt(axis, level), radius: axis.radius }, ...(leans && { far: { at: axisAt(axis, 0), radius: axis.radius } }) }
}

/** Where the rules of a view that is not about the studs change something. */
function closeUps(view: LowerView, look: LowerLook, { letters }: LowerPlan): CloseUp[] | undefined {
  const { shape, rest } = look
  const on = ([u, v]: Vec2, z: number): Point3 => [...onBench([u, v]), z]
  const { face, foot } = shape
  switch (view) {
    case 'studs':
    case 'lowering': return undefined
    case 'outside': {
      const { by = [0, 0], radius = 100 } = rest?.outside ?? {}
      const tip = shape.height(shape.body.fit.stud.stands.max)
      const first = look.pose.vessel.studs[0]
      return [
        { name: `Outside ${letters.outside ?? ''}`.trim(), where: 'the edge of the outside', at: on([by[0] + radius, by[1]], face), slider: 'out' },
        { name: 'Stud 1', where: 'stud 1 in the outline of a seated head', at: first ? [...axisAt(first, tip * 0.4), face + tip * 0.4] : on([80, 0], face), slider: 'out' },
        { name: 'Size', where: 'the other edge of the outside', at: on([by[0] - radius, by[1]], face), slider: 'wide' },
      ]
    }
    case 'middle': return [
      { name: `Bore ${letters.middle}`, where: 'the edge of the bore', at: on([-(rest?.bore?.radius ?? shape.bore) + (rest?.bore?.ends[0][0] ?? 0), 0], face), slider: 'bore' },
      { name: 'Its axis', where: 'the axis of the bore, at the face', at: on(rest?.bore?.ends[0] ?? [0, 0], face), slider: 'square' },
    ]
    case 'index': { const at: Point3 = [...shape.index, face + 10]; return [{ name: `Index ${letters.index}`, where: 'the index hole', at, slider: 'place' }, { name: 'Its size', where: 'the index hole', at, slider: 'hole' }] }
    case 'face': return [{ name: `Face ${letters.face}`, where: `the edge of face ${letters.face}`, at: on([98, 0], face), slider: 'face' }, { name: 'Thickness', where: 'the edge of the flange', at: on([-98, 0], (face * 3 + foot) / 4), slider: 'thick' }]
  }
}

function liveMoment(scene: Extract<LowerScene, { mode: 'live' }>, phase: number): Moment<LowerLook> {
  const { part, feature, shape, plan } = scene
  // The act that made this scene filled in every value.
  const [made, view] = [scene.made as LowerMade, scene.view as LowerView]
  const { look, zone, ghost, whole, over, level: real } = readLower(part, feature, made, view, plan, shape, phase)
  const level = shape.height(real)
  const lens = (i: number): LensView | undefined => {
    const seen = look.studs ? glass(look, i, level) : undefined
    if (!seen) return undefined
    const { center, pin } = seen
    // The head by itself is what this view is about. The studs are where they are.
    const lowering = view === 'lowering'
    const covered = whole && (zone !== undefined || lowering)
    const hole = { at: ghost ? carried(center, ghost) : center, radius: ghost?.ring ?? pin.radius * 2 }
    const past = Math.hypot(pin.at[0] - hole.at[0], pin.at[1] - hole.at[1]) + pin.radius - hole.radius
    const above = lowering && made.head > plan.lowered.stands
    const off = Math.hypot(pin.at[0] - center[0], pin.at[1] - center[1]) / shape.by
    return {
      ...seen, hole, bad: covered && past > 0.02, caption: above ? 'the hole comes down' : lowering && over ? (past > 0.02 ? `out by ${two(over.misses)}` : 'goes through') : covered ? `${two(off)} off, ${formatMm(real)} up` : 'free to wander',
      ...(zone && i < zone.at.length && { zone: { at: zone.at[i] ?? center, radius: zone.radius, stated: zone.radius, shape: zone.shape } }),
    }
  }
  const close = closeUps(view, look, plan)
  return { ...moment(scene, look, level, lens), ...(close && { close }) }
}

function releaseMoment(scene: Extract<LowerScene, { mode: 'release' }>): Moment<LowerLook> {
  const { timeline, time, shape, plan, line, scrapping, drawing, worst } = scene
  const pose: LowerPose = timeline.poseAt(time)
  const { position } = axisFrames(drawing, plan.feature)
  const threads = drawing.features.find((f) => f.id === plan.feature)
  const [from, to] = zoneSpan(position, plan.lowered.depth)
  const radius = position && threads?.kind === 'cylinders' ? (shape.by * zoneDiameter(threads, position, threads.size.max)) / 2 : 0
  // What is measured from the outside goes with that.
  const [dx, dy] = onBench(shape.error(worst.shift))
  const look: LowerLook = {
    pose, shape, line, studs: true, headed: true,
    zone: { radius, shape: 'round', from: shape.height(from), to: shape.height(to), at: shape.homes.map(([x, y]): Vec2 => [x + dx, y + dy]) },
  }
  const { head, machine } = pose
  const [tip, thick] = [shape.height(plan.lowered.stands), shape.top - shape.face]
  const level = Math.min(tip, head.lift + thick)
  const here = Math.abs(head.aside + machine.aside) < 0.02 && pose.studs === 0
  // It reaches the studs once its underside is no higher than their tips.
  const met = here && head.lift < tip + 0.3
  const lens = (i: number): LensView | undefined => {
    const [seen, hole] = [glass(look, i, level), head.holes[i]]
    if (!seen || !hole) return undefined
    const { pin, center } = seen
    if (!here) return { ...seen, hole: { at: center, radius: shape.radius(plan.opening, plan.lowered.stud) }, pin: pose.studs === 0 ? pin : undefined, caption: scrapping ? 'works, but scrapped' : pose.studs === 0 ? `${two(Math.hypot(pin.at[0] - center[0], pin.at[1] - center[1]) / shape.by)} off at the tip` : 'waiting for its stud' }
    const wall = { at: carried(hole.top, head), radius: hole.radius }
    const within = (at: Vec2) => hole.radius - pin.radius - Math.hypot(at[0] - wall.at[0], at[1] - wall.at[1])
    // Its lowest place in the hole may leave less than its highest one.
    const low = axisAt(pose.vessel.studs[i] ?? { at: pin.at, lean: [0, 0], radius: 0 }, Math.min(level, Math.max(0, head.lift)))
    const gap = (2 * Math.min(within(pin.at), within(low))) / shape.by
    const clash = pose.clash > 0.5 && pose.fate === 'tight'
    const caption = scrapping ? 'works, but scrapped' : clash ? `overlap ${two(-gap)}` : !met ? 'the hole comes down' : gap > 5e-3 ? `${two(gap)} to spare` : 'just touches'
    return { ...seen, center, hole: wall, caption, bad: clash }
  }
  const all = moment(scene, look, level, lens)
  if (pose.fate !== 'stuck' || pose.clash < 0.5) return all
  // What fails here is not a stud, but the lip on the rim of the bore.
  const [u, v] = head.slid
  const far = Math.hypot(u, v) || 1
  const place = onBench([(u / far) * shape.bore, (v / far) * shape.bore])
  const usual = studSpots(shape.homes.length)
  const over = (far + shape.lip - shape.bore) / shape.by
  return {
    ...all, spots: [{ name: 'Lip', where: 'the lip of the head, on the edge of the bore', next: 'place' }, ...usual],
    spot: (i) => (i ? all.spot(i - 1) : { now: [...place, shape.face], home: [...place, shape.face] }),
    lens: (i) => (i ? all.lens(i - 1) : { kind: 'hole', center: place, hole: { at: [0, 0], radius: shape.bore }, pin: { at: onBench(head.slid), radius: shape.lip }, caption: `lip ${two(over)} past the edge`, bad: true }),
  }
}
