import * as THREE from 'three'
import type { Vec2 } from '../engine'
import type { Kit } from '../parts/machines/kit'
import { type AimPose, beamPath, type Point } from './aim-film'
import { type BuiltLook, type BuiltOn, BuiltScenery } from './built-scenery'
import { along, type BuiltShape } from './built-shape'
import { wash } from './ink'
import { KitProps } from './machines/kit-props'
import { axisLine, type Paint, PartMesh, type Scenery, slideAside } from './scenery'
import { column, type Cut, rim, rod, slab, wires } from './solids'
import { ring } from './bore-shape'

/** `miss` is how far from the middle of its mark the beam lands, on the drawing and in real mm. */
export type AimLook = { built: BuiltLook; shape: BuiltShape; pose: Pick<AimPose, 'machine' | 'source' | 'beam' | 'start' | 'run' | 'fate' | 'clash' | 'check' | 'wide' | 'cut' | 'view'>; miss: Vec2 }

/** What the machine calls across the view and away from it, on the bench: its walls stand as the part lies on its stops. */
const onto = ([u, v]: Vec2): Vec2 => [-v, u]
/** From the drawing to across and away. */
const seen = ([x, y]: Vec2): Vec2 => [-x, -y]
const [RAISED, SPOT] = [120, 3.4]

/** A part made from pieces against its stops, and then in a machine with a beam along its bore. */
export class AimScenery implements Scenery<AimLook> {
  readonly objects: readonly THREE.Object3D[]
  private readonly built: BuiltScenery
  private readonly machine: KitProps
  private readonly sleeve: PartMesh
  private readonly source: PartMesh
  private readonly eye = new PartMesh('#4b4740', 204)
  private readonly light = new THREE.Group()
  private readonly beam: readonly THREE.Mesh[]
  private readonly rails: readonly THREE.Mesh[]
  private view = { wide: 0, view: 0 }

  constructor(private readonly plan: BuiltOn & { machine: Kit & { beam: NonNullable<Kit['beam']> } }) {
    const { machine } = plan
    this.built = new BuiltScenery(plan)
    this.machine = new KitProps(machine, onto)
    this.sleeve = new PartMesh('#a3aca8', 205)
    this.source = new PartMesh(machine.beam.source.color, 203)
    this.light.add(this.sleeve.group, this.source.group, this.eye.group)
    this.beam = [0, 1, 2].map(() => new THREE.Mesh(new THREE.BufferGeometry(), wash(machine.beam.color, { finish: 'soft' })))
    this.rails = (machine.beam.rails?.at ?? []).map(() => new THREE.Mesh(new THREE.BufferGeometry(), wash('#8b8478')))
    this.objects = [...this.built.objects, this.machine.group, this.light, ...this.beam, ...this.rails]
  }

  /** The part by itself, or as much of the bench as the whole machine takes. */
  get room() {
    const { wide, view } = this.view
    const mix = (near: number, far: number, front: number) => near + (far + (front - far) * view - near) * wide
    return { width: mix(206, 226, 226), height: mix(184, 322, 296), middle: mix(44, 126, 122), cutMiddle: mix(44, 126, 122) }
  }

  /** Along the beam, straight across the machine. */
  cut({ pose, shape }: AimLook): Cut | undefined {
    const [center] = shape.centers
    return pose.cut && center ? { through: center, toward: this.front() } : undefined
  }

  /** Straight at the machine from its open side. */
  front(): Vec2 { return onto([0, -1]) }

  build(look: AimLook, paint: Paint): void {
    const { pose, shape, built, miss } = look
    const { machine: kit } = this.plan
    const { beam, holds: { foot } } = kit
    const cut = this.cut(look)
    this.view = { wide: pose.wide, view: pose.view }
    this.built.build({ ...built, open: cut }, paint)

    const [center = [0, 0] as Vec2] = shape.centers
    const drawn = seen(miss).map((m) => m * beam.shown) as [number, number]
    this.machine.group.position.set(...center, 0)
    const moves = kit.moves({ start: pose.start, run: pose.run, fate: pose.fate, miss: drawn })
    this.machine.pose({ moves, aside: pose.machine.aside, cut: cut && { ...cut, through: [0, 0] } })

    const [hole] = built.pose.part.holes
    if (!hole) return
    /** Where the axis of the bore is at some height above the floor of the machine, on the bench. */
    const axis = (height: number) => along(hole, height / shape.depth)
    slideAside(this.light, pose.source > 0.999 ? 1 : 0, pose.source * RAISED)
    const { radius, to } = beam.source
    const rings = (list: readonly (readonly [number, number])[]) => list.map(([z, r]) => ({ z, at: axis(z - foot), radius: r }))
    this.sleeve.update([hole, cut], () => column(rings([[foot + 4, hole.radius - 0.05], [foot + shape.depth + 1.5, hole.radius - 0.05]]), cut))
    this.source.update([hole, cut], () => column(rings([[foot + shape.depth + 1.5, radius], [to - 2.5, radius], [to, radius - 2.5]]), cut))
    this.eye.update([hole, cut], () => column(rings([[to, 4], [to + 1.2, 4]]), cut))

    const lit = pose.beam > 0.01 && pose.source < 0.01
    const [lower, upper, spot] = this.beam as [THREE.Mesh, THREE.Mesh, THREE.Mesh]
    const path = beamPath(kit, (h) => { const [x, y] = axis(h); return [y - center[1], center[0] - x] }, drawn)
    const place = ([u, v, z]: Point): Point => { const [x, y] = onto([u, v]); return [x + center[0], y + center[1], z] }
    const [a, b] = path.upper
    const tip = a.map((k, i) => k + ((b[i] ?? 0) - k) * pose.beam) as [number, number, number]
    this.shape(lower, lit, () => rod(place(path.lower[0]), place(path.lower[1]), 0.95))
    this.shape(upper, lit, () => rod(place(a), place(tip), 0.95))
    const [x, y, z] = place(tip)
    this.shape(spot, lit && pose.beam > 0.99, () => (path.arrives ? new THREE.CylinderGeometry(SPOT, SPOT, 0.8, 32).rotateX(Math.PI / 2).translate(x, y, z + 0.5) : new THREE.SphereGeometry(SPOT, 20, 14).translate(x, y, z)))

    const still = Math.abs(pose.machine.aside) < 0.01
    this.placeRails(drawn, still && lit && pose.beam > 0.99, place)
    if (!still) return
    // The mark, and the line straight up to it from where a perfect bore would be.
    const circle = ring(center, beam.ring * beam.shown)
    paint(wires([...rim(circle, beam.mark + 0.6, true), ...[[[-3, 0], [3, 0]], [[0, -3], [0, 3]]].map((line) => line.map(([u = 0, v = 0]) => place([u, v, beam.mark + 0.6])) as [Point, Point])], 0.55), 'line')
    if (pose.source < 0.01) for (const [from, long] of [[to + 4, beam.broken[0] - to - 4], [beam.broken[1], beam.mark - beam.broken[1] - 3]] as const) {
      paint(axisLine({ top: center, bottom: center, radius: 1 }, from + 14, long - 38, 0.3), 'line')
    }
    if (pose.clash > 0.5 && moves.presses) {
      const { u, v, z } = moves.presses
      paint(slab([[u[0], v[0]], [u[1], v[0]], [u[1], v[1]], [u[0], v[1]]].map(([a = 0, b = 0]): Vec2 => { const [px, py] = place([a, b, 0]); return [px, py] }), z[0], z[1] - z[0]), 'clash')
    }
    if (pose.check > 0.5) this.paintCheck(drawn, path.arrives, cut, place, paint)
  }

  /** What is lined up on the beam, up to where it would go through a wall. */
  private placeRails([u, v]: Vec2, shown: boolean, place: (p: Point) => Point): void {
    const { rails, inside } = this.plan.machine.beam
    this.rails.forEach((mesh, i) => {
      const at = rails?.at[i]
      if (!rails || !at) return
      const off = (z: number) => (z - rails.level) * rails.by
      const most = u > 0 ? (inside.u[1] - 1.5 - at[0]) / u : Infinity
      const top = Math.min(rails.to, rails.level + most / rails.by)
      this.shape(mesh, shown && top > rails.from, () => { const [a, b] = [rails.from, top].map((z) => place([at[0] + u * off(z), at[1] + v * off(z), z])) as [Point, Point]; return rod(a, b, 1.5) })
    })
  }

  /** How far off it lands, over the mark. */
  private paintCheck([u]: Vec2, arrives: boolean, cut: Cut | undefined, place: (p: Point) => Point, paint: Paint): void {
    const { beam } = this.plan.machine
    const [half, high] = [beam.ring * beam.shown, beam.mark + 9]
    const v = cut ? -0.6 : 0
    const end = arrives ? u : Math.sign(u) * beam.inside.u[1]
    const outside = Math.abs(u) > half + 1e-3
    paint(wires([-half, half].map((x) => [place([x, v, beam.mark - 5]), place([x, v, high + 4])] as const), 0.5), 'line')
    paint(wires([[place([0, v, high]), place([end, v, high])], ...(arrives ? [0, end] : [0]).map((x) => [place([x, v, high - 3]), place([x, v, high + 3])] as const)], 0.75), outside ? 'clash' : 'line')
  }

  private shape(mesh: THREE.Mesh, shown: boolean, make: () => THREE.BufferGeometry): void {
    mesh.visible = shown
    if (!shown) return
    mesh.geometry.dispose()
    mesh.geometry = make()
  }
}
