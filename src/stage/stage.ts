import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SectionLine, Vec2 } from '../engine'
import { makeBench, makeCrate } from './bench'
import { atTop, crescent, type ShownCylinder } from './exaggerate'
import { InkRenderer, wash } from './ink'
import { band, bow, type Cut, offsetOutline, pin, plate, rod, slab, type Solid } from './solids'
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
}

/** How far the seating face bows, and how far the outline sits outside its true profile, as drawn. */
export type Body = { face: number; outline: number }

export type Look = { pose: Pose; bounds?: Bounds; body?: Body; section?: SectionLine; axes: boolean; moving: boolean }
export type Frame = { x: number; y: number; width: number; height: number }
export type Point3 = readonly [number, number, number]

/** The usual view: 28 degrees above the bench, from the front right. */
const HOME = { azimuth: -0.944, elevation: 0.492 }
const LIMITS = { azimuth: 1.05, low: 0.2, high: 1.35 }
/** Pixels drawn for each CSS pixel on a device that struggles. */
const LEAST_SHARP = 0.75
/** Far enough that a part slid aside is out of sight. */
const ASIDE = 330

const mix = (a: number, b: number, t: number) => a + (b - a) * t

class PartMesh {
  readonly group = new THREE.Group()
  private readonly body: THREE.Mesh
  private readonly section: THREE.Mesh
  private key = ''

  /** `hatch` numbers the cut face. See the shader in ink.ts for how it sets the pattern. */
  constructor(color: string, hatch = 200) {
    this.body = new THREE.Mesh(new THREE.BufferGeometry(), wash(color))
    this.section = new THREE.Mesh(new THREE.BufferGeometry(), wash(color, { finish: 'cut', number: hatch }))
    for (const m of [this.body, this.section]) m.castShadow = m.receiveShadow = true
    this.group.add(this.body, this.section)
  }

  /** Rebuilds the shape only when what it was made from has changed. */
  update(from: unknown, make: () => Solid | undefined): void {
    const key = JSON.stringify(from)
    if (key === this.key) return
    this.key = key
    const solid = make()
    this.body.geometry.dispose()
    this.section.geometry.dispose()
    this.body.visible = solid !== undefined
    this.section.visible = solid?.section !== undefined
    this.body.geometry = solid?.body ?? new THREE.BufferGeometry()
    this.section.geometry = solid?.section ?? new THREE.BufferGeometry()
  }
}

/** The bench with the parts on it. It shows what the engine worked out and decides nothing itself. */
export class Stage {
  private readonly ink: InkRenderer
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1500, 3000)
  private readonly cover = new PartMesh('#dbe3e4')
  private readonly base = new PartMesh('#e7be70', 201)
  private readonly pins: PartMesh[]
  private readonly gauge = new PartMesh('#a7b094')
  private readonly gaugePins: PartMesh[]
  private readonly crate = makeCrate()
  private readonly bench: THREE.Group
  private readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI)
  private readonly zones: THREE.Mesh[] = []
  private readonly axes: THREE.Mesh[]
  private readonly right: Vec2
  private look: Look | undefined
  private frame = { width: 1, height: 1, view: { x: 0, y: 0, width: 1, height: 1 } }
  private turn = { azimuth: 0, elevation: 0 }
  private queued = 0
  private slow = 0
  private quality: number

  constructor(canvas: HTMLCanvasElement, private readonly plan: { outline: readonly Vec2[]; centers: readonly Vec2[] }, private readonly drawn: () => void) {
    this.ink = new InkRenderer(canvas)
    this.quality = Math.max(1.5, Math.min(2, window.devicePixelRatio))
    this.right = [-Math.sin(HOME.azimuth), Math.cos(HOME.azimuth)]
    this.pins = plan.centers.map((_, i) => new PartMesh('#dbe3e4', 203 + 4 * (i % 12)))
    this.gaugePins = plan.centers.map(() => new PartMesh('#a7b094'))
    this.axes = plan.centers.map(() => new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16')))
    this.bench = makeBench(Math.atan2(this.right[1], this.right[0]), { width: 176, depth: 176 })
    const { solids } = this.ink
    this.pins.forEach((p) => this.base.group.add(p.group))
    this.gaugePins.forEach((p) => this.gauge.group.add(p.group))
    solids.add(this.bench, this.cover.group, this.base.group, this.gauge.group, this.crate, ...this.axes)

    const sun = this.sun
    const back: Vec2 = [-Math.cos(HOME.azimuth), -Math.sin(HOME.azimuth)]
    sun.position.set(this.right[0] * -190 - back[0] * 120, this.right[1] * -190 - back[1] * 120, 300)
    sun.castShadow = true
    sun.shadow.mapSize.set(4096, 4096)
    Object.assign(sun.shadow.camera, { left: -240, right: 240, top: 240, bottom: -240, near: 20, far: 900 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.35
    solids.add(sun, sun.target)
  }

  /** `view` is the part of the canvas that nothing covers. The parts are centered in it. */
  resize(width: number, height: number, view: Frame): void {
    this.frame = { width, height, view }
    this.ink.resize(width, height, this.quality, [(view.x + view.width * 0.52) / width, 1 - (view.y + view.height * 0.5) / height])
    this.redraw()
  }

  show(look: Look): void {
    this.look = look
    this.redraw()
  }

  orbit(dx: number, dy: number): void {
    const { azimuth, elevation } = this.turn
    this.turn = {
      azimuth: Math.max(-LIMITS.azimuth, Math.min(LIMITS.azimuth, azimuth - dx * 0.006)),
      elevation: Math.max(LIMITS.low - HOME.elevation, Math.min(LIMITS.high - HOME.elevation, elevation + dy * 0.005)),
    }
    this.redraw()
  }

  resetView(): void {
    this.turn = { azimuth: 0, elevation: 0 }
    this.redraw()
  }

  get turned(): boolean { return this.turn.azimuth !== 0 || this.turn.elevation !== 0 }

  /** Where a point of the parts appears, in CSS pixels from the top left of the canvas. */
  project([x, y, z]: Point3): Vec2 {
    const v = new THREE.Vector3(x, y, z).project(this.camera)
    return [((v.x + 1) / 2) * this.frame.width, ((1 - v.y) / 2) * this.frame.height]
  }

  dispose(): void {
    cancelAnimationFrame(this.queued)
    this.queued = -1
    this.ink.dispose()
  }

  private redraw(): void {
    if (this.queued) return
    this.queued = requestAnimationFrame((now) => {
      this.queued = 0
      if (!this.look) return
      this.build(this.look)
      this.aim(this.look)
      this.ink.render(this.camera)
      this.drawn()
      this.watchSpeed(now)
    })
  }

  private last = 0
  /** Draws less sharply if this device cannot keep up while something is moving. */
  private watchSpeed(now: number): void {
    const moving = this.look?.moving ?? false
    const gap = moving && this.last ? now - this.last : 0
    this.last = moving ? now : 0
    this.slow = gap > 100 ? this.slow + 4 : gap > 40 ? this.slow + 1 : Math.max(0, this.slow - 0.5)
    if (this.slow < 12 || this.quality <= LEAST_SHARP) return
    this.slow = 0
    this.quality = Math.max(LEAST_SHARP, this.quality - 0.25)
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.resize(this.frame.width, this.frame.height, this.frame.view)
  }

  private cutFor(look: Look): Cut | undefined {
    const { section, pose } = look
    if (!section || !pose.cut) return undefined
    const [dx, dy] = section.direction
    const facing = -dy * Math.cos(HOME.azimuth) + dx * Math.sin(HOME.azimuth)
    const toward: Vec2 = facing >= 0 ? [-dy, dx] : [dy, -dx]
    const pinAt = pose.base.pins[section.members[0] ?? 0]?.top ?? section.through
    return { through: pinAt, toward }
  }

  private aim(look: Look): void {
    const { width, height, view } = this.frame
    const cut = this.cutFor(look)
    const t = look.pose.view
    const facing = cut ? Math.atan2(cut.toward[1], cut.toward[0]) : HOME.azimuth
    // The short way round, so the camera never swings behind the parts.
    const swing = Math.atan2(Math.sin(facing - HOME.azimuth), Math.cos(facing - HOME.azimuth))
    const azimuth = HOME.azimuth + swing * t + this.turn.azimuth
    const elevation = Math.max(0.06, mix(HOME.elevation, 0.24, t) + this.turn.elevation)
    const zoom = Math.min(view.width / 215, view.height / 188) * mix(1, 1.12, t)
    const [cx, cy] = [view.x + view.width / 2, view.y + view.height / 2]
    const c = this.camera
    Object.assign(c, { left: -cx / zoom, right: (width - cx) / zoom, top: cy / zoom, bottom: -(height - cy) / zoom })
    c.up.set(0, 0, 1)
    c.position.set(400 * Math.cos(azimuth) * Math.cos(elevation), 400 * Math.sin(azimuth) * Math.cos(elevation), 400 * Math.sin(elevation))
    const target = mix(42, 34, t)
    c.position.z += target
    c.lookAt(0, 0, target)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }

  private build(look: Look): void {
    const { pose, bounds } = look
    const { outline, centers } = this.plan
    const cut = this.cutFor(look)
    const slide = (group: THREE.Group, aside: number, z = 0) => {
      group.position.set(this.right[0] * aside * ASIDE, this.right[1] * aside * ASIDE, z)
      group.visible = Math.abs(aside) < 1
    }

    // From low down, the pencil would seem to touch the parts.
    const pencil = this.bench.getObjectByName('pencil')
    if (pencil) pencil.visible = !pose.cut

    const { holes, lift, shift, turn, tip } = pose.cover
    const { face, outline: out } = look.body ?? { face: 0, outline: 0 }
    const edge = out ? offsetOutline(outline, Math.max(out, -this.roomInside(holes))) : outline
    const moved = edge.map(([x, y]): Vec2 => [x + shift[0] - turn * y, y + shift[1] + turn * x])
    this.cover.update([moved, holes, cut, face], () => (face ? bow(moved, holes, 0, HEIGHTS.cover, face) : plate(moved, holes, 0, HEIGHTS.cover, cut)))
    slide(this.cover.group, pose.cover.aside, lift + 4 * tip)
    this.cover.group.rotation.set(0.05 * tip, 0.03 * tip, 0.22 * tip)

    this.base.update([outline, cut], () => plate(outline, [], 0, HEIGHTS.base, cut))
    pose.base.pins.forEach((p, i) => this.pins[i]?.update([p, cut], () => pin(p.top, p.radius, HEIGHTS.base, HEIGHTS.pin, cut)))
    slide(this.base.group, pose.base.aside)

    this.gauge.update([outline], () => plate(outline, [], 0, HEIGHTS.base))
    this.gaugePins.forEach((mesh, i) => {
      const at = centers[i] as Vec2
      mesh.update([pose.gauge.radius], () => pin(at, pose.gauge.radius, 0, HEIGHTS.pin))
      mesh.group.position.z = HEIGHTS.base - HEIGHTS.pin * (1 - pose.gauge.rise) - 0.2
    })
    slide(this.gauge.group, pose.gauge.aside)
    slide(this.crate, pose.crate.aside)

    this.axes.forEach((mesh, i) => {
      const hole = holes[i]
      mesh.visible = look.axes && hole !== undefined
      if (!hole || !look.axes) return
      mesh.geometry.dispose()
      mesh.geometry = this.axis(hole, lift)
    })
    this.buildZones(pose, bounds, cut)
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

  private buildZones(pose: Pose, bounds: Bounds | undefined, cut: Cut | undefined): void {
    for (const mesh of this.zones.splice(0)) {
      mesh.geometry.dispose()
      this.ink.zones.remove(mesh)
    }
    const add = (geometry: THREE.BufferGeometry | undefined, kind: 'zone' | 'clash' = 'zone') => {
      if (!geometry) return
      const mesh = new THREE.Mesh(geometry, this.ink.tint(kind))
      this.zones.push(mesh)
      this.ink.zones.add(mesh)
    }
    const { lift } = pose.cover
    const { zone, clear } = bounds ?? {}
    for (const i of zone?.members ?? []) {
      const [x, y] = this.plan.centers[i] as Vec2
      const radius = Math.max(0.25, zone?.radius ?? 0)
      const [from, height] = zone?.short ? [lift, HEIGHTS.cover + 2.5] : [lift - 9, HEIGHTS.cover + 9 + 28]
      if (zone?.shape === 'round') add(new THREE.CylinderGeometry(radius, radius, height, 48).rotateX(Math.PI / 2).translate(x, y, from + height / 2))
      else add(new THREE.BoxGeometry(2 * radius, 34, height).translate(x, y, from + height / 2))
    }
    for (const i of clear?.members ?? []) {
      const [x, y] = this.plan.centers[i] as Vec2
      if (clear && clear.radius > 0) add(new THREE.TorusGeometry(clear.radius, 0.42, 10, 80).translate(x, y, lift + HEIGHTS.cover + 0.6))
    }
    const { face, outline } = bounds ?? {}
    // Two thin planes, so that the bow of the face shows between them.
    if (face) {
      const edge = offsetOutline(this.plan.outline, Math.max(this.look?.body?.outline ?? 0, -this.roomInside(pose.cover.holes)) + 1.6)
      for (const z of [lift - 0.7, lift + face]) add(band(edge, offsetOutline(edge, -1.7), z, 0.7))
    }
    if (outline) add(band(offsetOutline(this.plan.outline, outline.outside), offsetOutline(this.plan.outline, -outline.inside), lift + HEIGHTS.cover - 2, 3))
    if (pose.mark > 0) {
      const grow = 1 + 0.02 * pose.mark
      add(slab(this.plan.outline.map(([x, y]): Vec2 => [x * grow, y * grow]), HEIGHTS.base - 0.7, 1.4))
    }
    if (pose.clash > 0) {
      // Moved a little toward the viewer, so the cut face does not hide it.
      const near = cut && { ...cut, through: [cut.through[0] + cut.toward[0] * 0.4, cut.through[1] + cut.toward[1] * 0.4] as Vec2 }
      pose.cover.holes.forEach((hole, i) => {
        const base = pose.base.pins[i]
        const points = base ? crescent(atTop(base), atTop(hole)) : []
        if (points.length) add(slab(points, lift, HEIGHTS.cover * pose.clash + 0.5, near), 'clash')
      })
    }
  }
}
