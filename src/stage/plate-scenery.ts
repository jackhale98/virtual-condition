import * as THREE from 'three'
import type { SectionLine, Vec2 } from '../engine'
import { makeCrate } from './bench'
import { atTop, crescent, type ShownCylinder } from './exaggerate'
import { wash } from './ink'
import { axisLine, type Paint, paintLimits, paintPin, paintShell, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import { band, bow, type Cut, offsetOutline, pin, plate, slab } from './solids'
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

/** `bolted` means that the plate goes over a second one like itself, with loose bolts through both. */
export type PlatePlan = { outline: readonly Vec2[]; centers: readonly Vec2[]; bolted?: boolean }

/** Bolted plates are drawn thinner, so that the lower one and the bolt heads fit where a base would be. */
export const coverHeight = ({ bolted }: Pick<PlatePlan, 'bolted'>): number => (bolted ? 10 : HEIGHTS.cover)

/** A hexagon head, as wide as those on M8 bolts. */
function boltHead([x, y]: Vec2, height: number, cut?: Cut) {
  const corners = Array.from({ length: 6 }, (_, i): Vec2 => [x + 9.5 * Math.cos((i * Math.PI) / 3), y + 9.5 * Math.sin((i * Math.PI) / 3)])
  const behind = !cut || corners.some(([cx, cy]) => (cx - cut.through[0]) * cut.toward[0] + (cy - cut.through[1]) * cut.toward[1] < -0.5)
  return behind ? plate(corners, [], 0, height, cut) : undefined
}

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

  private readonly heads: PartMesh[]
  /** How thick the plate is drawn. */
  private readonly thick: number

  constructor(private readonly plan: PlatePlan) {
    this.thick = coverHeight(plan)
    this.heads = plan.bolted ? plan.centers.map(() => new PartMesh('#c9b48a')) : []
    this.heads.forEach((h) => this.base.group.add(h.group))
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
    const height = this.thick + top
    const edge = out ? offsetOutline(outline, Math.max(out, -this.roomInside(holes))) : outline
    const moved = edge.map(([x, y]): Vec2 => [x + shift[0] - turn * y, y + shift[1] + turn * x])
    this.cover.update([moved, holes, cut, face, height], () => (face ? bow(moved, holes, 0, height, face) : plate(moved, holes, 0, height, cut)))
    slideAside(this.cover.group, pose.cover.aside, lift + 4 * tip)
    this.cover.group.rotation.set(0.05 * tip, 0.03 * tip, 0.22 * tip)

    const { pins, holes: under } = pose.base
    // Bolts come up from below: a second plate like the first lies on their heads.
    const from = under ? HEIGHTS.base - this.thick : 0
    this.base.update([outline, under, cut], () => plate(outline, under ?? [], from, HEIGHTS.base - from, cut))
    pins.forEach((p, i) => {
      this.pins[i]?.update([p, cut], () => pin(p.top, p.radius, under ? from : HEIGHTS.base, HEIGHTS.pinTop - (under ? from : HEIGHTS.base), cut))
      this.heads[i]?.update([p.top, cut], () => boltHead(p.top, from, cut))
    })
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
      mesh.geometry = axisLine(hole, lift, this.thick)
    })
    this.paintZones(look, cut, paint)
  }

  /** Errors of the holes and of the outline are magnified differently, so an outline moved in must stop short of the holes. */
  private roomInside(holes: readonly ShownCylinder[]): number {
    const { outline } = this.plan
    const [x, y] = [0, 1].map((i) => Math.max(...outline.map((p) => p[i as 0 | 1])) - Math.max(0, ...holes.flatMap((h) => [h.top, h.bottom].map((at) => Math.abs(at[i as 0 | 1]) + h.radius))))
    return Math.max(0, Math.min(x ?? 0, y ?? 0) - 1)
  }

  private paintZones({ pose, bounds }: PlateLook, cut: Cut | undefined, paint: Paint): void {
    const { lift } = pose.cover
    const { zone, clear } = bounds ?? {}
    for (const i of zone?.members ?? []) {
      if (zone) paintPin({ ...zone, at: this.plan.centers[i] as Vec2, short: zone.short ?? false }, lift, this.thick, paint)
    }
    for (const i of clear?.members ?? []) {
      const [x, y] = this.plan.centers[i] as Vec2
      if (clear && clear.radius > 0) paint(new THREE.TorusGeometry(clear.radius, 0.42, 10, 80).translate(x, y, lift + this.thick + 0.6))
    }
    const { face, outline, top } = bounds ?? {}
    // Two thin planes, so that the bow of the face shows between them. 
    if (face) {
      const edge = offsetOutline(this.plan.outline, 1.6)
      for (const z of [lift - 0.7, lift + face]) paint(band(edge, offsetOutline(edge, -1.7), z, 0.7))
    }
    if (top) paintLimits(offsetOutline(this.plan.outline, 1.5), lift + this.thick, top, paint)
    // A profile tolerance holds the whole surface, so its zone stands from the seating face to the top.
    if (outline) paintShell({ outer: offsetOutline(this.plan.outline, outline.outside), inner: offsetOutline(this.plan.outline, -outline.inside), closed: true }, lift, this.thick, paint)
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
        if (points.length) paint(slab(points, lift, this.thick * pose.clash + 0.5, near), 'clash')
      })
    }
  }
}
