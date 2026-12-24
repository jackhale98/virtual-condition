import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { type HalfBody, piecesOf, silhouetteOf } from '../parts/halves'
import { drillParts } from '../parts/machines/drill'
import type { ShownCylinder } from './exaggerate'
import { offsetOutline } from './outlines'
import { axisLine, type Paint, paintLimits, paintPin, paintShell, PartMesh, type PinZone, type Scenery, slideAside } from './scenery'
import { middleOf, PLATE, type ShellsPose, YAW } from './shells-film'
import { type Groove, grown, type ShellsShape } from './shells-shape'
import { band, type Cut, curvedPlate, pin, type Round, shaft, type Solid, strips, wires } from './solids'
import type { Point3 } from './stage'
import { RIGHT } from './view'

/** Where the drawing lets a half differ from a perfect one, away from its groove. As drawn, in mm on the stage. */
export type HalfRest = {
  /** How far its open face dips in the middle, and how far apart the two planes are that it stays between. */
  dip: number
  limit: number
  /** Its back, below the middle of its limits, and how far from there it may be. */
  back: number
  room: number
  /** How far its outside is out, and how far out and in that may be. */
  out: number
  band: Vec2 | undefined
  /** The two holes, measured from the axis of the groove, and where their axes have to stay. */
  holes: readonly ShownCylinder[]
  zones: readonly PinZone[]
}
export type Reject = { offset: number; /** Whether the drawing takes it back. Nothing can be measured without a zone that is held still. */ passes: boolean }
export type ShellsLook = {
  pose: ShellsPose
  shape: ShellsShape
  own: Groove
  mate?: Groove | undefined
  /** The radius of the motor as drawn. */
  motor?: number | undefined
  /** The band that the groove has to stay in. */
  zone?: { outside: number; inside: number } | undefined
  rest?: HalfRest | undefined
  rejects?: readonly Reject[] | undefined
  picked?: number | undefined
}

const COLORS = { half: '#e6b84f', mate: '#d9a83f', motor: '#a3aca8', dark: '#4b4740', battery: '#5d564d', wood: '#c99a5f', plate: '#aeb4b0', pin: '#8b8478', out: '#b3261e', back: '#5d8a4f' }
/** Where everything is cut across, just past the grip. */
export const cutAt = ({ half: { grip } }: HalfBody) => Math.max(...grip.map((p) => p[0])) + 7
const SMALL = 0.37
const [COLUMNS, WIDE, DEEP, BOARD] = [4, 53, 58, 15]

/** Without the texture places that some shapes bring along, so that all of them can be one. */
const bare = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
  return g
}

/** Turns a shape made across the groove, as sideways and up, so that what was its height runs along the groove. */
const alongGroove = (geometry: THREE.BufferGeometry) =>
  geometry.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)))

/** The mirror image, with its triangles turned round so that light still falls on its outside. */
function mirrored(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geometry.scale(1, 1, -1)
  for (const { array } of [g.getAttribute('position'), g.getAttribute('normal')]) {
    for (let i = 0; i < array.length; i += 9) for (let k = 3; k < 6; k++) {
      const kept = array[i + k] as number
      array[i + k] = array[i + k + 3] as number
      array[i + k + 3] = kept
    }
  }
  return g
}

/** Half of the housing, lying on its back with its open face at 0 and the middle of its groove above the middle of the stage. */
function halfSolid(shape: ShellsShape, groove: Groove, { rest, mirror = false, cut = false }: { rest?: HalfRest | undefined; mirror?: boolean; cut?: boolean } = {}): Solid {
  const { body } = shape
  const { cradle, high } = body
  const half = rest?.out ? grown(body.half, rest.out) : body.half
  const middle = middleX(body)
  const [low, tall] = [-high - (rest?.back ?? 0), high + (rest?.back ?? 0)]
  const at = (points: readonly Vec2[]) => points.map(([x, y]): Vec2 => [x - middle, y - cradle.at])
  const { cap, grip } = piecesOf({ half, cradle })
  const holes = rest?.holes ?? body.holes.map((h): ShownCylinder => { const [c = [0, 0] as Vec2] = at(h.centers); return { top: c, bottom: c, radius: (h.size.min + h.size.max) / 4 } })
  const [near, far] = shape.arcs(groove)
  const end = cut ? cutAt(body) : half.barrel.to
  const across = (arc: readonly Vec2[]) => shape.across(arc, rest?.out ?? 0).map(([s, z]): Vec2 => [s, z === -high ? low : z])
  const pieces = [
    curvedPlate(at(cap), low, tall, { holes: holes.slice(1) }).body, curvedPlate(at(grip), low, tall, { holes: holes.slice(0, 1) }).body,
    alongGroove(curvedPlate(across(far), cradle.from - middle, end - cradle.from - (cut ? 0.03 : 0), { under: across(near) }).body),
  ].map(bare)
  let whole = mergeGeometries(pieces)
  if (rest?.dip) {
    whole = strips(whole, 5)
    const spots = whole.getAttribute('position')
    const along = (x: number, y: number) => x * RIGHT[0] + (y - middleOf(shape)) * RIGHT[1]
    const reach = Math.max(...at(silhouetteOf({ half, cradle })).map((p) => Math.abs(along(...p))))
    for (let i = 0; i < spots.count; i++) {
      // Nothing is left standing above the face where it dips.
      const face = -rest.dip * (1 - Math.min(1, (along(spots.getX(i), spots.getY(i)) / reach) ** 2))
      if (spots.getZ(i) > face - 1e-4) spots.setZ(i, face)
    }
  }
  const face = cut ? alongGroove(bare(new THREE.ShapeGeometry(new THREE.Shape(across(near).map(([x, y]) => new THREE.Vector2(x, y)))))).translate(end - middle, 0, 0) : undefined
  const turned = mirror ? mirrored : (g: THREE.BufferGeometry) => g
  return { body: turned(whole), ...(face && { section: turned(face) }) }
}
/** What is above the middle of the stage: halfway along the barrel. */
export const middleX = ({ half: { barrel } }: HalfBody) => (barrel.from + barrel.to) / 2

/** Two halves of a housing, the motor between them, everything they are checked and tried with, and the pallet of those that were turned down. */
export class ShellsScenery implements Scenery<ShellsLook> {
  readonly objects: readonly THREE.Object3D[]
  private readonly drill = new THREE.Group()
  private readonly bed = new THREE.Group()
  private readonly own = new PartMesh(COLORS.half, 200)
  private readonly mate = new PartMesh(COLORS.mate, 201)
  private readonly motor = new THREE.Group()
  private readonly can = new PartMesh(COLORS.motor, 203)
  private readonly chuck = new PartMesh(COLORS.dark)
  private readonly jaws = new PartMesh(COLORS.motor)
  private readonly screw = new PartMesh('#c9b27a')
  private readonly trigger = new PartMesh(COLORS.dark)
  private readonly battery = new PartMesh(COLORS.battery)
  private readonly wood = new PartMesh(COLORS.wood)
  private readonly plate = new PartMesh(COLORS.plate)
  private readonly pins = [new PartMesh(COLORS.pin), new PartMesh(COLORS.pin)] as const
  private readonly pallet = new THREE.Group()
  private readonly small: { half: PartMesh; stickers: Record<'out' | 'back', PartMesh> }[] = []
  room = { width: 226, height: 168, middle: 18, cutMiddle: 18 }

  constructor(private readonly plan: { body: HalfBody; rejects?: readonly number[] | undefined }) {
    const { body, rejects = [] } = plan
    this.motor.add(this.can.group, this.chuck.group, this.jaws.group, this.screw.group, this.trigger.group)
    this.drill.add(this.own.group, this.mate.group, this.motor)
    this.bed.add(this.plate.group, this.battery.group, this.wood.group, ...this.pins.map((p) => p.group))
    this.drill.matrixAutoUpdate = false
    const rows = Math.ceil(rejects.length / COLUMNS)
    const boards = new PartMesh('#b98d5a')
    const under = new PartMesh('#a0784a')
    boards.update('boards', () => ({ body: mergeGeometries(Array.from({ length: 2 * rows + 1 }, (_, i) => { const y = (i - rows) * (DEEP / 2); return bare(curvedPlate(box(-(COLUMNS * WIDE) / 2 - 7, y - 11, (COLUMNS * WIDE) / 2 + 7, y + 11), BOARD - 5, 5).body) })) }))
    under.update('under', () => ({ body: mergeGeometries([-1, 0, 1].map((i) => bare(curvedPlate(box(i * ((COLUMNS * WIDE) / 2 - 6) - 8, -(rows * DEEP) / 2 - 7, i * ((COLUMNS * WIDE) / 2 - 6) + 8, (rows * DEEP) / 2 + 7), 0, BOARD - 5.02).body))) }))
    if (rejects.length) this.pallet.add(boards.group, under.group)
    for (let i = 0; i < rejects.length; i++) {
      const one = { half: new PartMesh(COLORS.half), stickers: { out: new PartMesh(COLORS.out), back: new PartMesh(COLORS.back) } }
      for (const sticker of Object.values(one.stickers)) sticker.update('sticker', () => pin([34 - middleX(body), 13 - body.cradle.at], 10, 0.05, 1.1))
      one.half.group.add(one.stickers.out.group, one.stickers.back.group)
      one.half.group.scale.setScalar(SMALL)
      this.pallet.add(one.half.group)
      this.small.push(one)
    }
    this.objects = [this.drill, this.bed, this.pallet]
  }

  cut({ pose }: ShellsLook): Cut | undefined {
    return pose.cut ? { through: [0, 0], toward: this.front({ pose }) } : undefined
  }

  /** From in front of the nose. */
  front({ pose: { yaw } }: Pick<ShellsLook, 'pose'>): Vec2 { return [Math.cos(yaw), Math.sin(yaw)] }

  build(look: ShellsLook, paint: Paint): void {
    const { pose, shape } = look
    const { body } = shape
    this.room = { ...pose.room, cutMiddle: pose.room.middle }
    this.drill.matrix.copy(matrixOf(pose))
    this.drill.visible = Math.abs(pose.aside) < 1
    this.bed.rotation.z = pose.yaw
    this.bed.position.set(...sideways(pose, pose.shift), 0).add(new THREE.Vector3(RIGHT[0], RIGHT[1], 0).multiplyScalar(pose.aside * 330))

    this.own.update([look.own, look.rest, pose.cut, shape.factor], () => halfSolid(shape, look.own, { rest: look.rest, cut: pose.cut }))
    const { up, over, swing, slide } = pose.own
    this.own.group.position.set(slide[0], slide[1], up)
    this.own.group.rotation.set(over * Math.PI, 0, 0)
    if (swing) {
      // On its plate it can still turn about the first pin.
      const [x = 0, y = 0] = this.holeAt(0)
      const turned = new THREE.Vector2(x, -y).rotateAround(new THREE.Vector2(0, 0), swing)
      this.own.group.rotation.set(Math.PI, 0, -swing)
      this.own.group.position.add(new THREE.Vector3(x - turned.x, -y - turned.y, 0))
    }

    const { mate, motor } = look
    this.mate.group.visible = mate !== undefined && Math.abs(pose.mate.aside) < 1
    if (mate) this.mate.update([mate, pose.cut, shape.factor], () => halfSolid(shape, mate, { mirror: true, cut: pose.cut }))
    this.mate.group.position.copy(this.beside(pose.mate.aside, pose.yaw)).setZ(pose.mate.up)
    this.motor.visible = motor !== undefined && pose.motor.up < 74
    if (motor !== undefined) this.buildMotor(motor, look)

    this.buildBed(pose, body)
    this.buildPallet(look)
    this.paint(look, paint)
  }

  /** So far to the right in the picture, in the directions of the drill lying down. */
  private beside(aside: number, yaw: number): THREE.Vector3 {
    return new THREE.Vector3(RIGHT[0], RIGHT[1], 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), -yaw).multiplyScalar(aside * 330)
  }

  private holeAt(i: 0 | 1): Vec2 {
    const { body } = this.plan
    const [x, y] = body.holes[i]?.centers[0] ?? [0, 0]
    return [x - middleX(body), y - body.cradle.at]
  }

  private buildMotor(radius: number, { pose, shape: { body } }: ShellsLook): void {
    const { nose, trigger } = drillParts(body)
    const { cradle: { from, at } } = body
    const middle = middleX(body)
    const end = pose.cut ? cutAt(body) - 0.03 : body.half.barrel.to
    const flat: readonly [Vec2, Vec2] = [[0, 0], [0, 0]]
    const round = (a: number, b: number, r: number, s = r): Round => ({ u: [a - middle, b - middle], radius: [r, s], center: flat })
    this.can.update([radius, pose.cut], () => {
      const parts = [round(from + 1.5, from + 5, radius * 0.6), round(from + 5, Math.min(end, 106), radius), ...(pose.cut ? [] : [round(106, end, radius * 0.86)])]
      const face = pose.cut ? alongGroove(bare(new THREE.CircleGeometry(radius, 72))).translate(end + 0.03 - middle, 0, 0) : undefined
      return { body: shaft(parts, [1, 0], [0, 1]).body, ...(face && { section: face }) }
    })
    this.motor.position.set(0, pose.motor.off[0], pose.motor.up + (pose.motor.up > 0 && pose.motor.off[1] === 0 ? 0 : pose.motor.off[1]))
    for (const part of [this.chuck, this.jaws, this.screw, this.trigger]) part.group.visible = !pose.cut
    if (pose.cut) return
    this.chuck.update('chuck', () => ({ body: shaft(nose.filter((n) => n.what !== 'bit').map((n) => round(...n.x, ...n.radius)), [1, 0], [0, 1]).body }))
    const [grips, bit] = [nose.find((n) => n.what === 'chuck'), nose.at(-1)]
    if (grips && bit) {
      // Something on it that is not round, so that it can be seen to turn.
      this.jaws.update('jaws', () => ({ body: mergeGeometries([
        ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i * Math.PI) / 3; const [s, z] = [Math.cos(a), Math.sin(a)].map((k) => k * (grips.radius[0] - 0.4)) as [number, number]; return bare(shaft([{ ...round(grips.x[0] + 2, grips.x[1] - 2, 1.7), center: [[s, z], [s, z]] }], [1, 0], [0, 1]).body) }),
        bare(shaft([round(...bit.x, ...bit.radius)], [1, 0], [0, 1]).body),
      ]) }))
      this.jaws.group.rotation.x = pose.motor.turn * 2 * Math.PI
      const tip = bit.x[1]
      this.screw.update('screw', () => ({ body: shaft([round(tip - 1, tip + 1.6, 5.2), round(tip + 1.6, tip + 22, 2.1), round(tip + 22, tip + 26, 2.1, 0.3)], [1, 0], [0, 1]).body }))
      this.screw.group.visible = pose.wood < 1
      // Once it is all the way in, it leaves with the wood.
      this.screw.group.position.x = pose.feed > 0.99 ? pose.wood * 330 : 0
    }
    this.trigger.update('trigger', () => ({ body: curvedPlate(trigger.outline.map(([x, y]): Vec2 => [x - middle, y - at]), -trigger.half, 2 * trigger.half).body }))
  }

  private buildBed(pose: ShellsPose, body: HalfBody): void {
    const { cradle, half } = body
    const middle = middleX(body)
    const outline = silhouetteOf(body)
    const [xs, ys] = [outline.map((p) => p[0] - middle), outline.map((p) => cradle.at - p[1])]
    this.plate.update('plate', () => ({ body: curvedPlate(box(Math.min(...xs) - 12, Math.min(...ys) - 12, Math.max(...xs) + 12, Math.max(...ys) + 12), 0, PLATE).body }))
    const beside = this.beside(pose.plate.aside, pose.yaw)
    this.plate.group.position.copy(beside)
    this.plate.group.visible = pose.plate.aside < 1
    this.pins.forEach((mesh, i) => {
      const hole = body.holes[i]
      const [x, y] = this.holeAt(i as 0 | 1)
      mesh.update('pin', () => (hole ? pin([x, -y], hole.size.min / 2 - 0.15, 0, 1) : undefined))
      const up = (pose.plate.pins[i] ?? 0) * (body.high + 7)
      mesh.group.scale.z = Math.max(0.01, up)
      mesh.group.position.copy(beside).setZ(PLATE)
      mesh.group.visible = pose.plate.aside < 1 && up > 0.1
    })

    const { battery } = drillParts(body)
    this.battery.update('battery', () => ({ body: curvedPlate(box(battery.x[0] - middle, -battery.half, battery.x[1] - middle, battery.half), 0, battery.y[1] - battery.y[0] - 0.05).body }))
    this.battery.group.position.set(pose.battery * 330 + pose.feed * FEED, 0, 0)
    this.battery.group.visible = pose.battery < 1
    const tip = (drillParts(body).nose.at(-1)?.x[1] ?? half.barrel.to) - middle + 27
    const axis = cradle.at - battery.y[0]
    this.wood.update('wood', () => ({ body: mergeGeometries([curvedPlate(box(tip, -30, tip + 24, 30), 9, axis + 26), curvedPlate(box(tip - 14, -38, tip + 42, 38), 0, 8.95)].map((s) => bare(s.body))) }))
    this.wood.group.position.set(pose.wood * 330, 0, 0)
    this.wood.group.visible = pose.wood < 1
  }

  private buildPallet({ pose, shape, rejects = [], picked }: ShellsLook): void {
    const { aside, gone } = pose.pallet
    slideAside(this.pallet, aside, 0)
    this.pallet.rotation.z = YAW.pallet
    if (!this.pallet.visible) return
    const back = rejects.flatMap((r, i) => (r.passes ? [i] : []))
    this.small.forEach(({ half, stickers }, i) => {
      const reject = rejects[i]
      half.group.visible = reject !== undefined
      if (!reject) return
      half.update([reject.offset, shape.factor], () => halfSolid(shape, { offsets: shape.even(reject.offset) }))
      // One after the other, those that are taken back leave.
      const turn = back.indexOf(i)
      const own = turn < 0 ? 0 : Math.max(0, Math.min(1, gone * (1 + 0.24 * back.length) - 0.24 * turn))
      const away = this.beside(1.1 * Math.max(0, own - 0.3) / 0.7, YAW.pallet)
      const [x, y] = palletPlace(i, rejects.length)
      half.group.position.set(x + away.x, y + away.y, BOARD + SMALL * shape.body.high + (i === picked ? 16 : 0) + 34 * Math.min(1, own / 0.3))
      half.group.visible = own < 1
      stickers.out.group.visible = !reject.passes
      stickers.back.group.visible = reject.passes
    })
  }

  private paint(look: ShellsLook, paint: Paint): void {
    const { pose, shape, zone, rest } = look
    const { body } = shape
    const { cradle, high } = body
    if (Math.abs(pose.aside) >= 1) return
    const middle = middleX(body)
    const matrix = matrixOf(pose)
    const onDrill: Paint = (geometry, kind) => { if (geometry) paint(geometry.applyMatrix4(matrix), kind) }
    const [from, to] = [cradle.from - middle, (pose.cut ? cutAt(body) : body.half.barrel.to) - middle]

    if (zone && pose.zone > 0.5) {
      const [near, far] = shape.zone(zone, look.own.at)
      const count = near.length / 2
      for (const flip of look.mate && pose.mate.aside < 0.01 && pose.cut ? [false, true] : [false]) {
        const put = (g: THREE.BufferGeometry) => (flip ? g.scale(1, 1, -1).translate(0, 0, pose.mate.up) : g.translate(0, 0, pose.own.up))
        onDrill(put(alongGroove(curvedPlate(far, from + 0.4, to - from + 0.2, { under: near }).body)))
        const lines = [[near, from + 0.4], [far, to + 0.7]].flatMap(([ring, x]) => (ring as Vec2[]).flatMap(([s, z], i, all) => { const next = all[i + 1]; return next && i !== count - 1 ? [[[x as number, s, z], [x as number, next[0], next[1]]] as const] : [] }))
        const rims = [0, count - 1, count, 2 * count - 1].map((i) => [[from + 0.4, ...(near[i] as Vec2)], [to + 0.7, ...(far[i] as Vec2)]] as const)
        onDrill(put(wires([...lines, ...rims], 0.5)), 'line')
      }
    }
    if (rest) this.paintRest(rest, body, onDrill)

    // What holds the half while it is checked.
    const bed = new THREE.Matrix4().makeTranslation(this.bed.position).multiply(new THREE.Matrix4().makeRotationZ(pose.yaw))
    const onBed: Paint = (geometry, kind) => { if (geometry) paint(geometry.applyMatrix4(bed), kind) }
    if (pose.marks.face > 0.5) {
      const outline = silhouetteOf(body).map(([x, y]): Vec2 => [x - middle, cradle.at - y]).reverse()
      onBed(band(offsetOutline(outline, 3.2), offsetOutline(outline, 0.2), PLATE + 0.05, 0.7))
    }
    for (const [i, mark] of [pose.marks.first, pose.marks.second].entries()) {
      if (mark <= 0.5) continue
      const [x, y] = this.holeAt(i as 0 | 1)
      onBed(new THREE.TorusGeometry(6.4, 1.1, 10, 40).translate(x, -y, PLATE + high + 0.6))
    }
    if (pose.clash > 0.5 && look.motor !== undefined) this.paintClash(look, [from, to], onDrill)
  }

  /** Where the motor touches both rims of a groove that is too narrow, or knocks from side to side in one that is too wide. */
  private paintClash({ pose, shape, own, mate, motor = 0 }: ShellsLook, [from, to]: Vec2, paint: Paint): void {
    const [lower] = shape.arcs(own)
    const [upper] = mate ? shape.arcs(mate) : [lower]
    const line = (s: number, z: number) => wires([[[from + 1, s, z], [to + 0.5, s, z]]], 1.9)
    if (pose.mate.up > 1e-3) {
      for (const [arc, z] of [[lower, 0], [upper, pose.mate.up]] as const) for (const [s] of [arc[0], arc.at(-1)] as Vec2[]) paint(line(s, z), 'clash')
      // How far apart they stay, on both sides.
      if (pose.cut) for (const side of [-1, 1]) {
        const s = side * (shape.body.half.barrel.wide / 2 + 5)
        paint(wires([[[to + 0.4, s, 0], [to + 0.4, s, pose.mate.up]], ...[0, pose.mate.up].map((z) => [[to + 0.4, s - 3, z], [to + 0.4, s + 3, z]] as const)], 0.8), 'clash')
      }
      return
    }
    const [y, z] = pose.motor.off
    if (!pose.cut) {
      const long = Math.hypot(y, z) || 1
      paint(line((y / long) * motor + y, (z / long) * motor + z), 'clash')
      // Strokes over or under the chuck, on the side that it is being thrown to.
      const side = y < 0 ? -1 : 1
      const over = ([x, s]: Vec2): Point3 => [to + x, side * (motor + s), 0]
      for (const [out, wide] of [[7, 7], [14, 11]] as const) paint(wires([-1, -0.5, 0, 0.5].map((a) => [over([16 + a * wide, out - 4 * a * a]), over([16 + (a + 0.5) * wide, out - 4 * (a + 0.5) ** 2])]), 1.7), 'clash')
      return
    }
    // The room that is left around it.
    const loop: Vec2[] = [...lower.map(([s, k]): Vec2 => [s, k]), ...upper.map(([s, k]): Vec2 => [s, -k]).reverse()]
    const outer = new THREE.Shape(loop.map(([s, k]) => new THREE.Vector2(s, k)))
    outer.holes.push(new THREE.Path().absarc(y, z, motor, 0, 2 * Math.PI))
    paint(alongGroove(bare(new THREE.ShapeGeometry(outer))).translate(to + 0.4, 0, 0), 'clash')
  }

  private paintRest({ holes, zones, limit, room, band: between }: HalfRest, body: HalfBody, paint: Paint): void {
    const { cradle, high } = body
    const outline = silhouetteOf(body).map(([x, y]): Vec2 => [x - middleX(body), y - cradle.at])
    const edge = offsetOutline(outline, 1.6)
    for (const zone of zones) paintPin({ ...zone, short: false }, -high, high, paint)
    if (zones.length) for (const hole of holes) paint(axisLine(hole, -high, high), 'line')
    // Two thin planes, so that the dip of the face shows between them.
    if (limit) for (const z of [0, -limit - 0.7]) paint(band(edge, offsetOutline(edge, -1.7), z, 0.7))
    if (room) paintLimits(edge, -high, room, paint)
    if (between) paintShell({ outer: offsetOutline(outline, between[0]), inner: offsetOutline(outline, -between[1]), closed: true }, -high, high, paint)
  }
}
/** A place on the drill, on the bench: along the motor from the middle of the barrel, toward the top of the housing, and out of the open face. */
export function onStage(pose: ShellsPose, [x, y, z]: Point3): Point3 {
  const at = new THREE.Vector3(x, y, z).applyMatrix4(matrixOf(pose))
  return [at.x, at.y, at.z]
}
/** The middle of the groove of one of the halves on the pallet. */
export function onPallet({ pallet: { aside } }: ShellsPose, { body }: ShellsShape, index: number, count: number, picked: boolean): Point3 {
  const [x, y] = palletPlace(index, count)
  const [c, s] = [Math.cos(YAW.pallet), Math.sin(YAW.pallet)]
  return [c * x - s * y + RIGHT[0] * aside * 330, s * x + c * y + RIGHT[1] * aside * 330, BOARD + SMALL * body.high * 0.6 + (picked ? 16 : 0)]
}
/** The first ones lie in front, where no paper tag hides them. */
const palletPlace = (i: number, count: number): Vec2 => [((i % COLUMNS) - (COLUMNS - 1) / 2) * WIDE, (Math.floor(i / COLUMNS) - (Math.ceil(count / COLUMNS) - 1) / 2) * DEEP + 16]

/** How far the drill moves forward while the screw goes in. */
const FEED = 17

const box = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const sideways = ({ yaw }: ShellsPose, by: number): Vec2 => [-Math.sin(yaw) * by, Math.cos(yaw) * by]

/** Where the drill is: from its own directions, along the motor, toward its top and out of the open face, to the bench. */
export function matrixOf(pose: ShellsPose): THREE.Matrix4 {
  const { yaw, roll, shift, aside, lift, feed } = pose
  const [x, y] = sideways(pose, shift)
  return new THREE.Matrix4().makeTranslation(x + RIGHT[0] * aside * 330 + Math.cos(yaw) * feed * FEED, y + RIGHT[1] * aside * 330 + Math.sin(yaw) * feed * FEED, lift)
    .multiply(new THREE.Matrix4().makeRotationZ(yaw)).multiply(new THREE.Matrix4().makeRotationX((roll * Math.PI) / 2))
}
