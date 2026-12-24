import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import { ring } from './bore-shape'
import type { BuiltRest } from './built-scenery'
import { Indicator } from './indicator'
import type { Probe } from './needle'
import { type Paint, paintPin, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import type { Kit } from '../parts/machines/kit'
import { KitProps } from './machines/kit-props'
import type { SlabPose } from './slab-film'
import { BESIDE, faceAt, flatAt, SLAB, type SlabBody, slabFloor, type SlabShape } from './slab-shape'
import { band, type Cut, curvedPlate, disc, type Height, patch, sheets, wires } from './solids'
import { RIGHT } from './view'

/** The rest of the example part, where the drawing lets it differ from a perfect one. As drawn, in mm on the stage. */
export type SlabRest = {
  /** The outside: its radius, how far its top edge is past its bottom edge, and the room its axis has. */
  radius: number
  lean: Vec2
  axis: number
  /** How far the middle of the face it stands on is off the surface plate, and how far it may be. */
  arch: number
  flat: number
}

export type SlabLook = {
  pose: SlabPose
  shape: SlabShape
  /** Two planes that the face, or the middle of the part, stays between. Heights are above where the part stands. */
  zone?: { low: Height; high: Height } | undefined
  /** Flat planes that no legal part gets out of. */
  limits: readonly number[]
  /** How far below the housing the face may be, or how far its high side may be above its low side, once that is checked. */
  allowed?: { low: Height; high: Height } | undefined
  /** Leaves out whatever the part is checked against. */
  alone: boolean
  probe?: Probe | undefined
  rest?: SlabRest | undefined
  /** The same for a part made from pieces. */
  sides?: BuiltRest | undefined
}

const [METAL, BRASS, FIXTURE, HOLLOW] = ['#dbe3e4', '#e7be70', '#a7b094', '#4b4742']
/** Toward the viewer, square to the view. */
const SIDE: Vec2 = [RIGHT[1], -RIGHT[0]]
/** How far a zone is carried on past the edge of the part. */
const PAST = 2.6
const AROUND = 72

type P3 = [number, number, number]
const around = (radius: number, height: Height, lift: number, i: number): P3 => {
  const a = (2 * Math.PI * i) / AROUND
  const [c, s] = [Math.cos(a), Math.sin(a)]
  return [radius * c, radius * s, lift + height(c * RIGHT[0] + s * RIGHT[1], 1)]
}

/** A cover under its housing, or a spacer on a surface plate with an indicator over it. */
export class SlabScenery implements Scenery<SlabLook> {
  readonly room: { width: number; height: number; middle: number; cutMiddle: number }
  readonly objects: readonly THREE.Object3D[]
  private readonly part = new PartMesh(METAL)
  private readonly drilled: PartMesh[]
  private readonly mate = new THREE.Group()
  private readonly flange: PartMesh
  private readonly neck: PartMesh
  private readonly crate = makeCrate()
  private readonly indicator: Indicator | undefined
  private readonly machine: KitProps | undefined

  constructor(private readonly body: SlabBody, alone = false, private readonly kit?: Kit) {
    const { form, radius, thickness, drilled = [] } = body
    this.machine = kit && new KitProps(kit)
    this.drilled = drilled.map(() => new PartMesh(HOLLOW, 203))
    for (const { group } of this.drilled) this.part.group.add(group)
    const spacer = form === 'spacer'
    const color = spacer ? FIXTURE : BRASS
    this.flange = new PartMesh(color, 201)
    this.neck = new PartMesh(color, 201)
    this.mate.add(this.flange.group, this.neck.group)
    // Wide enough for the part to lie in.
    this.crate.scale.setScalar(Math.max(spacer ? 0.55 : 0.72, (radius + 6) / 76))
    const base = slabFloor(body)
    if (spacer) this.indicator = new Indicator({ along: RIGHT, side: SIDE, base, back: (kit ? 0.62 : 1) * radius + 14, floor: kit ? 0 : base })
    this.objects = [this.part.group, this.mate, this.crate, ...(this.indicator ? [this.indicator.group] : []), ...(this.machine ? [this.machine.group] : [])]
    const tall = spacer ? base + thickness + 58 : thickness + SLAB.above + SLAB.housing + SLAB.neck
    this.room = alone ? { width: Math.max(3.3 * radius, 3.6 * thickness), height: 2.6 * radius + 2.2 * thickness, middle: slabFloor(body) + thickness * 0.35 + 5, cutMiddle: thickness }
      : kit ? { width: kit.room.wide, height: 0.88 * tall + kit.room.deep, middle: tall / 2 - 6, cutMiddle: base + thickness }
      : spacer
        ? { width: 150, height: 0.88 * tall + 34, middle: tall / 2 - 2, cutMiddle: SLAB.plate + thickness * 0.8 }
        : { width: 2 * radius + 48, height: 0.88 * tall + 0.94 * radius + 10, middle: tall / 2 - 2, cutMiddle: thickness + 5 }
  }

  cut({ pose }: SlabLook): Cut | undefined { return pose.cut ? { through: [0, 0], toward: towardViewer(RIGHT) } : undefined }

  build(look: SlabLook, paint: Paint): void {
    const { pose, shape, rest, alone, probe, zone, limits, allowed } = look
    const { part, mate, clash, mark } = pose
    const { form, thickness } = this.body
    const cut = this.cut(look)
    const floor = slabFloor(this.body)
    const { top, bottom, high } = shape.faces(part.state)
    const radius = rest?.radius ?? this.body.radius

    this.part.update([part.state, shape.factor, rest, cut], () => disc({
      radius, bore: this.body.bore, top, bottom: rest?.arch ? (_, r) => rest.arch * (1 - r * r) : bottom, ...(rest && { lean: rest.lean }),
    }, cut))
    this.drilled.forEach((mesh, i) => {
      const hole = this.body.drilled?.[i]
      if (!hole) return
      mesh.group.visible = !cut || (hole.at[0] - cut.through[0]) * cut.toward[0] + (hole.at[1] - cut.through[1]) * cut.toward[1] < 0
      // A hair above the face, so that the two do not mix.
      mesh.update([part.state, shape.factor], () => patch(hole.at, hole.radius, (x, y) => top((x * RIGHT[0] + y * RIGHT[1]) / radius, Math.hypot(x, y) / radius) + 0.15))
    })
    const lift = floor + part.lift
    slideAside(this.part.group, part.aside, lift + 3 * part.tip)
    const run = this.kit?.moves({
      start: pose.start, run: pose.run, fate: pose.fate, face: (turn) => faceAt(top, -BESIDE, turn), drawn: shape.height,
    })
    const turned = (run?.turn ?? 0) + pose.turn
    this.part.group.rotation.set(0.12 * part.tip, 0.08 * part.tip, 0.22 * part.tip + turned)
    if (run && this.kit) {
      const spun = Object.fromEntries((this.kit.spins ?? []).map((name) => [name, { ...run.groups[name], turn: turned, ...(name === 'bolts' && { gone: part.lift > 0.02 || Math.abs(part.aside) > 0.02, shift: [0, 0, high - thickness] as const }) }]))
      this.machine?.pose({ moves: { ...run, groups: { ...run.groups, ...spun } }, aside: Math.abs(mate.aside), cut })
      if (alone && this.machine) this.machine.group.visible = false
    }

    if (form === 'spacer') this.flange.update(cut, () => curvedPlate(square(58, 40), 0, SLAB.plate, { cut }))
    else {
      this.flange.update(cut, () => curvedPlate(ring([0, 0], this.body.radius), 0, SLAB.housing, { cut }))
      this.neck.update(cut, () => curvedPlate(ring([0, 0], this.body.radius * 0.5), SLAB.housing, SLAB.neck, { cut }))
    }
    slideAside(this.mate, mate.aside, form === 'spacer' ? 0 : lift + high + mate.lift)
    this.mate.visible &&= !alone && !this.kit
    slideAside(this.crate, pose.crate.aside)
    if (this.indicator) {
      this.indicator.group.visible = false
      if (probe) this.indicator.show(probe, thickness)
    }

    if (Math.abs(part.aside) > 0.02 || part.tip > 0.02) return
    const wide = this.body.radius + PAST
    if (mark > 0) paint(band(ring([0, 0], this.body.radius + 1.6 * mark), ring([0, 0], this.body.radius - 0.4), floor, 0.6))
    if (zone) this.paintLayer(zone, wide, lift, cut, paint)
    for (const z of limits) this.paintRim(flatAt(z), wide + 1.4, lift, paint)
    if (allowed) this.paintRoom(allowed, top, lift, cut, clash > 0.5, paint)
    if (!rest) return
    if (rest.axis) paintPin({ at: [0, 0], radius: rest.axis, shape: 'round', short: true }, lift, thickness + 6, paint)
    if (rest.flat) for (const z of [0, rest.flat]) this.paintRim(flatAt(z), wide, lift, paint)
  }

  private paintRim(height: Height, radius: number, lift: number, paint: Paint): void {
    paint(wires(Array.from({ length: AROUND }, (_, i) => [around(radius, height, lift, i), around(radius, height, lift, i + 1)] as const), 0.6), 'line')
  }

  /** The room between two planes. Only what stands out round the part is painted, so that the face itself stays easy to see. */
  private paintLayer({ low, high }: { low: Height; high: Height }, radius: number, lift: number, cut: Cut | undefined, paint: Paint): void {
    const inner = this.body.radius
    if (!cut) {
      paint(sheets(Array.from({ length: AROUND }, (_, i) => [around(radius, low, lift, i), around(radius, low, lift, i + 1), around(radius, high, lift, i + 1), around(radius, high, lift, i)] as const)))
      paint(sheets(Array.from({ length: AROUND }, (_, i) => [around(radius, high, lift, i), around(radius, high, lift, i + 1), around(inner, high, lift, i + 1), around(inner, high, lift, i)] as const)))
    }
    for (const plane of [low, high]) this.paintRim(plane, radius, lift, paint)
  }

  /** The room that is allowed, and where the face is out of it: all round the outside, or across the cut. */
  private paintRoom({ low, high }: { low: Height; high: Height }, top: Height, lift: number, cut: Cut | undefined, short: boolean, paint: Paint): void {
    const cover = this.body.form === 'cover'
    // Under a housing the room is open down to the face. Over a spacer it is whatever the face takes up.
    const spans: [Height, Height, 'zone' | 'clash'][] = cover
      ? [[(u, r) => Math.max(low(u, r), top(u, r)), high, 'zone'], [top, low, 'clash']]
      : [[low, high, 'zone'], [high, top, 'clash'], [top, low, 'clash']]
    const radius = this.body.radius
    for (const [from, to, kind] of spans) {
      if (kind === 'clash' && !short) continue
      const at = (u: number, height: Height): P3 => [RIGHT[0] * u * radius + SIDE[0] * 0.4, RIGHT[1] * u * radius + SIDE[1] * 0.4, lift + height(u, Math.abs(u))]
      const place = (i: number, height: Height): P3 => (cut ? at((2 * i) / AROUND - 1, height) : around(radius + 0.35, height, lift, i))
      const quads = Array.from({ length: AROUND }, (_, i) => [place(i, from), place(i + 1, from), place(i + 1, to), place(i, to)] as const)
        .filter(([a, b, c, d]) => c[2] + d[2] - a[2] - b[2] > 1e-3)
        .map(([a, b, c, d]) => [a, b, [c[0], c[1], Math.max(b[2], c[2])], [d[0], d[1], Math.max(a[2], d[2])]] as const)
      if (quads.length) paint(sheets(quads), kind)
    }
  }
}

/** A plain plate with its longer side across the view. */
function square(wide: number, deep: number): Vec2[] {
  return ([[-wide, -deep], [wide, -deep], [wide, deep], [-wide, deep]] as const).map(([a, b]): Vec2 => [RIGHT[0] * a - SIDE[0] * b, RIGHT[1] * a - SIDE[1] * b])
}
