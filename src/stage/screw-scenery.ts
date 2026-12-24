import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import { hexHead } from './bolt'
import { crescent, type ShownCylinder } from './exaggerate'
import { wash } from './ink'
import { paintRest, type PlateRest, restSolid } from './plate-rest'
import { axisLine, type Paint, paintZone, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import type { ScrewPose } from './screw-film'
import { axisAt, SCREW, type ScrewBody, type ScrewShape, type ShownAxis } from './screw-shape'
import { column, type Cut, frame, offsetOutline, plate, type Ring, slab, wires } from './solids'

export type ScrewLook = {
  pose: ScrewPose
  shape: ScrewShape
  /** Where to cut, whenever the pose says that it is. */
  line?: { through: Vec2; direction: Vec2 } | undefined
  /** Whether the screws are there, with their axes. */
  screws: boolean
  /** Where each axis must stay, from one height above the face to another. */
  zone?: { radius: number; shape: 'round' | 'one-way'; from: number; to: number; at: readonly Vec2[] } | undefined
  /** The least that a hole in the thickest cover can leave open, shown where its top would be. */
  ring?: number | undefined
  rest?: PlateRest | undefined
}

const HEAD = { flange: 11, thick: 1.8, hex: 6 }
/** Drawn coarser than a real thread, so that its turns can be told apart. */
const TURN = 2.5

/** How far a point is on the side of the cut that is taken away. */
const ahead = ([x, y]: Vec2, { through, toward }: Cut) => (x - through[0]) * toward[0] + (y - through[1]) * toward[1]

/** A plate with tapped holes and its seating face up. A cover lies on it, and the screws go through that. */
export class ScrewScenery implements Scenery<ScrewLook> {
  readonly room = { width: 212, height: 188, middle: 33, cutMiddle: 28 }
  readonly objects: readonly THREE.Object3D[]
  private readonly base = new PartMesh('#dbe3e4')
  private readonly cover = new PartMesh('#e7be70', 201)
  private readonly shanks: PartMesh[]
  private readonly heads: PartMesh[]
  private readonly axes: THREE.Mesh[]
  private readonly crate = makeCrate()

  constructor(private readonly body: ScrewBody) {
    this.shanks = body.centers.map((_, i) => new PartMesh('#c9b48a', 203 + 4 * (i % 12)))
    this.heads = body.centers.map(() => new PartMesh('#c9b48a', 203))
    this.axes = body.centers.map(() => new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16')))
    this.objects = [this.base.group, this.cover.group, ...this.shanks.map((s) => s.group), ...this.heads.map((s) => s.group), this.crate, ...this.axes]
  }

  cut({ pose, line }: ScrewLook): Cut | undefined {
    return pose.cut && line ? { through: line.through, toward: towardViewer(line.direction) } : undefined
  }

  build(look: ScrewLook, paint: Paint): void {
    const { pose, shape, rest } = look
    const { base, cover } = pose
    const { thickness, cover: tall } = this.body
    const cut = this.cut(look)
    const holes = base.axes.map((a): ShownCylinder => ({ top: a.at, bottom: axisAt(a, -thickness), radius: a.radius }))
    const face = base.lift + thickness

    this.base.update([holes, rest, cut], () => restSolid(shape.plain, holes, thickness, rest, cut, true))
    slideAside(this.base.group, base.aside, base.lift + 4 * base.tip)
    this.base.group.rotation.set(0.05 * base.tip, 0.03 * base.tip, 0.22 * base.tip)
    this.cover.update([cover.holes, cover.outline, cut], () => plate(cover.outline, cover.holes, 0, tall, cut))
    slideAside(this.cover.group, cover.aside, thickness + cover.lift)
    base.axes.forEach((axis, i) => { this.buildScrew(axis, i, look, cut) })
    slideAside(this.crate, pose.crate.aside)

    if (rest) paintRest(rest, shape.plain, base.lift, thickness, paint, true)
    this.paintZones(look, face, cut, paint)
    if (pose.mark > 0) paint(slab(offsetOutline(shape.plain, 1.4 * pose.mark), face - 0.7, 1.4))
    if (pose.clash > 0) this.paintClash(pose, thickness, cut, paint)
  }

  /** From its end in the thread to the top of the thickest cover, and a head on that. It moves along its own axis. */
  private buildScrew(axis: ShownAxis, i: number, { pose: { screws }, shape, screws: shown }: ScrewLook, cut: Cut | undefined): void {
    const [shank, head, line] = [this.shanks[i], this.heads[i], this.axes[i]]
    if (!shank || !head || !line) return
    const { thickness, cover } = this.body
    const { radius, lean } = axis
    const center = shape.centers[i] as Vec2
    const past = cut ? ahead(center, cut) : -Infinity
    const seen = shown && past < 1
    const own = Math.abs(past) < 1 ? cut : undefined
    const ring = (z: number, r = radius): Ring => ({ z, at: axisAt(axis, z), radius: r })

    shank.update([axis, seen, own, screws.heads], () => {
      if (!seen) return undefined
      const turns = Array.from({ length: Math.floor((SCREW.end - 2.4) / (TURN / 2)) }, (_, n) => ring(-SCREW.end + 1.2 + (n * TURN) / 2, n % 2 ? radius * 0.84 : radius))
      // The flange under the head covers the hole, which is drawn much larger than it is.
      const flange = screws.heads ? [ring(cover, HEAD.flange), ring(cover + HEAD.thick, HEAD.flange)] : []
      return column([ring(-SCREW.end, radius * 0.74), ...turns, ring(-0.8, radius), ring(cover, radius), ...flange], own)
    })
    const [x, y] = axisAt(axis, cover)
    head.update([seen && screws.heads, own], () => {
      if (!seen || !screws.heads) return undefined
      // Built around the origin, so that it can turn.
      const local = own && { ...own, through: [0, 0] as Vec2 }
      return hexHead([0, 0], HEAD.thick, HEAD.hex, local)
    })
    const by: Vec2 = [lean[0] * screws.lift, lean[1] * screws.lift]
    slideAside(shank.group, screws.aside, thickness + screws.lift, by)
    slideAside(head.group, screws.aside, thickness + cover + screws.lift, [x + by[0], y + by[1]])
    head.group.rotation.z = -5 * Math.PI * screws.spin

    line.visible = seen && screws.aside === 0
    if (!line.visible) return
    line.geometry.dispose()
    line.geometry = axisLine({ top: axisAt(axis, cover), bottom: axisAt(axis, -thickness), radius: 0 }, screws.lift, thickness + cover).translate(...by, 0)
  }

  private paintZones({ zone, ring, shape }: ScrewLook, face: number, cut: Cut | undefined, paint: Paint): void {
    if (zone) for (const at of zone.at) if (!cut || ahead(at, cut) < 4) paintZone({ at, radius: zone.radius, shape: zone.shape }, face + zone.from, zone.to - zone.from, paint)
    if (!ring) return
    const top = face + this.body.cover
    for (const [x, y] of shape.centers) paint(new THREE.TorusGeometry(ring, 0.42, 10, 80).translate(x, y, top))
    // The cover that is not there yet.
    paint(wires(frame(offsetOutline(shape.plain, 0.4), face + 0.2, top, true), 0.45), 'line')
  }

  /** Whatever of a screw would be inside the cover, if it went home. It leans, so every height has its own share. */
  private paintClash({ base, cover, clash }: ScrewPose, thickness: number, cut: Cut | undefined, paint: Paint): void {
    const slices = 8
    const thick = this.body.cover / slices
    // Moved a little toward the viewer, so the cut face does not hide it.
    const near = cut && { ...cut, through: [cut.through[0] + cut.toward[0] * 0.4, cut.through[1] + cut.toward[1] * 0.4] as Vec2 }
    base.axes.forEach((axis, i) => {
      const hole = cover.holes[i]
      if (!hole) return
      for (let n = 0; n < slices; n++) {
        if (n + 1 < slices * (1 - clash)) continue
        const points = crescent({ at: axisAt(axis, (n + 1) * thick), radius: axis.radius }, { at: hole.top, radius: hole.radius })
        if (points.length) paint(slab(points, thickness + n * thick, thick + (n === slices - 1 ? 0.5 : 0), near), 'clash')
      }
    })
  }
}
