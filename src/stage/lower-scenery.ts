import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { circle, type Kit } from '../parts/machines/kit'
import { makeCrate } from './bench'
import { hexHead } from './bolt'
import { type Circle, crescent } from './exaggerate'
import { wash } from './ink'
import { carried, type LowerBody, type LowerShape, type Slid } from './lower-shape'
import type { LowerPose } from './lower-film'
import { KitProps } from './machines/kit-props'
import { axisLine, type Paint, paintLimits, paintZone, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import { axisAt, type ShownAxis } from './screw-shape'
import { band, column, type Cut, curvedPlate, rim, type Ring, slab, type Solid, together, wires } from './solids'
import { onBench } from './view'

/** Where the drawing lets the vessel differ from a perfect one, away from its threads. All as drawn, in mm on the stage. */
export type VesselRest = {
  /** The outside: how far it is off and how large it is, how far off it may be, and the least and the most of its radius. Nothing says so when it is `quiet`. */
  outside?: { by: Vec2; radius: number; zone: number; between: Vec2; quiet?: boolean }
  /** The bore, at the face and at its other end, and how far its axis may be off. */
  bore?: { ends: readonly [Vec2, Vec2]; radius: number; zone: number }
  index?: { by: Vec2; radius: number; zone: number }
  /** How much higher the face is at the outside than at the bore, and how much it may be. `up` and `room` are the same for how thick it is. */
  face?: { dish: number; limit: number; up: number; room: number }
}

/** A head that is only outlined, with its underside this high above the face, and the least that each of its holes leaves open. If it `hangs`, it can be raised above the studs. */
export type Ghost = Slid & { at: number; ring: number; hangs: boolean }

export type LowerLook = {
  pose: LowerPose
  shape: LowerShape
  /** Which way it is cut open, whenever the pose says that it is. */
  line?: Vec2 | undefined
  /** Whether the studs are there, with their axes. */
  studs: boolean
  /** Whether the head and everything that belongs to it is there. */
  headed: boolean
  zone?: { radius: number; shape: 'round' | 'one-way'; from: number; to: number; at: readonly Vec2[] } | undefined
  ghost?: Ghost | undefined
  rest?: VesselRest | undefined
}

const COLORS = { vessel: '#dbe3e4', head: '#e7be70', stud: '#c9b48a', nut: '#a9bcc6' }
/** Drawn coarser than a real thread, so that its turns can be told apart. */
const TURN = 2.6
const NUT = { washer: 14.6, thick: 1.8, high: 8, falls: 64 }
/** What the machine shows of the head, which is not there while the drawing is edited. */
const WITH_HEAD = ['head', 'drives', 'crane', 'gauge', 'needle']
const STUDS_FROM = 82

/** How far a point is on the side of the cut that is taken away. */
const ahead = ([x, y]: Vec2, { through, toward }: Cut) => (x - through[0]) * toward[0] + (y - through[1]) * toward[1]
const straight = (at: Vec2, radius: number) => ({ top: at, bottom: at, radius })

/** The flange of a vessel with its studs standing in it, and a head that a crane lowers over them. */
export class LowerScenery implements Scenery<LowerLook> {
  readonly objects: readonly THREE.Object3D[]
  room = { width: 250, height: 300, middle: 84, cutMiddle: 78 }
  /** The flange and its studs, which are thrown away together. */
  private readonly whole = new THREE.Group()
  private readonly vessel = new PartMesh(COLORS.vessel)
  private readonly head = new PartMesh(COLORS.head, 201)
  private readonly studs: PartMesh[]
  private readonly nuts: PartMesh[]
  private readonly axes: THREE.Mesh[]
  private readonly crate = makeCrate()
  private readonly machine: KitProps | undefined

  constructor(private readonly body: LowerBody, private readonly kit?: Kit) {
    this.studs = body.centers.map((_, i) => new PartMesh(COLORS.stud, 203 + 4 * (i % 12)))
    this.nuts = body.centers.map(() => new PartMesh(COLORS.nut, 202))
    this.axes = body.centers.map(() => new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16')))
    this.whole.add(this.vessel.group, ...this.studs.map((s) => s.group), ...this.axes)
    this.machine = kit && new KitProps(kit)
    this.crate.scale.setScalar(1.52)
    this.objects = [this.whole, this.head.group, ...this.nuts.map((n) => n.group), this.crate, ...(this.machine ? [this.machine.group] : [])]
  }

  cut({ pose, line }: LowerLook): Cut | undefined {
    return pose.cut && line ? { through: [0, 0], toward: towardViewer(line) } : undefined
  }

  build(look: LowerLook, paint: Paint): void {
    const { pose, shape, rest, headed } = look
    const { vessel } = pose
    const cut = this.cut(look)
    const mix = (near: number, far: number) => near + (far - near) * pose.wide
    this.room = headed ? { width: mix(244, 306), height: mix(292, 300), middle: mix(88, 60), cutMiddle: 84 } : look.ghost?.hangs ? { width: 232, height: 232, middle: 68, cutMiddle: 68 } : { width: 232, height: 214, middle: 52, cutMiddle: 52 }

    slideAside(this.whole, vessel.aside, shape.foot + vessel.lift)
    this.whole.rotation.set(0.05 * vessel.tip, 0.03 * vessel.tip, 0.2 * vessel.tip)
    this.vessel.update([vessel.studs, rest, cut], () => this.flange(shape, vessel.studs, rest, cut))
    vessel.studs.forEach((axis, i) => { this.buildStud(axis, i, look, cut) })
    this.buildHead(look, cut)
    slideAside(this.crate, pose.crate.aside)
    if (this.machine && this.kit) {
      const { start, run, fate, head } = pose
      const moves = this.kit.moves({ start, run, fate, lift: head.lift, slid: [head.slid[0] + 330 * head.aside, head.slid[1]] })
      const gone = headed ? {} : Object.fromEntries(WITH_HEAD.map((name) => [name, { gone: true }]))
      this.machine.pose({ moves: { ...moves, groups: { ...moves.groups, ...gone } }, aside: pose.machine.aside, cut })
    }

    if (rest) this.paintRest(rest, shape, paint)
    this.paintZones(look, cut, paint)
    if (look.ghost) this.paintGhost(look, look.ghost, cut, paint)
    if (pose.clash > 0) this.paintClash(look, cut, paint)
  }

  /** Everything between the foot and the face, in lengths that each have the holes that are that deep. */
  private flange(shape: LowerShape, studs: readonly ShownAxis[], rest: VesselRest | undefined, cut: Cut | undefined): Solid {
    const { fit, index } = this.body
    const high = shape.face - shape.foot
    const [threads, small] = [high - shape.height(fit.deep), high - shape.height(index.deep)]
    const outline = this.edge(shape, rest)
    const levels = [...new Set([0, threads, small, high])].sort((a, b) => a - b)
    const [top, low] = (rest?.bore?.ends ?? [[0, 0], [0, 0]]).map(onBench) as [Vec2, Vec2]
    const bored = (z: number): Vec2 => [low[0] + ((top[0] - low[0]) * z) / high, low[1] + ((top[1] - low[1]) * z) / high]
    const spot = this.spot(shape, rest)
    // Without a machine around it, it still stands on the end of what it closes.
    const wall = this.kit ? [] : [curvedPlate(circle([0, 0], shape.height(fit.shell) / 2, 96), -shape.foot, shape.foot, { holes: [straight([0, 0], shape.bore)], cut })]
    const solid = together([...wall, ...levels.slice(1).map((to, i) => {
      const from = levels[i] ?? 0
      const holes = [
        { top: bored(to), bottom: bored(from), radius: rest?.bore?.radius ?? shape.bore },
        ...(from >= threads - 1e-6 ? studs.map((a) => ({ top: axisAt(a, to - high), bottom: axisAt(a, from - high), radius: a.radius })) : []),
        ...(from >= small - 1e-6 ? [straight(spot.at, spot.radius)] : []),
      ]
      return curvedPlate(outline, from, to - from, { holes, cut })
    })])
    const { face } = rest ?? {}
    // The face is a shallow dish, or all of it is a little higher or lower.
    if (face) for (const part of [solid.body, solid.section]) {
      const at = part?.getAttribute('position')
      if (!at) continue
      for (let i = 0; i < at.count; i++) if (Math.abs(at.getZ(i) - high) < 1e-3) {
        const out = (Math.hypot(at.getX(i), at.getY(i)) - shape.bore) / (100 - shape.bore)
        at.setZ(i, high + face.up + face.dish * (Math.min(1, out) - 0.5))
      }
    }
    return solid
  }

  /** The outside of the flange, seen from above. */
  private edge({ height }: LowerShape, rest: VesselRest | undefined): Vec2[] {
    const { by, radius } = rest?.outside ?? { by: [0, 0] as Vec2, radius: height(this.body.fit.outside) / 2 }
    return circle(onBench(by), radius, 96)
  }

  private spot(shape: LowerShape, rest: VesselRest | undefined): Circle {
    const [x, y] = onBench(rest?.index?.by ?? [0, 0])
    return { at: [shape.index[0] + x, shape.index[1] + y], radius: rest?.index?.radius ?? shape.height(this.body.index.size) / 2 }
  }

  /** From near the end of its thread to its tip, with a thread for the nut there. */
  private buildStud(axis: ShownAxis, i: number, { pose, shape, studs: shown }: LowerLook, cut: Cut | undefined): void {
    const [stud, line] = [this.studs[i], this.axes[i]]
    if (!stud || !line) return
    const { fit } = this.body
    const { radius, lean } = axis
    const past = cut ? ahead(shape.homes[i] as Vec2, cut) : -Infinity
    const seen = shown && past < 1
    const own = Math.abs(past) < 1 ? cut : undefined
    const [end, tip] = [-0.94 * shape.height(fit.deep), shape.height(fit.stud.stands.max)]
    stud.update([axis, seen, own], () => {
      if (!seen) return undefined
      const ring = (z: number, r = radius): Ring => ({ z, at: axisAt(axis, z), radius: r })
      const turns = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / (TURN / 2)) + 1 }, (_, n) => ring(from + (n * TURN) / 2, n % 2 ? radius * 0.88 : radius))
      return column([ring(end, radius * 0.78), ...turns(end + 1.2, -1.5), ring(-0.4), ring(tip - 14), ...turns(tip - 13, tip - 2), ring(tip - 1.2), ring(tip, radius * 0.86)], own)
    })
    // They come down one after the other, with the last ones in just as the first have been still for a while.
    const wait = (0.55 * i) / Math.max(1, this.studs.length - 1)
    const left = Math.max(0, Math.min(1, (pose.studs - (0.55 - wait)) / 0.45))
    const up = STUDS_FROM * left * left * (3 - 2 * left)
    const high = shape.face - shape.foot
    stud.group.position.set(lean[0] * up, lean[1] * up, high + up)

    line.visible = seen && up === 0 && pose.vessel.tip === 0 && pose.check > 0.5
    if (!line.visible) return
    line.geometry.dispose()
    line.geometry = axisLine({ top: axisAt(axis, tip), bottom: axisAt(axis, 0), radius: 0 }, high, tip)
  }

  /** Its flange with the lip under it, and the nuts once they are on. The dome belongs to the machine. */
  private buildHead({ pose, shape, headed }: LowerLook, cut: Cut | undefined): void {
    const { head, nuts, machine, vessel } = pose
    const { fit, index } = this.body
    const aside = head.aside + machine.aside
    const [x, y] = onBench(head.slid)
    const [thick, high, inside] = [shape.top - shape.face, shape.height(fit.head.high), shape.height(fit.head.inside) / 2]
    // The cut stays where it is while the head has moved over, so on the head it is somewhere else.
    const back = ([dx, dy]: Vec2): Vec2 => [dx * Math.cos(head.turn) + dy * Math.sin(head.turn), dy * Math.cos(head.turn) - dx * Math.sin(head.turn)]
    const own = cut && { through: back([cut.through[0] - x, cut.through[1] - y]), toward: back(cut.toward) }
    this.head.update([head.holes, headed, own], () => {
      if (!headed) return undefined
      const round = (radius: number) => circle([0, 0], radius, 96)
      const open = straight([0, 0], inside)
      const deep = shape.height(index.deep)
      return together([
        curvedPlate(round(shape.lip), -high, high, { holes: [open], cut: own }),
        curvedPlate(round(shape.height(fit.head.outside) / 2), 0, deep, { holes: [open, ...head.holes, straight(shape.index, shape.height(index.size) / 2)], cut: own }),
        curvedPlate(round(shape.height(fit.head.outside) / 2), deep, thick - deep, { holes: [open, ...head.holes], cut: own }),
      ])
    })
    slideAside(this.head.group, aside, shape.face + head.lift, [x, y])
    this.head.group.rotation.z = head.turn
    this.head.group.visible &&= headed

    this.nuts.forEach((nut, i) => {
      const axis = vessel.studs[i]
      const past = cut ? ahead(shape.homes[i] as Vec2, cut) : -Infinity
      const seen = headed && axis !== undefined && nuts > 0.01 && past < 1
      const at = axis && axisAt(axis, thick)
      nut.update([seen, at, cut], () => {
        if (!seen || !at) return undefined
        const here = Math.abs(past) < 1 && cut ? { ...cut, through: at } : undefined
        const hex = hexHead(at, NUT.thick, NUT.high, here)
        return together([column([0, NUT.thick].map((z): Ring => ({ z, at, radius: NUT.washer })), here), ...(hex ? [hex] : [])])
      })
      slideAside(nut.group, aside, shape.top + head.lift + NUT.falls * (1 - nuts))
    })
  }

  private paintZones({ zone, shape, pose, studs }: LowerLook, cut: Cut | undefined, paint: Paint): void {
    if (!zone || !studs || pose.check <= 0.5) return
    for (const at of zone.at) if (!cut || ahead(at, cut) < 4) paintZone({ at, radius: zone.radius, shape: zone.shape }, shape.face + zone.from, zone.to - zone.from, paint)
  }

  /** The outline of a head that is not there, the least that its holes leave open, and whatever of the studs is outside of that. */
  private paintGhost({ pose, shape, studs }: LowerLook, ghost: Ghost, cut: Cut | undefined, paint: Paint): void {
    const { fit } = this.body
    const [low, tall, high] = [shape.face + ghost.at, shape.top - shape.face, shape.height(fit.head.high)]
    const line = (at: Vec2, radius: number, z: number, wide: number) => {
      const points = circle(at, radius, 96)
      paint(wires(rim(points, z, true).filter(([a, b]) => !cut || ahead([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cut) < 0.5), wide), 'line')
    }
    const middle = onBench(ghost.slid)
    for (const z of [low, low + tall]) line(middle, shape.height(fit.head.outside) / 2, z, 0.5)
    for (const z of [low - high, low]) line(middle, shape.lip, z, 0.5)
    if (!studs) return
    pose.vessel.studs.forEach((axis, i) => {
      const home = shape.homes[i] as Vec2
      if (cut && ahead(home, cut) > 1) return
      const hole: Circle = { at: carried(home, ghost), radius: ghost.ring }
      for (const z of [low, low + tall]) line(hole.at, hole.radius, z, 0.55)
      this.overlap(axis, hole, [ghost.at, Math.min(ghost.at + tall, shape.height(fit.stud.stands.max))], shape, cut, paint)
    })
  }

  /** Whatever of a stud is outside of this ring between two heights above the face. It leans, so every height has its own share. */
  private overlap(axis: ShownAxis, hole: Circle, [from, to]: Vec2, shape: LowerShape, cut: Cut | undefined, paint: Paint): void {
    const slices = 6
    // Where only its tip reaches, that still has to be seen.
    const long = Math.max(1.6, to - from)
    const thick = long / slices
    const near = cut && Math.abs(ahead(axis.at, cut)) < 5 ? { ...cut, through: [cut.through[0] + cut.toward[0] * 0.4, cut.through[1] + cut.toward[1] * 0.4] as Vec2 } : undefined
    for (let n = 0; n < slices; n++) {
      const points = crescent({ at: axisAt(axis, Math.min(to, from + (n + 1) * thick)), radius: axis.radius + 0.12 }, { at: hole.at, radius: hole.radius + 0.12 })
      if (points.length) paint(slab(points, shape.face + from + n * thick, thick, near), 'clash')
    }
  }

  /** What keeps the head from going on: the tips of the studs under it, or the rim of the bore under its lip. */
  private paintClash({ pose, shape }: LowerLook, cut: Cut | undefined, paint: Paint): void {
    const { head, vessel, fate } = pose
    const near = cut && { ...cut, through: [cut.through[0] + cut.toward[0] * 0.4, cut.through[1] + cut.toward[1] * 0.4] as Vec2 }
    if (fate === 'stuck') {
      const points = crescent({ at: onBench(head.slid), radius: shape.lip }, { at: [0, 0], radius: shape.bore })
      if (points.length) paint(slab(points, shape.face - 0.8, 2.6, near), 'clash')
      return
    }
    const tip = shape.height(this.body.fit.stud.stands.max)
    vessel.studs.forEach((axis, i) => {
      const hole = head.holes[i]
      if (!hole || (cut && ahead(shape.homes[i] as Vec2, cut) > 1)) return
      // Into the metal above it as well, where the stud would have to go next.
      this.overlap(axis, { at: carried(hole.bottom, head), radius: hole.radius }, [Math.min(head.lift, tip) - 1.6, tip + 8], shape, cut, paint)
    })
  }

  private paintRest(rest: VesselRest, shape: LowerShape, paint: Paint): void {
    const { foot, face } = shape
    if (rest.outside && !rest.outside.quiet) {
      const { zone, between } = rest.outside
      paintZone({ at: [0, 0], radius: zone, shape: 'round' }, foot, face - foot + 14, paint)
      for (const radius of between) for (const z of [foot, face + 0.3]) paint(wires(rim(circle([0, 0], radius, 96), z, true), 0.5), 'line')
      this.cross(onBench(rest.outside.by), face + 14.4, paint)
    }
    if (rest.bore) {
      const { zone, ends } = rest.bore
      paintZone({ at: [0, 0], radius: zone, shape: 'round' }, foot, face - foot, paint)
      const [top, low] = ends.map(onBench) as [Vec2, Vec2]
      paint(axisLine({ top, bottom: low, radius: 0 }, foot, face - foot, 0.5), 'line')
    }
    if (rest.index) {
      paintZone({ at: shape.index, radius: rest.index.zone, shape: 'round' }, face - shape.height(this.body.index.deep), shape.height(this.body.index.deep) + 16, paint)
      this.cross(this.spot(shape, rest).at, face + 16.4, paint)
    }
    if (rest.face) {
      const { limit, room, up } = rest.face
      const edge = circle([0, 0], 101.6, 96)
      if (limit) for (const z of [face + up - limit / 2 - 0.7, face + up + limit / 2]) paint(band(edge, circle([0, 0], 99.9, 96), z, 0.7))
      if (room) paintLimits(edge, face, room, paint)
    }
  }

  private cross([x, y]: Vec2, z: number, paint: Paint): void {
    paint(wires([[[x - 3, y, z], [x + 3, y, z]], [[x, y - 3, z], [x, y + 3, z]]], 0.5), 'line')
  }
}
