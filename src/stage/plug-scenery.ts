import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import { ring } from './bore-shape'
import { wash } from './ink'
import type { PlugPose } from './plug-film'
import { BENDS, PLUG_FLOAT, type PlugBody, type PlugShape } from './plug-shape'
import { type Paint, paintLimits, paintPin, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import { band, column, curvedPlate, type Cut, offsetOutline, rod, sheets, wires } from './solids'
import { RIGHT } from './view'

/** The rest of the example part, where the drawing lets it differ from a perfect one. All as drawn, in mm on the stage. */
export type PlugRest = {
  /** The top end above the middle of its limits, how far from there it may be, how much it tilts, and how far apart the two planes are that it stays between. */
  top: number
  topRoom: number
  tilt: number
  square: number
  /** The same for the face around a boss, which can also be dished. */
  face: number
  faceRoom: number
  dish: number
  flat: number
  plate?: { radius: number; at: Vec2; zone: number }
}

export type PlugLook = {
  pose: PlugPose
  shape: PlugShape
  /** The way the part bends, as an angle on the bench. */
  angle: number
  /** Whether to draw the axis. */
  axis: boolean
  /** Where the axis must stay, and the room that no legal part leaves. Both are radii, as drawn. */
  zone?: number | undefined
  envelope?: number | undefined
  /** The room that this one needs, as a radius. */
  needs: number
  /** Leaves whatever it goes into off the bench. */
  alone: boolean
  rest?: PlugRest | undefined
}

const [BRASS, FIXTURE, METAL] = ['#e7be70', '#a7b094', '#dbe3e4']
const add = ([a, b]: Vec2, [c, d]: Vec2, k = 1): Vec2 => [a + k * c, b + k * d]

/** Where the middle of a perfect opening would be, for the length between two shares that is already in it. */
function follow(axis: (share: number) => Vec2, from: number, to: number) {
  const [a, b, m] = [axis(from), axis(to), axis((from + to) / 2)]
  const bulge = add(m, add(a, b), -0.5)
  return (share: number): Vec2 => {
    const u = (share - from) / (to - from)
    return [0, 1].map((i) => { const k = i as 0 | 1; return a[k] + (b[k] - a[k]) * u + bulge[k] / 2 }) as [number, number]
  }
}

/**
 * Where everything is at this moment, seen from above: the axis of the part at any share of its height, and
 * the middle of the opening. A pin turns to follow the hole it goes into. A cap can only move sideways.
 */
export function plugPlaces({ pose, shape, angle }: PlugLook): { axis: (share: number) => Vec2; opening: Vec2 } {
  const { part, mate, within, follow: turned } = pose
  const free = shape.axis(part.state, angle)
  const slid = (pose.slide * shape.show.length(mate.opening - part.state.size)) / 2
  const by: Vec2 = [RIGHT[0] * slid, RIGHT[1] * slid]
  const length = Math.max(0.06, within)
  if (shape.body.form === 'boss') {
    const middle = follow(free, 1 - length, 1)(1 - length / 2)
    return { axis: free, opening: add([0, 0], add(by, [turned * middle[0], turned * middle[1]], 1)) }
  }
  const line = follow(free, 0, length)
  return { opening: [0, 0], axis: (share) => add(add(free(share), line(share), -turned), by) }
}

/** A pin, a rod or a boss, and what it goes into. */
export class PlugScenery implements Scenery<PlugLook> {
  readonly room: { width: number; height: number; middle: number; cutMiddle: number }
  readonly objects: readonly THREE.Object3D[]
  private readonly part = new THREE.Group()
  private readonly round = new PartMesh(METAL)
  private readonly plate = new PartMesh(METAL)
  private readonly mate: PartMesh
  private readonly flange: PartMesh
  private readonly crate = makeCrate()
  private readonly axis = new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16'))

  constructor(body: PlugBody, alone = false) {
    const { into, length } = body
    const color = body.form === 'pin' && !into.flange ? FIXTURE : BRASS
    this.mate = new PartMesh(color, 201)
    this.flange = new PartMesh(color, 201)
    this.part.add(this.round.group, this.plate.group)
    this.crate.scale.setScalar(0.55)
    this.objects = [this.part, this.mate.group, this.flange.group, this.crate, this.axis]
    const base = body.form === 'boss' ? body.thickness : 0
    const wide = Math.max(into.outer, into.flange?.radius ?? 0, body.form === 'boss' ? body.plate : 0)
    const tall = alone ? base + length : base + into.depth + PLUG_FLOAT[body.form] + length
    this.room = { width: Math.max(2 * wide + 40, 0.8 * tall), height: 0.88 * tall + 0.94 * wide + 10, middle: tall / 2, cutMiddle: (base + into.depth) / 2 + 4 }
  }

  cut({ pose }: PlugLook): Cut | undefined { return pose.cut ? { through: [0, 0], toward: towardViewer(RIGHT) } : undefined }

  build(look: PlugLook, paint: Paint): void {
    const { pose, shape, rest, alone } = look
    const { body, show } = shape
    const { part } = pose
    const cut = this.cut(look)
    const { axis, opening } = plugPlaces(look)
    const boss = body.form === 'boss'
    const foot = boss ? body.thickness + (rest?.face ?? 0) : 0
    const top = (boss ? body.thickness : 0) + body.length + (rest?.top ?? 0)
    const radius = show.radius(part.state.size)

    this.round.update([part.state, radius, pose.within, pose.follow, pose.slide, look.angle, foot, top, rest, cut], () => {
      const from = rest?.dish ? 0 : foot
      return column(Array.from({ length: BENDS + 1 }, (_, i) => {
        const share = i / BENDS
        return { z: from + (top - from) * share, at: axis(share), radius, ...(i === BENDS && { tilt: rest?.tilt ?? 0 }) }
      }), cut)
    })
    if (boss) {
      const { radius: wide, at } = rest?.plate ?? { radius: body.plate, at: [0, 0] as Vec2 }
      const dish = rest?.dish ?? 0
      this.plate.update([wide, at, foot, dish, dish && radius, cut], () => {
        const middle = axis(0)
        const solid = curvedPlate(ring(at, wide), 0, foot, { ...(dish && { holes: [{ top: middle, bottom: middle, radius: radius - 0.01 }] }), cut })
        const points = solid.body.getAttribute('position')
        if (dish) for (let i = 0; i < points.count; i++) if (points.getZ(i) === foot && Math.hypot(points.getX(i), points.getY(i)) < wide * 0.9) points.setZ(i, foot - dish)
        return solid
      })
    }
    slideAside(this.part, part.aside, part.lift + 3 * part.tip)
    this.part.rotation.set(0.16 * part.tip, 0.1 * part.tip, 0.22 * part.tip)
    this.buildMate(look, opening, cut)
    slideAside(this.crate, pose.crate.aside)

    const still = Math.abs(part.aside) < 0.02 && part.tip < 0.02
    this.axis.visible = look.axis && still
    if (this.axis.visible) {
      this.axis.geometry.dispose()
      this.axis.geometry = this.dashes(axis, part.lift + foot, top - foot, boss)
    }
    if (still && look.zone !== undefined) paintPin({ at: [0, 0], radius: look.zone, shape: 'round', short: true }, part.lift + foot, top - foot + 3, paint)
    if (still && look.envelope !== undefined) paintCage([0, 0], look.envelope, part.lift + foot, part.lift + top, paint)
    if (!alone && still) this.paintRoom(look, opening, cut, paint)
    if (!rest) return
    const near = ring([0, 0], radius + 1.6)
    const middleOf = (boss ? body.thickness : 0) + body.length
    if (rest.square) for (const z of [-rest.square / 2, rest.square / 2]) paint(band(near, offsetOutline(near, -1.7), part.lift + top + z - 0.35, 0.7))
    if (rest.topRoom) paintLimits(near, part.lift + middleOf, rest.topRoom, paint)
    if (!boss) return
    const edge = ring([0, 0], body.plate + 1.6)
    if (rest.flat) for (const z of [-rest.flat, 0]) paint(band(edge, offsetOutline(edge, -1.7), foot + z - 0.35, 0.7))
    if (rest.faceRoom) paintLimits(edge, body.thickness, rest.faceRoom, paint)
    if (rest.plate?.zone) paintPin({ at: [0, 0], radius: rest.plate.zone, shape: 'round', short: true }, 0, top + 6, paint)
  }

  /** The bushing, guide or cap. It is only there when the part goes into something. */
  private buildMate({ pose: { mate }, shape: { body, show }, alone }: PlugLook, at: Vec2, cut: Cut | undefined): void {
    const { outer, depth, flange } = body.into
    const hole = { top: [0, 0] as Vec2, bottom: [0, 0] as Vec2, radius: show.radius(mate.opening) }
    const low = flange?.thickness ?? 0
    this.mate.update([hole, cut], () => curvedPlate(ring([0, 0], outer), low, depth - low, { holes: [hole], cut }))
    this.flange.update([hole, cut], () => (flange ? curvedPlate(ring([0, 0], flange.radius), 0, low, { holes: [hole], cut }) : undefined))
    for (const { group } of [this.mate, this.flange]) {
      slideAside(group, mate.aside, mate.lift, at)
      group.visible &&= !alone
    }
  }

  /** What is spare around the part or missing: on the face around the opening, and all the way down where it is cut. */
  private paintRoom({ pose, shape: { body: { into }, show }, needs }: PlugLook, [x, y]: Vec2, cut: Cut | undefined, paint: Paint): void {
    const { mate, check, clash } = pose
    if (check < 0.5 || Math.abs(mate.aside) > 0.02) return
    const opening = show.radius(mate.opening)
    if (Math.abs(needs - opening) < 1e-3) return
    const [inner, outer, kind] = needs > opening ? [opening, needs, 'clash' as const] : [needs, opening, 'zone' as const]
    if (kind === 'clash' && clash < 0.5) return
    const top = mate.lift + into.depth
    if (!cut) {
      paint(band(ring([x, y], outer), ring([x, y], inner), top - 0.1, 0.7), kind)
      return
    }
    const { toward } = cut
    const at = (u: number, z: number): [number, number, number] => [x + RIGHT[0] * u + toward[0] * 0.4, y + RIGHT[1] * u + toward[1] * 0.4, z]
    paint(sheets([-1, 1].map((s) => [at(s * inner, mate.lift), at(s * outer, mate.lift), at(s * outer, top), at(s * inner, top)] as const)), kind)
  }

  /** A center line that bends with the part. */
  private dashes(axis: (share: number) => Vec2, lift: number, length: number, boss: boolean): THREE.BufferGeometry {
    const at = (z: number): [number, number, number] => [...axis(z / length), lift + z]
    const lines: THREE.BufferGeometry[] = []
    const [from, to] = [boss ? 0 : -4, length + 10]
    // A long dash, then a short one. Each is short enough to look bent along with the part.
    for (let z = from; z < to; z += 11) for (const [a, b] of [[0, 3.5], [3.5, 7], [8.3, 9.8]] as const) if (z + b <= to) lines.push(rod(at(z + a), at(z + b), 0.24))
    return mergeGeometries(lines)
  }
}

/** The edges of an upright cylinder. The part inside stays in sight. */
function paintCage([x, y]: Vec2, radius: number, z0: number, z1: number, paint: Paint): void {
  const point = (i: number, z: number) => { const a = (i / 48) * 2 * Math.PI; return [x + (radius + 0.15) * Math.cos(a), y + (radius + 0.15) * Math.sin(a), z] as const }
  const rings = [z0, (z0 + z1) / 2, z1].flatMap((z) => Array.from({ length: 48 }, (_, i) => [point(i, z), point(i + 1, z)] as const))
  const sides = Array.from({ length: 8 }, (_, i) => [point(6 * i, z0), point(6 * i, z1)] as const)
  paint(wires([...rings, ...sides], 0.4), 'line')
}
