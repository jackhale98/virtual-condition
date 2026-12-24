import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { circle, hull, type Kit } from '../parts/machines/kit'
import { makeCrate } from './bench'
import { type BuiltRest, type BuiltZone, stack } from './built-scenery'
import { crescent, type ShownCylinder } from './exaggerate'
import { wash } from './ink'
import { KitProps } from './machines/kit-props'
import type { Lying, MountPose, MountSeat } from './mount-film'
import { contact, holeAt, madeOutlines, MOUNT, type MountShape, placed, turned } from './mount-shape'
import { paintRest } from './plate-rest'
import { axisLine, type Paint, paintPin, paintShell, PartMesh, RIGHT, type Scenery, slideAside, towardViewer } from './scenery'
import { type Cut, curvedPlate, offsetOutline, rod, slab, wires } from './solids'
import type { Point3 } from './stage'

export type MountLook = {
  pose: MountPose
  shape: MountShape
  zone?: Pick<BuiltZone, 'at' | 'radius' | 'shape' | 'short'> | undefined
  /** In place of its sides and its hole: what the locked frames let the bracket be. */
  rest?: BuiltRest | undefined
}
export type MountOn = { shape: MountShape; machine?: Kit | undefined }

const [METAL, FIXTURE, STEEL] = ['#dbe3e4', '#a7b094', '#a3aca8']
const STOP = 13
/** How close to a support counts as touching it, as drawn. */
const TOUCHES = 0.25
/** In how many slices an overlap is painted where a hole leans, and how thin one is too thin to paint. */
const [SLICES, THIN] = [20, 0.12]

const box = ([x0, x1]: Vec2, [y0, y1]: Vec2): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
/** The way across the bench that is this way on the drawing. */
const across = ([x, y, z]: Point3): Point3 => [y, -x, z]

/** One bracket against the fixture that measures it, and then three of them on their wing. */
export class MountScenery implements Scenery<MountLook> {
  readonly objects: readonly THREE.Object3D[]
  private readonly parts = [0, 1, 2].map(() => ({ mesh: new PartMesh(METAL), holder: new THREE.Group(), line: new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16')) }))
  private readonly base = new PartMesh(FIXTURE, 201)
  private readonly stops = { long: new PartMesh(FIXTURE, 202), end: new PartMesh(FIXTURE, 202), behind: new PartMesh(FIXTURE, 202) }
  private readonly fixture = new THREE.Group()
  private readonly stub = new THREE.Group()
  private readonly pin = new PartMesh(STEEL, 203)
  private readonly crate = makeCrate()
  private readonly machine: KitProps | undefined
  private view = { wide: 0, cut: 0 }

  constructor(private readonly plan: MountOn, alone = false) {
    const { shape, machine } = plan
    for (const { mesh, holder, line } of this.parts) {
      holder.matrixAutoUpdate = false
      holder.add(mesh.group, line)
    }
    this.fixture.add(this.base.group, this.stops.long.group, this.stops.end.group, this.stops.behind.group)
    // Its ribs run along the brackets, so the wing stands as they lie and not square to the view.
    this.machine = machine && new KitProps(machine, ([u, v]) => [-v, u])
    const [cx = 0, cy = 0] = shape.centers[0] ?? []
    this.machine?.group.position.set(cx, cy, 0)

    const { size: [w, h] } = shape.body
    const flat = (x: Vec2, y: Vec2) => box(x, y).map(shape.toStage)
    this.base.update('base', () => curvedPlate(flat([-6, w + 8], [-6, h + 8]), 0, MOUNT.base))
    this.stops.long.update('long', () => curvedPlate(flat([10, shape.flat[0] - 8], [-STOP, 0]), 0, shape.stops))
    this.stops.behind.update('behind', () => curvedPlate(flat([10, w - 10], [h, h + STOP]), 0, shape.stops))
    this.stops.end.update('end', () => curvedPlate(flat([-STOP, 0], [4, h - 4]), 0, shape.stops))
    const paint = machine?.pieces[0]?.color ?? FIXTURE
    const clear = w - shape.flat[0] + 14
    ;([[[0, w - clear - 14], [-9, h + 4], 0, MOUNT.base], [[10, w - clear - 18], [-8, 0], MOUNT.base, MOUNT.base + shape.depth + 5], [[-9, 0], [-20, h + 14], 0, MOUNT.base + 1.7 * shape.depth]] as const).forEach(([x, y, from, to], i) => {
      const mesh = new PartMesh(paint, 201 + i)
      mesh.update('stub', () => curvedPlate(flat(x, y), from, to - from))
      this.stub.add(mesh.group)
    })
    this.objects = [...this.parts.map((p) => p.holder), this.crate, ...(alone ? [] : [this.fixture, this.stub, this.pin.group, ...(this.machine ? [this.machine.group] : [])])]
  }

  /** The bracket by itself, or as much of the bench as the whole wing takes. */
  get room() {
    const { wide, cut } = this.view
    const mix = (near: number, far: number, close: number) => near + (far + (close - far) * cut - near) * wide
    // A part that stands high needs more room above it.
    const tall = Math.max(0, this.plan.shape.depth - 60)
    return { width: mix(206, 246, 130), height: mix(176 + 0.7 * tall, 268, 206), middle: mix(38 + 0.5 * tall, 98, 98), cutMiddle: mix(38, 98, 98) }
  }

  /** Through the pin, straight across the brackets, so that the cut shows whether their holes are in line. */
  cut({ pose, shape }: MountLook): Cut | undefined {
    const [center] = shape.centers
    return pose.cut && center ? { through: center, toward: towardViewer([1, 0]) } : undefined
  }

  build(look: MountLook, paint: Paint): void {
    const { pose, shape, rest, zone } = look
    const cut = this.cut(look)
    this.view = { wide: pose.wide, cut: pose.view }

    this.parts.forEach(({ mesh, holder, line }, i) => {
      const bracket = pose.brackets[i]
      holder.visible = bracket !== undefined && Math.abs(bracket.aside) < 1
      if (!bracket || !holder.visible) return
      const { made, turn } = bracket
      const shift = this.shift(shape, bracket)
      const [sx, sy] = across(shift)
      const own = cut && { ...cut, through: [cut.through[0] - sx, cut.through[1] - sy] as Vec2 }
      const holes: ShownCylinder[] = [made.hole]
      mesh.update([made, rest, own], () => stack(shape, holes, rest ?? { top: 0, room: 0, form: 0, limit: 0, zones: [], outlines: madeOutlines(shape, made.skew, own !== undefined) }, own))
      holder.matrix.makeBasis(...([[0, 1, 0], [-1, 0, 0], [0, 0, 1]] as Point3[]).map((way) => new THREE.Vector3(...across(turned(way, turn)))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3])
      const [w, h] = shape.body.size
      const middle = across(placed([w / 2, h / 2, 0], turn, shift))
      const aside = 330 * bracket.aside
      const [ox, oy] = [h / 2, -w / 2]
      holder.matrix.setPosition(middle[0] - ox + RIGHT[0] * aside, middle[1] - oy + RIGHT[1] * aside, middle[2] + bracket.foot)
      line.visible = !rest && !pose.cut && pose.wide < 0.5
      if (!line.visible) return
      line.geometry.dispose()
      line.geometry = axisLine(made.hole, 0, shape.depth)
    })

    slideAside(this.fixture, pose.stub ? 1 : pose.fixture.aside)
    this.base.group.visible = pose.stops.face
    this.stops.long.group.visible = pose.stops.long
    this.stops.end.group.visible = pose.stops.end
    this.stops.behind.group.visible = pose.behind === true
    this.stub.visible = pose.stub !== undefined
    slideAside(this.crate, pose.crate.aside)

    const [cx = 0, cy = 0] = shape.centers[0] ?? []
    this.pin.update([pose.stub], () => pose.stub && curvedPlate(circle([cx, cy], pose.stub.pin, 72), 2, MOUNT.base + shape.depth + 16))
    if (this.machine && this.plan.machine) {
      const [x, y] = pose.line.at
      const moves = this.plan.machine.moves({ start: pose.start, run: pose.run, fate: pose.fate, line: { at: [y, -x], through: pose.line.through, deep: pose.line.deep } })
      this.machine.pose({ moves, aside: pose.machine.aside, cut: cut && { ...cut, through: [cut.through[0] - cx, cut.through[1] - cy] } })
    }

    if (zone) paintPin({ at: zone.at, radius: zone.radius, shape: zone.shape, short: zone.short }, MOUNT.base, shape.depth, paint)
    const [first] = pose.brackets
    if (rest && first) {
      const lift = first.foot + first.away[2]
      paintRest({ ...rest, zones: [] }, shape.pieces[0]?.outline ?? [], lift, shape.depth, paint)
      for (const { shell, from, to } of rest.zones) paintShell(shell, lift + from, to - from, paint)
    } else if (first && pose.touch > 0.02) this.paintTouch(shape, first, pose, paint)
    if (pose.clash > 0.5) this.paintClash(look, cut, paint)
    if (pose.check > 0.5 && pose.largest) this.paintLargest(pose.largest, [cx, cy], cut, paint)
  }

  private shift(shape: MountShape, { made, turn, away, far }: Lying): Point3 {
    const by = contact(shape, made.skew, turn, far)
    return [by[0] + away[0], by[1] + away[1], by[2] + away[2]]
  }

  /** Marking blue wherever the bracket touches a support: all over, along a line, or only at one point. */
  private paintTouch(shape: MountShape, bracket: Lying, { stops, touch, stub, behind }: MountPose, paint: Paint): void {
    const { made, turn, foot } = bracket
    const { flat: [w, h], depth } = shape
    const shift = this.shift(shape, bracket)
    const outlines = madeOutlines(shape, made.skew, false)
    const [under = [], over = []] = [outlines[0]?.under, outlines[0]?.top].map((o) => o?.map(([x, y]): Vec2 => [shape.body.size[0] / 2 - y, x + shape.body.size[1] / 2]))
    const at = (points: readonly Vec2[], z: number) => points.map((p) => placed([...p, z], turn, shift))
    const near = (points: readonly Vec2[], [x, y]: Vec2) => points.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? b : a), points[0] ?? [0, 0])
    const side = (list: readonly Vec2[]) => [...at(list.map((p) => near(under, p)), 0), ...at(list.map((p) => near(over, p)), depth)]
    const [, deep] = shape.body.size
    const faces: [MountSeat | 'behind', 0 | 1 | 2, Point3[]][] = [['face', 2, at(under, 0)], ['long', 1, side([[0, 0], [w, 0]])], ['end', 0, side([[0, 0], [0, h]])], ['behind', 1, side([[0, deep], [shape.body.size[0], deep]])]]
    for (const [seat, k, points] of faces) {
      if (seat === 'behind' ? !behind : !stops[seat] && !stub) continue
      const wall = seat === 'behind' ? deep : 0
      const on = points.filter((p) => Math.abs(p[k] - wall) < TOUCHES)
      if (!on.length) continue
      const flat = hull(on.map((p): Vec2 => (k === 2 ? [p[0], p[1]] : k === 1 ? [p[0], p[2]] : [p[1], p[2]])))
      const wide = Math.max(...on.flatMap((p) => on.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))))
      const [a, b] = on.flatMap((p) => on.map((q) => [p, q] as const)).find(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > wide - 1e-9) ?? []
      const area = Math.abs(flat.reduce((sum, p, i) => { const q = flat[(i + 1) % flat.length] as Vec2; return sum + p[0] * q[1] - q[0] * p[1] }, 0)) / 2
      const stage = (p: Point3): Point3 => [...shape.toStage([p[0], p[1]]), foot + p[2]]
      if (area > 40) {
        if (k === 2) paint(slab(offsetOutline(flat.map(shape.toStage), 1.3 * touch), foot - 0.7, 1.4))
        else paint(mergeGeometries(flat.map((p, i) => { const q = flat[(i + 1) % flat.length] as Vec2; const put = ([m, z]: Vec2): Point3 => stage(k === 1 ? [m, wall, z] : [0, m, z]); return rod(put(p), put(q), 1.1 * touch) })))
      } else if (a && b && wide > 6) paint(rod(stage(a), stage(b), 1.6 * touch))
      else if (a) paint(new THREE.SphereGeometry(3.4 * touch, 20, 14).translate(...stage(a)))
    }
  }

  /** Where there is metal in the way of the pin, in the bracket that it does not get through. */
  private paintClash({ pose, shape }: MountLook, cut: Cut | undefined, paint: Paint): void {
    const { brackets, line, stub } = pose
    const stopped = stub ? brackets[0] : brackets[line.through ? 0 : 1]
    if (!stopped) return
    const [cx = 0, cy = 0] = shape.centers[0] ?? []
    const pin = { at: [cx + line.at[0], cy + line.at[1]] as Vec2, radius: shape.pin / 2 }
    const shift = this.shift(shape, stopped)
    for (let i = 0; i < SLICES; i++) {
      const [x, y] = holeAt(shape, stopped.made, stopped.turn, shift, (i + 0.5) / SLICES)
      const { radius } = stopped.made.hole
      if (Math.hypot(pin.at[0] - x, pin.at[1] - y) + pin.radius - radius < THIN) continue
      const from = stopped.foot + (shape.depth * i) / SLICES
      paint(slab(crescent(pin, { at: [x, y], radius }), from, shape.depth / SLICES + (i === SLICES - 1 ? 0.5 : 0), cut), 'clash')
    }
  }

  /** The two sides of the largest pin that would go through all three, on the cut. */
  private paintLargest({ at: [x, y], radius }: { at: Vec2; radius: number }, [cx, cy]: Vec2, cut: Cut | undefined, paint: Paint): void {
    const { feet = [], holds } = this.plan.machine ?? { holds: { long: 0 } }
    const [low, high] = [Math.min(...feet) - 9, Math.max(...feet) + holds.long + 9]
    const out = cut ? cut.toward[1] * 0.8 : 0
    paint(wires([-1, 1].map((way) => { const px = cx + x + way * radius; return [[px, cy + (cut ? 0 : y) + out, low], [px, cy + (cut ? 0 : y) + out, high]] as const }), 0.9), 'line')
  }
}
