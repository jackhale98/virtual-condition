import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SectionLine, Vec2 } from '../engine'
import { makeCrate } from './bench'
import { atTop, crescent, type ShownCylinder } from './exaggerate'
import { wash } from './ink'
import { type Paint, paintLimits, paintShell, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import { band, bow, type Cut, offsetOutline, pin, plate, rod, slab } from './solids'
import { HEIGHTS, type Pose } from './timeline'

/** What the current drawing allows, drawn over the example part. */
export type Bounds = {
  /** Where each covered axis must stay. A one-way zone is two planes, so it is drawn as a wide slot. */
  zone?: { radius: number; shape: 'round' | 'one-way'; members: readonly number[]; /** Drawn no taller than the part, which is as far as it applies. */ short?: boolean }
  /** The boundary that every legal hole keeps clear, drawn on the face around each covered hole. */
  clear?: { radius: number; members: readonly number[] }
  /** The distance between the two planes that the seating face stays between. */
  face?: number
  /** How far the outline may be from its true profile, each way. */
  outline?: { outside: number; inside: number }
  /** How far the top may be from the middle of its limits, each way. */
  top?: number
}

/** How far the seating face bows, the outline sits outside its true profile, and the top is above the middle of its limits, as drawn. */
export type Body = { face: number; outline: number; top: number }

export type PlateLook = { pose: Pose; bounds?: Bounds; body?: Body; section?: SectionLine; axes: boolean }

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** A plate with holes, over a base with pins. */
export class PlateScenery implements Scenery<PlateLook> {
  readonly room = { width: 215, height: 188, middle: 42, cutMiddle: 34 }
  readonly objects: readonly THREE.Object3D[]
  private readonly cover = new PartMesh('#dbe3e4')
  private readonly base = new PartMesh('#e7be70', 201)
  private readonly pins: PartMesh[]
  private readonly gauge = new PartMesh('#a7b094')
  private readonly gaugePins: PartMesh[]
  private readonly crate = makeCrate()
  private readonly axes: THREE.Mesh[]

  constructor(private readonly plan: { outline: readonly Vec2[]; centers: readonly Vec2[] }) {
    this.pins = plan.centers.map((_, i) => new PartMesh('#dbe3e4', 203 + 4 * (i % 12)))
    this.gaugePins = plan.centers.map(() => new PartMesh('#a7b094'))
    this.axes = plan.centers.map(() => new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16')))
    this.pins.forEach((p) => this.base.group.add(p.group))
    this.gaugePins.forEach((p) => this.gauge.group.add(p.group))
    this.objects = [this.cover.group, this.base.group, this.gauge.group, this.crate, ...this.axes]
  }

  cut({ section, pose }: PlateLook): Cut | undefined {
    if (!section || !pose.cut) return undefined
    const pinAt = pose.base.pins[section.members[0] ?? 0]?.top ?? section.through
    return { through: pinAt, toward: towardViewer(section.direction) }
  }

  build(look: PlateLook, paint: Paint): void {
    const { pose } = look
    const { outline, centers } = this.plan
    const cut = this.cut(look)

    const { holes, lift, shift, turn, tip } = pose.cover
    const { face, outline: out, top } = look.body ?? { face: 0, outline: 0, top: 0 }
    const height = HEIGHTS.cover + top
    const edge = out ? offsetOutline(outline, Math.max(out, -this.roomInside(holes))) : outline
    const moved = edge.map(([x, y]): Vec2 => [x + shift[0] - turn * y, y + shift[1] + turn * x])
    this.cover.update([moved, holes, cut, face, height], () => (face ? bow(moved, holes, 0, height, face) : plate(moved, holes, 0, height, cut)))
    slideAside(this.cover.group, pose.cover.aside, lift + 4 * tip)
    this.cover.group.rotation.set(0.05 * tip, 0.03 * tip, 0.22 * tip)

    this.base.update([outline, cut], () => plate(outline, [], 0, HEIGHTS.base, cut))
    pose.base.pins.forEach((p, i) => this.pins[i]?.update([p, cut], () => pin(p.top, p.radius, HEIGHTS.base, HEIGHTS.pin, cut)))
    slideAside(this.base.group, pose.base.aside)

    this.gauge.update([outline], () => plate(outline, [], 0, HEIGHTS.base))
    this.gaugePins.forEach((mesh, i) => {
      const at = centers[i] as Vec2
      mesh.update([pose.gauge.radius], () => pin(at, pose.gauge.radius, 0, HEIGHTS.pin))
      mesh.group.position.z = HEIGHTS.base - HEIGHTS.pin * (1 - pose.gauge.rise) - 0.2
    })
    slideAside(this.gauge.group, pose.gauge.aside)
    slideAside(this.crate, pose.crate.aside)

    this.axes.forEach((mesh, i) => {
      const hole = holes[i]
      mesh.visible = look.axes && hole !== undefined
      if (!hole || !look.axes) return
      mesh.geometry.dispose()
      mesh.geometry = this.axis(hole, lift)
    })
    this.paintZones(look, cut, paint)
  }

  /** Errors of the holes and of the outline are magnified differently, so an outline moved in must stop short of the holes. */
  private roomInside(holes: readonly ShownCylinder[]): number {
    const { outline } = this.plan
    const [x, y] = [0, 1].map((i) => Math.max(...outline.map((p) => p[i as 0 | 1])) - Math.max(0, ...holes.flatMap((h) => [h.top, h.bottom].map((at) => Math.abs(at[i as 0 | 1]) + h.radius))))
    return Math.max(0, Math.min(x ?? 0, y ?? 0) - 1)
  }

  /** A center line through both ends of a hole: long and short dashes, carried well past the faces. */
  private axis({ top, bottom }: ShownCylinder, lift: number): THREE.BufferGeometry {
    const at = (z: number): [number, number, number] => {
      const u = z / HEIGHTS.cover
      return [mix(bottom[0], top[0], u), mix(bottom[1], top[1], u), lift + z]
    }
    const dashes: THREE.BufferGeometry[] = []
    for (let z = -14; z < HEIGHTS.cover + 24; z += 21) dashes.push(rod(at(z), at(z + 13), 0.28), rod(at(z + 15.5), at(z + 18.5), 0.28))
    return mergeGeometries(dashes)
  }

  private paintZones({ pose, bounds }: PlateLook, cut: Cut | undefined, paint: Paint): void {
    const { lift } = pose.cover
    const { zone, clear } = bounds ?? {}
    for (const i of zone?.members ?? []) {
      const [x, y] = this.plan.centers[i] as Vec2
      const radius = Math.max(0.25, zone?.radius ?? 0)
      const [from, height] = zone?.short ? [lift, HEIGHTS.cover + 2.5] : [lift - 9, HEIGHTS.cover + 9 + 28]
      if (zone?.shape === 'round') paint(new THREE.CylinderGeometry(radius, radius, height, 48).rotateX(Math.PI / 2).translate(x, y, from + height / 2))
      else paint(new THREE.BoxGeometry(2 * radius, 34, height).translate(x, y, from + height / 2))
    }
    for (const i of clear?.members ?? []) {
      const [x, y] = this.plan.centers[i] as Vec2
      if (clear && clear.radius > 0) paint(new THREE.TorusGeometry(clear.radius, 0.42, 10, 80).translate(x, y, lift + HEIGHTS.cover + 0.6))
    }
    const { face, outline, top } = bounds ?? {}
    // Two thin planes, so that the bow of the face shows between them. 
    if (face) {
      const edge = offsetOutline(this.plan.outline, 1.6)
      for (const z of [lift - 0.7, lift + face]) paint(band(edge, offsetOutline(edge, -1.7), z, 0.7))
    }
    if (top) paintLimits(offsetOutline(this.plan.outline, 1.5), lift + HEIGHTS.cover, top, paint)
    // A profile tolerance holds the whole surface, so its zone stands from the seating face to the top.
    if (outline) paintShell({ outer: offsetOutline(this.plan.outline, outline.outside), inner: offsetOutline(this.plan.outline, -outline.inside), closed: true }, lift, HEIGHTS.cover, paint)
    if (pose.mark > 0) {
      const grow = 1 + 0.02 * pose.mark
      paint(slab(this.plan.outline.map(([x, y]): Vec2 => [x * grow, y * grow]), HEIGHTS.base - 0.7, 1.4))
    }
    if (pose.clash > 0) {
      // Moved a little toward the viewer, so the cut face does not hide it.
      const near = cut && { ...cut, through: [cut.through[0] + cut.toward[0] * 0.4, cut.through[1] + cut.toward[1] * 0.4] as Vec2 }
      pose.cover.holes.forEach((hole, i) => {
        const base = pose.base.pins[i]
        const points = base ? crescent(atTop(base), atTop(hole)) : []
        if (points.length) paint(slab(points, lift, HEIGHTS.cover * pose.clash + 0.5, near), 'clash')
      })
    }
  }
}
