import * as THREE from 'three'
import type { Vec2 } from '../engine'
import type { RailBody } from '../parts/rails'
import type { Kit } from '../parts/machines/kit'
import { makeCrate } from './bench'
import { KitProps } from './machines/kit-props'
import { BAR, type RailPose, ROLLED } from './rail-film'
import type { Drilled, RailShape } from './rail-shape'
import { type Paint, PartMesh, type Scenery, slideAside } from './scenery'
import { type Cut, curvedPlate, rail, sheets, tube, wires } from './solids'
import type { Point3 } from './stage'
import { AWAY, onBench, RIGHT } from './view'

/** Where the drawing lets a rail differ from a perfect one, away from its bore. As drawn, in mm on the stage. Each view has only its own. */
export type RailRest = {
  /** How much larger its outside is than halfway between the limits, and how far each limit is from there. */
  round: { by: number; room: number }
  /** How much longer it is, and the same for that. */
  long: { by: number; room: number }
  /** How much further out the top of its end is than the bottom, and how far apart the planes are that the end stays between. */
  end: { by: number; room: number }
  /** How much lower its feet are than they should be, and how much lower or higher they may be. */
  feet: { by: number; room: number }
  /** How far the outlets are out, and how far out or in they may be. */
  outlets: { by: number; room: number }
}
export type RailLook = { pose: RailPose; shape: RailShape; rest?: RailRest | undefined; /** The radius of the zone that the axis of the bore stays in, as drawn. */ zone?: number | undefined; /** Whether to draw both axes. */ axes?: boolean }

const COLORS = { rail: '#a9bcc6', bore: '#566b76', hole: '#33414a', block: '#a7b094', stop: '#8b9478', bar: '#99a286' }
/** Toward the viewer. */
const SIDE: Vec2 = [-AWAY[0], -AWAY[1]]
/** How far past both ends the zone sticks out. */
const PAST = 13

/** How high the axis of the rail is above its feet. */
export const axisOf = ({ feet }: RailBody) => feet.down
/** From the middle of the rail to its right end. */
const halfOf = ({ long }: RailBody) => long / 2

/** Whatever is across the view, toward the viewer and up from the axis of the rail, on the bench. */
export function onRail({ rail: { foot, slide, roll, aside, tip } }: RailPose, body: RailBody, [u, v, z]: Point3): Point3 {
  const at = new THREE.Vector3(...onBench([u, -v]), z).applyMatrix4(matrixOf({ foot, slide, roll, aside, tip }, body))
  return [at.x, at.y, at.z]
}

function matrixOf({ foot, slide, roll, aside, tip }: Pick<RailPose['rail'], 'foot' | 'slide' | 'roll' | 'aside' | 'tip'>, body: RailBody): THREE.Matrix4 {
  const by = slide + aside * 330
  // It ends up leaning on the edge of the box, which is a little too short for it.
  return new THREE.Matrix4().makeTranslation(RIGHT[0] * by, RIGHT[1] * by, foot + axisOf(body) + 10 * tip)
    .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...SIDE, 0), 0.13 * tip))
    .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...RIGHT, 0), roll))
}

/** A round thing that lies along the rail. */
function lying(radius: number, from: number, to: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, to - from, 48).translate(0, (from + to) / 2, 0)
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...SIDE, 0), new THREE.Vector3(...RIGHT, 0), new THREE.Vector3(0, 0, 1)))
}

/** A rail with its feet, its outlets and its bore, what checks it, and the engine that it feeds. */
export class RailScenery implements Scenery<RailLook> {
  readonly objects: readonly THREE.Object3D[]
  private readonly rail = new THREE.Group()
  private readonly tube = new PartMesh(COLORS.rail, 200)
  private readonly lining = new PartMesh(COLORS.bore)
  private readonly drilled = new PartMesh(COLORS.hole)
  private readonly feet: PartMesh[]
  private readonly outlets: PartMesh[]
  private readonly fixture = new THREE.Group()
  /** What comes up under the feet, on two round posts. */
  private readonly bar = new PartMesh(COLORS.bar)
  private readonly posts = [new PartMesh(COLORS.block), new PartMesh(COLORS.block)]
  private readonly crate = makeCrate()
  private readonly machine: KitProps | undefined
  room: { width: number; height: number; middle: number; cutMiddle: number }

  constructor(private readonly body: RailBody, private readonly kit?: Kit) {
    this.feet = body.feet.at.map(() => new PartMesh(COLORS.rail, 200))
    this.outlets = body.outlets.at.map(() => new PartMesh(COLORS.rail, 200))
    this.rail.matrixAutoUpdate = false
    this.rail.add(...[this.tube, this.lining, this.drilled, ...this.feet, ...this.outlets].map((m) => m.group))
    this.machine = kit && new KitProps(kit)
    this.crate.scale.setScalar(1.12)
    this.makeFixture()
    this.objects = [this.rail, this.fixture, this.crate, ...(this.machine ? [this.machine.group] : [])]
    this.room = this.roomFor(0, 0)
  }

  private roomFor(wide: number, view: number) {
    const mix = (near: number, far: number) => near + (far - near) * wide
    const { long } = this.body
    const { wide: across, deep } = this.kit?.room ?? { wide: long + 66, deep: 42 }
    // The stage comes closer for a section, and there the engine needs all of the width.
    return { width: mix(long + 66, across * (1 + 0.12 * view)), height: mix(128, 118 + deep), middle: mix(26, 60), cutMiddle: mix(26, 62) }
  }

  /** Lengthwise through its axis. */
  cut({ pose }: RailLook): Cut | undefined { return pose.cut ? { through: [0, 0], toward: SIDE } : undefined }

  build(look: RailLook, paint: Paint): void {
    const { pose, rest } = look
    const { body } = this
    const cut = this.cut(look)
    this.room = this.roomFor(pose.wide, pose.view)
    this.rail.matrix.copy(matrixOf(pose.rail, body))
    this.rail.visible = Math.abs(pose.rail.aside) < 1
    this.buildRail(pose.rail.bore, rest, cut)
    slideAside(this.fixture, pose.fixture.aside)
    this.raise(pose.rail.roll)
    slideAside(this.crate, pose.crate.aside)
    if (this.machine && this.kit) {
      this.machine.pose({ moves: this.kit.moves({ start: pose.start, run: pose.run, fate: pose.fate }), aside: pose.machine.aside, cut })
      this.machine.group.visible = pose.machine.aside < 1
    }
    if (!this.rail.visible) return
    const onIt: Paint = (geometry, kind) => { if (geometry) paint(geometry.applyMatrix4(this.rail.matrix), kind) }
    this.paintBore(look, onIt)
    if (rest) this.paintRest(rest, onIt)
    this.paintMarks(pose, paint)
  }

  private buildRail(bore: Drilled, rest: RailRest | undefined, cut: Cut | undefined): void {
    const { body } = this
    const half = halfOf(body)
    const { outlets, feet } = body
    const radius = (body.outside.size.min + body.outside.size.max) / 4
    const [out, drop] = [rest?.outlets.by ?? 0, rest?.feet.by ?? 0]
    const top = outlets.up + out
    const far = half + (rest?.long.by ?? 0)
    // Where the rest of it is the matter, the outside is drawn halfway between its limits. Under the bore it is at its smallest, which is what counts there.
    const shape = { u: [-half, far] as const, radius: rest ? radius + rest.round.by : body.outside.size.min / 2, bore: bore.radius, up: bore.up, tilt: rest?.end.by ?? 0 }
    let lining: THREE.BufferGeometry | undefined
    this.tube.update([shape, cut], () => { const solid = tube(shape, RIGHT, SIDE, cut !== undefined); lining = solid.lining; return solid })
    this.lining.update([shape, cut], () => ({ body: lining ?? tube(shape, RIGHT, SIDE, cut !== undefined).lining }))
    const straight = (u: number, v: number, r: number) => { const at = onBench([u, v]); return { top: at, bottom: at, radius: r } }
    body.outlets.at.forEach((at, i) => {
      const u = at - half
      this.outlets[i]?.update([out, cut], () => curvedPlate(Array.from({ length: 48 }, (_, k) => { const a = (k * Math.PI) / 24; return onBench([u + (outlets.size / 2 + out) * Math.cos(a), (outlets.size / 2 + out) * Math.sin(a)]) }), radius - 3, top - radius + 3, { holes: [straight(u, 0, outlets.hole / 2)], cut }))
    })
    body.feet.at.forEach((at, i) => {
      const [a, w] = [feet.long / 2, feet.wide / 2]
      const outline = ([[-a, -w], [a, -w], [a, w], [-a, w]] as const).map(([u, v]) => onBench([at - half + u, v]))
      this.feet[i]?.update([drop, cut], () => curvedPlate(outline, -feet.down - drop, feet.thick + drop, { holes: [-1, 1].map((way) => straight(at - half, way * (w - feet.hole / 2 - 2), feet.hole / 2)), cut }))
    })
    // The small holes from the bore up to each outlet. Cut open, they are a dark strip on the cut face, and otherwise only their upper end can be seen.
    this.drilled.update([bore, out, cut], () => {
      const r = outlets.hole / 2
      const strips = body.outlets.at.flatMap((at) => {
        const u = at - half
        const from = bore.up[0] + ((bore.up[1] - bore.up[0]) * at) / body.long + bore.radius - 0.4
        const corner = (du: number, z: number): Point3 => { const [x, y] = onBench([u + du, -0.03]); return [x, y, z] }
        return cut ? [[corner(-r, from), corner(r, from), corner(r, top), corner(-r, top)] as const] : [-1, 1].map((way) => { const at4 = (du: number, v: number): Point3 => { const [x, y] = onBench([u + du, v]); return [x, y, top - 2.5] }; return way > 0 ? [at4(-r, -r), at4(r, -r), at4(r, r), at4(-r, r)] as const : [at4(-r, -r), at4(-r, r), at4(r, r), at4(r, -r)] as const })
      })
      const g = sheets(strips)
      const facing: Point3 = cut ? [...SIDE, 0] : [0, 0, 1]
      g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => facing).flat(), 3))
      return { body: g }
    })
  }

  /** Two V-blocks under the outside, a stop at the end, and a bar under the feet. */
  private makeFixture(): void {
    const { body } = this
    const half = halfOf(body)
    const radius = body.outside.size.min / 2
    const axis = BAR + axisOf(body)
    const [low, side] = [axis - radius * Math.SQRT2, 17]
    const vee: Vec2[] = [[-side, 0], [side, 0], [side, low + side], [0, low], [-side, low + side]]
    const add = (color: string, geometry: THREE.BufferGeometry) => { const mesh = new PartMesh(color); mesh.update('it', () => ({ body: geometry })); this.fixture.add(mesh.group) }
    for (const [from, to] of this.blocks()) add(COLORS.block, rail(vee, [from, to], RIGHT, SIDE))
    add(COLORS.stop, rail([[-15, 0], [15, 0], [15, axis + 9], [-15, axis + 9]], [-half - 11, -half], RIGHT, SIDE))
    const { wide, at, long } = body.feet
    const [first, last] = [Math.min(...at) - half - long / 2, Math.max(...at) - half + long / 2]
    this.bar.update('it', () => ({ body: rail([[-wide / 2 - 1, -5], [wide / 2 + 1, -5], [wide / 2 + 1, 0], [-wide / 2 - 1, 0]], [first + 2, last - 2], RIGHT, SIDE) }))
    this.fixture.add(this.bar.group, ...this.posts.map((p) => p.group))
  }

  /** Puts the bar under the lower edge of the feet. It pushes them up from there, until the other edge rests on it too. */
  private raise(roll: number): void {
    const { feet } = this.body
    const reach = feet.down * Math.cos(roll) + (feet.wide / 2) * Math.sin(roll)
    const waits = 2 * Math.max(0, Math.min(1, (roll / ROLLED - 0.8) / 0.2))
    const top = BAR + feet.down - reach - waits
    this.bar.group.position.z = top
    this.posts.forEach((post, i) => {
      const at = onBench([(i ? 1 : -1) * 22, 0])
      post.update([top], () => ({ body: new THREE.CylinderGeometry(7, 7, top - 5, 32).rotateX(Math.PI / 2).translate(at[0], at[1], (top - 5) / 2) }))
    })
  }

  /** Where the two V-blocks are: between each end and the first foot. */
  private blocks(): Vec2[] {
    const { long, feet } = this.body
    const half = long / 2
    const [first, last] = [Math.min(...feet.at) - half - feet.long / 2, Math.max(...feet.at) - half + feet.long / 2]
    return [[-half + 4, first - 6], [last + 6, half - 4]]
  }

  private paintBore({ pose, shape, zone, axes }: RailLook, paint: Paint): void {
    const half = halfOf(this.body)
    const { bore } = pose.rail
    const at = (u: number, v: number, z: number): Point3 => { const [x, y] = onBench([u, -v]); return [x, y, z] }
    const ring = (u: number, r: number, width: number, kind?: 'line' | 'clash') => { paint(wires(Array.from({ length: 48 }, (_, i) => [i, i + 1].map((k) => { const a = (k * Math.PI) / 24; return at(u, r * Math.sin(a), r * Math.cos(a)) }) as unknown as readonly [Point3, Point3]), width), kind ?? 'line') }
    if (zone !== undefined && pose.zone > 0.5) {
      const r = Math.max(0.25, zone)
      paint(lying(r, -half - PAST, half + PAST))
      for (const u of [-half - PAST, half + PAST]) ring(u, r, 0.5)
    }
    if (axes) {
      // Where the bore should be, dashed, and where it went.
      const dashes = Array.from({ length: Math.floor((2 * half + 2 * PAST) / 9) }, (_, i) => -half - PAST + 9 * i)
      paint(wires(dashes.map((u) => [at(u, 0.3, 0), at(u + 5.5, 0.3, 0)] as const), 0.4), 'line')
      const rise = (bore.up[1] - bore.up[0]) / (2 * half)
      paint(wires([[at(-half, 0.3, bore.up[0]), at(half + PAST, 0.3, bore.up[1] + rise * PAST)]], 0.75), 'line')
    }
    if (!pose.cut || pose.view < 0.4) return
    // How far out the bore may reach, and where it reaches further.
    const { keep } = shape
    paint(wires([-1, 1].flatMap((way) => Array.from({ length: Math.floor((2 * half) / 7) }, (_, i) => [at(-half + 7 * i + 1, 0.4, way * keep), at(-half + 7 * i + 5, 0.4, way * keep)] as const)), 0.55), 'line')
    if (pose.clash <= 0.5) return
    const [from, to] = bore.up.map((up) => up + bore.radius - keep) as [number, number]
    if (to <= 0) return
    const start = from >= 0 ? -half : half - (2 * half * to) / (to - from)
    paint(sheets([[at(start, 0.45, keep + Math.max(0, from)), at(start, 0.45, keep), at(half, 0.45, keep), at(half, 0.45, keep + to)]]), 'clash')
    // An arrow at each side of the thin place, because the strip itself is so narrow.
    const outside = this.body.outside.size.min / 2
    paint(wires([[at(half + 3, 0.4, keep + to), at(half + 9, 0.4, keep + to)], [at(half + 3, 0.4, outside), at(half + 9, 0.4, outside)], [at(half + 6, 0.4, keep + to), at(half + 6, 0.4, outside)]], 0.8), 'clash')
  }

  private paintRest({ round, long, end, feet, outlets }: RailRest, paint: Paint): void {
    const { body } = this
    const half = halfOf(body)
    const radius = (body.outside.size.min + body.outside.size.max) / 4
    const at = (u: number, v: number, z: number): Point3 => { const [x, y] = onBench([u, -v]); return [x, y, z] }
    const loop = (points: readonly Point3[], width = 0.5) => { paint(wires(points.map((p, i) => [p, points[(i + 1) % points.length] as Point3] as const), width), 'line') }
    const circle = (u: number, r: number) => Array.from({ length: 48 }, (_, i) => { const a = (i * Math.PI) / 24; return at(u, r * Math.sin(a), r * Math.cos(a)) })
    const upright = (u: number, r: number) => [at(u, -r, -r), at(u, r, -r), at(u, r, r), at(u, -r, r)]
    if (round.room) for (const u of [-half + 5, 0, half - 5]) for (const way of [-1, 1]) loop(circle(u, radius + way * round.room))
    if (long.room) for (const way of [-1, 1]) loop(upright(half + way * long.room, radius + 5))
    if (end.room) for (const way of [-1, 1]) loop(upright(-half + (way * end.room) / 2, radius + 4))
    if (feet.room) for (const way of [-1, 1]) {
      const [a, w, z] = [Math.max(...body.feet.at) - half + body.feet.long / 2 + 7, body.feet.wide / 2 + 5, -body.feet.down - way * feet.room]
      loop([at(-a, -w, z), at(a, -w, z), at(a, w, z), at(-a, w, z)])
    }
    if (outlets.room) for (const place of body.outlets.at) for (const way of [-1, 1]) {
      const [r, z] = [body.outlets.size / 2 + way * outlets.room, body.outlets.up + way * outlets.room]
      loop(Array.from({ length: 32 }, (_, i) => { const a = (i * Math.PI) / 16; return at(place - half + r * Math.cos(a), r * Math.sin(a), z) }))
      loop(Array.from({ length: 32 }, (_, i) => { const a = (i * Math.PI) / 16; return at(place - half + r * Math.cos(a), r * Math.sin(a), radius + 1.5) }))
    }
  }

  /** Marking blue where the rail touches the blocks, the stop and the bar. */
  private paintMarks({ marks, fixture }: RailPose, paint: Paint): void {
    if (Math.abs(fixture.aside) > 0.01) return
    const { body } = this
    const [half, axis, radius] = [halfOf(body), BAR + axisOf(body), body.outside.size.min / 2]
    const at = (u: number, v: number, z: number): Point3 => { const [x, y] = onBench([u, -v]); return [x, y, z] }
    if (marks.axis > 0.5) paint(wires(this.blocks().flatMap(([a, b]) => [-1, 1].map((way) => [at(a, way * radius * Math.SQRT1_2, axis - radius * Math.SQRT1_2), at(b, way * radius * Math.SQRT1_2, axis - radius * Math.SQRT1_2)] as const)), 2.2))
    if (marks.end > 0.5) paint(lying(radius + 0.8, -half - 0.3, -half + 1.4).translate(0, 0, axis))
    if (marks.feet > 0.5) for (const u of body.feet.at) {
      const [a, w] = [body.feet.long / 2 + 0.6, body.feet.wide / 2 + 0.6]
      paint(curvedPlate(([[-a, -w], [a, -w], [a, w], [-a, w]] as const).map(([du, v]) => onBench([u - half + du, v])), BAR - 0.4, 1.2).body)
    }
  }
}
