import type { Vec2 } from '../../engine'
import { FacedScenery } from '../../stage/faced-scenery'
import { needleAt } from '../../stage/needle'
import { type SlabLook, SlabScenery } from '../../stage/slab-scenery'
import { BESIDE, faceAt, lieDown, type SlabBody, slabFloor, turnsOver } from '../../stage/slab-shape'
import type { Point3 } from '../../stage/stage'
import { onBench, RIGHT } from '../../stage/view'
import type { LensView } from '../Lens'
import { mm } from '../words'
import type { CloseUp, Director, Moment } from './director'
import { plateCloseUps } from './plate-body'
import { between, isPlate, readSlabLive, slabLimits, type SlabMade, type SlabView } from './slab-live'
import type { SlabPlan } from './slab-words'
import type { SlabScene } from './types'

/** Where the lens can look, as shares of the way from the middle to the right side. */
const placesOf = ({ body }: SlabPlan) => (body.form === 'cover' ? [0.94, 0] : [0.92, -0.92]) as [number, number]

export const slabDirector: Director<SlabScene, SlabLook> = {
  scenery: ({ body, alone, machine }) => (body.pieces ? new FacedScenery(body, body.pieces, alone, machine) : new SlabScenery(body, alone, machine)),
  spots: ({ body }) => (body.form === 'cover'
    ? [body.pieces ? { name: 'End', where: 'the right end of the face', next: 'place' } : { name: 'Rim', where: 'the rim of the face', next: 'place' }, { name: 'Middle', where: 'the middle of the face', next: 'place' }]
    : [{ name: 'Right side', where: 'the right side of the top', next: 'side' }, { name: 'Left side', where: 'the left side of the top', next: 'side' }]),
  moment: (scene) => (scene.mode === 'live' ? liveMoment(scene) : releaseMoment(scene)),
}

const across = (u: number, z: number): Point3 => [RIGHT[0] * u, RIGHT[1] * u, z]

/** The face along the middle of a part made from pieces, down into the pockets that are in the way there. */
function pocketed({ pieces, radius, thickness }: SlabBody, face: (u: number, r: number) => number, line: Vec2[]): Vec2[] {
  if (!pieces) return line
  const { openings, size: [w, h] } = pieces
  const pockets = openings.filter((o) => o.from === 0 && Math.abs(o.at[1] - h / 2) < o.radius).map((o) => { const half = Math.sqrt(o.radius ** 2 - (o.at[1] - h / 2) ** 2); return { from: o.at[0] - w / 2 - half, to: o.at[0] - w / 2 + half, deep: Math.min(o.to, thickness) } })
  const at = (u: number, down = 0): Vec2 => [u, face(u / radius, Math.abs(u / radius)) - down]
  return [...line.filter(([u]) => !pockets.some((p) => u >= p.from && u <= p.to)), ...pockets.flatMap(({ from, to, deep }) => [at(from), at(from + 1e-4, deep), at(to - 1e-4, deep), at(to)])].sort((a, b) => a[0] - b[0])
}

/** The part cut through its middle and seen from the front, near one place on its face, once it has turned this far. All in mm on the stage. */
function glass({ shape, pose, zone, allowed, limits }: SlabLook, u: number, turn = 0): Omit<Extract<LensView, { kind: 'edge' }>, 'caption'> {
  const seen = glassOf({ shape, pose, zone, allowed, limits }, u, turn)
  if (pose.part.flip < 0.5) return seen
  // It has turned over, so its face looks down, onto whatever it now rests on.
  const { high } = shape.faces(pose.part.state)
  const { radius } = shape.body
  const over = ([x, z]: Vec2): Vec2 => [x, high - z]
  const down = pose.part.lift < 0.5 && pose.part.aside === 0 && pose.part.flip === 1
  return {
    ...seen, center: over(seen.center), cover: seen.cover.map(over), profile: seen.profile.map(over),
    ...(seen.zone && { zone: seen.zone.map(over) }), ...(seen.beyond && { beyond: seen.beyond.map(over) }),
    ...(down && { housing: [[-radius, 0], [radius, 0], [radius, -30], [-radius, -30]] as const }),
  }
}

function glassOf({ shape, pose, zone, allowed, limits }: Pick<SlabLook, 'shape' | 'pose' | 'zone' | 'allowed' | 'limits'>, u: number, turn: number): Omit<Extract<LensView, { kind: 'edge' }>, 'caption'> {
  const { top: face, bottom, high } = shape.faces(pose.part.state)
  const top = (a: number, r: number) => (turn ? faceAt(face, a, turn) : face(a, r))
  const { radius, form } = shape.body
  const along = Array.from({ length: 61 }, (_, i) => i / 30 - 1)
  const line = (height: (u: number, r: number) => number, from = 1): Vec2[] => along.map((a) => [a * from * radius, height(a * from, Math.abs(a * from))])
  const strip = (low: Vec2[], up: Vec2[]): Vec2[] => [...up, ...low.reverse()]
  const layer = zone ?? allowed
  const housing: Vec2[] | undefined = form === 'cover' && !turnsOver(shape.body) && pose.mate.lift < 0.5 && pose.mate.aside === 0
    ? [[-radius, high + pose.mate.lift], [radius, high + pose.mate.lift], [radius, high + 30], [-radius, high + 30]] : undefined
  // Only the side that the lens is on, so that the outline of what is out of place never crosses itself.
  const side = along.filter((a) => (u >= 0 ? a >= 0 : a <= 0))
  // Out over the top of the room there is, or, on a part that is too thin, short of the bottom of it.
  const thin = allowed && top(u, Math.abs(u)) < allowed.low(u, Math.abs(u)) - 1e-6
  const [from, to] = form === 'cover' || thin ? [top, allowed?.low] : [allowed?.high, top]
  const out = pose.clash > 0.5 && from && to ? side.filter((a) => to(a, Math.abs(a)) > from(a, Math.abs(a)) + 1e-6) : []
  return {
    kind: 'edge', front: true, center: [u * radius, top(u, Math.abs(u))], reach: 9,
    cover: strip(line(bottom), pocketed(shape.body, top, line(top))),
    profile: line(() => limits.at(-1) ?? high, 1.2),
    ...(layer && { zone: strip(line(layer.low, 1.2), line(layer.high, 1.2)) }),
    ...(housing && { housing }),
    ...(out.length > 1 && from && to && { beyond: strip(out.map((a): Vec2 => [a * radius, from(a, Math.abs(a))]), out.map((a): Vec2 => [a * radius, to(a, Math.abs(a))])) }),
  }
}

/** The outside of the part, beside an upright line. */
function edgeGlass({ shape: { body: { thickness } }, rest }: SlabLook, u: number, lean: number): LensView {
  const { radius, lean: off } = rest ?? { radius: 0, lean: [0, 0] as Vec2 }
  const by = off[0] * RIGHT[0] + off[1] * RIGHT[1]
  const at = Math.sign(u) || 1
  const [low, high] = [at * radius - by / 2, at * radius + by / 2]
  return {
    kind: 'edge', front: true, center: [at * radius, thickness - 5], reach: 9, cover: [[low, 0], [high, thickness], [high - at * 40, thickness], [low - at * 40, 0]],
    profile: [[at * radius, -20], [at * radius, thickness + 20]], caption: lean < 5e-4 ? 'upright' : `leans ${mm(lean)}`,
  }
}

/** The face that the part stands on, over the surface plate. */
function seatGlass({ shape: { body: { radius, thickness, on } }, rest }: SlabLook, u: number, arch: number): LensView {
  const place = (on ? 0.44 : 0.6) * Math.sign(u)
  const wide = on?.radius ?? 60
  const line = Array.from({ length: 41 }, (_, i) => i / 20 - 1)
  return {
    kind: 'edge', front: true, center: [place * radius, 0], reach: 5,
    cover: [...line.map((a): Vec2 => [a * radius, (rest?.arch ?? 0) * (1 - a * a)]), [radius, thickness], [-radius, thickness]],
    housing: [[-wide, -20], [wide, -20], [wide, 0], [-wide, 0]], profile: [[-radius, rest?.flat ?? 0], [radius, rest?.flat ?? 0]],
    caption: arch < 5e-4 ? `flat on the ${on ? 'hub' : 'plate'}` : `${mm(arch * (1 - place ** 2))} off the ${on ? 'hub' : 'plate'}`,
  }
}

/** The letters of the datums on a part made from pieces, which lies with face A up. */
function lettered({ body, letters = {}, letter }: SlabPlan, pieces: NonNullable<SlabBody['pieces']>, base: number): NonNullable<Moment<SlabLook>['flags']> {
  const { size: [w, h], layers } = pieces
  const on = lieDown(pieces)
  const side = base + body.thickness - (layers[0]?.to ?? 8) / 2
  return [
    { letter, at: [...on([w * 0.92, h * 0.5]), base + body.thickness] },
    ...(letters.long ? [{ letter: letters.long, at: [...on([w * 0.7, 0]), side] as Point3 }] : []),
    ...(letters.end ? [{ letter: letters.end, at: [...on([0, h * 0.3]), side] as Point3 }] : []),
  ]
}

/** Where the lens looks while the rules change the sides or the outline of a part made from pieces. */
function closeUps({ body, letters = {} }: SlabPlan, view: SlabView, base: number): CloseUp[] | undefined {
  const { pieces } = body
  if (!pieces || !isPlate(view)) return undefined
  const { size: [w, h], layers: [first] } = pieces
  const past = Math.max(0, ...(first && 'corners' in first ? first.corners : []).map(([, , r]) => r))
  // Its corners are rounded off, so the lens keeps to where there is metal.
  return plateCloseUps(view, [w, h], letters, ([x, y]) => {
    const beside = view === 'sides' ? past + 3 : 0.29 * past
    const at: Vec2 = view === 'sides' ? (y === 0 ? [w - beside, 0] : [0, h - beside]) : y === h ? [x - beside, y - beside] : [x, y]
    return [...lieDown(pieces)(at), base + body.thickness - (first?.to ?? 8) / 2]
  })
}

function moment(plan: SlabPlan, look: SlabLook, lens: Moment<SlabLook>['lens'], turn = 0): Moment<SlabLook> {
  const { pose, shape, limits, zone } = look
  const { body, letter } = plan
  const { top, high } = shape.faces(pose.part.state)
  const { lift, aside, tip, flip } = pose.part
  const base = slabFloor(body) + lift
  const still = Math.abs(aside) < 0.02 && tip < 0.02 && flip < 0.02 && pose.view < 0.02
  const at = body.form === 'cover' ? high : 0
  return {
    look, view: pose.view, lens,
    ...(still && (body.form === 'cover' ? pose.mate.lift > 20 : true) && { flags: body.pieces ? lettered(plan, body.pieces, base) : [{ letter, at: across(body.radius * 0.86, base + at) }] }),
    spot(i) {
      const u = placesOf(plan)[i ? 1 : 0]
      const z = faceAt(top, u, turn)
      const now = across(u * body.radius, base + (flip > 0.5 ? high - z : z))
      return { now, home: now }
    },
    tie({ about }): Point3 {
      if (body.pieces) {
        // It is wide, and its left end is under the tags. So the strings go to its long side, which faces the viewer.
        const [w, h] = body.pieces.size
        const [u, front] = [-0.3, onBench([-0.3 * (w / 2), -h / 2 - 3])]
        const on = (z: number): Point3 => [...front, base + (flip > 0.5 ? high - z : z)]
        switch (about) {
          case 'zone': return on(zone ? zone.high(u, -u) : high)
          // Its tag is below that of a zone, if there is one, so it goes to the lower of its planes. Then the strings do not cross.
          case 'boundary': return on((zone ? limits[0] : limits.at(-1)) ?? high)
          case 'outline':
          case 'sides': return on(body.thickness - (body.pieces.layers[0]?.to ?? 8) / 2)
          default: return on(top(u, -u))
        }
      }
      const edge = -body.radius
      switch (about) {
        case 'zone': return across(edge - 2.6, base + (zone ? zone.high(-1, 1) : high))
        case 'boundary':
        case 'lengths': return across(edge - 4, base + (limits.at(-1) ?? high))
        case 'outline': return across(edge, base + body.thickness * 0.4)
        case 'face': return across(edge, base)
        default: return across(edge * 0.8, base + top(-0.8, 0.8))
      }
    },
  }
}

function liveMoment({ part, feature, made, view, shape, plan, alone = false }: Extract<SlabScene, { mode: 'live' }>): Moment<SlabLook> {
  // The act that made this scene filled in every value.
  const { look, held, state } = readSlabLive(part, feature, made as SlabMade, view as SlabView, shape, alone)
  const lens = (i: number): LensView | undefined => {
    const u = placesOf(plan)[i ? 1 : 0]
    const [low, high] = [Math.min(...state.face), Math.max(...state.face)]
    if (view === 'outside') return edgeGlass(look, u, (made.lean ?? 1) * slabLimits(part, feature).lean)
    if (view === 'bottom') return seatGlass(look, u, (made.arch ?? 1) * slabLimits(part, feature).arch)
    if (plan.body.form === 'cover') return { ...glass(look, u), caption: (made.bow ?? 1) * held.bow < 5e-4 ? 'flat' : i ? 'the high place' : `${mm(high - low)} lower` }
    const here = (state.face[u > 0 ? 4 : 0] ?? 0) - low
    return { ...glass(look, u), caption: high - low < 5e-4 ? 'level' : here < 5e-4 ? 'the low side' : `${mm(here)} higher` }
  }
  return { ...moment(plan, look, lens), close: closeUps(plan, view as SlabView, slabFloor(plan.body) + look.pose.part.lift) }
}

function releaseMoment({ timeline, time, shape, plan, worst, scrapping }: Extract<SlabScene, { mode: 'release' }>): Moment<SlabLook> {
  const pose = timeline.poseAt(time)
  const { body } = plan
  const { state } = pose.part
  const cover = body.form === 'cover'
  const { top, high } = shape.faces(state)
  const lowest = shape.height(Math.min(...state.face))
  // How thick it is, or how much that changes.
  const thickness = 'thick' in worst ? worst : undefined
  const limit = 'limit' in worst ? worst.limit : 0
  const room = shape.length(limit)
  const machine = plan.machine?.moves({ start: pose.start, run: pose.run, fate: pose.fate })
  const turn = (machine?.turn ?? 0) + pose.turn
  const shown = pose.band > 0.5
  const { probe } = pose
  // The point runs from one side to the other, with a little to spare. Off the face it hangs lower than the face ever is.
  const u = machine ? BESIDE : 0.9 * probe.at
  const [here, rest] = [faceAt(top, u, turn), lowest - 2]
  const up = probe.raised * (shape.height(Math.max(...state.face)) - rest + 6)
  const tip = Math.max(here, rest + up)
  const look: SlabLook = {
    pose, shape, alone: false, limits: [],
    ...(shown && { allowed: thickness ? between(shape.height(thickness.from), shape.height(thickness.to)) : cover ? between(high - room, high) : between(lowest, lowest + room) }),
    ...(!cover && Math.abs(probe.aside) < 1 && {
      probe: { u: u * body.radius, tip, lift: up, aside: probe.aside, needle: needleAt((tip - up - lowest) / shape.factor, limit), allowed: true },
    }),
  }
  const [low, tall] = [Math.min(...state.face), Math.max(...state.face)]
  const lens = (i: number): LensView => {
    const u = placesOf(plan)[i ? 1 : 0]
    const here = cover ? (state.face[i ? 2 : 4] ?? 0) - low : (state.face[i ? 0 : 4] ?? 0) - low
    const bad = pose.clash > 0.5 && (thickness !== undefined || here > limit + 1e-6)
    const caption = scrapping ? 'good, but scrapped'
      : !shown ? 'as the shop made it'
      : thickness ? `${mm(state.face[i ? 0 : 4] ?? 0)} thick, ${mm(thickness.from)} to ${mm(thickness.to)} allowed`
      : cover ? (here < 5e-4 ? 'it rests here' : `gap ${mm(here)}, ${mm(limit)} allowed`)
      : here < 5e-4 ? 'the low side' : `${mm(tall - low)} higher, ${mm(limit)} allowed`
    return { ...glass(look, u, turn), caption, bad }
  }
  return moment(plan, look, lens, turn)
}
