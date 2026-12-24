import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import { Indicator } from './indicator'
import { wash } from './ink'
import type { Probe } from './needle'
import { type Paint, PartMesh, RIGHT, type Scenery, slideAside } from './scenery'
import { SHAFT_HEIGHTS } from './shaft-film'
import { type Piece, type Ring, type ShaftPlan, turned } from './shaft-shape'
import { type Cut, rail, shaft, sheets, type Solid, wires } from './solids'
import { arc, bearing, type Bed, circle, loop, type P3, paintSeat, paintSpace, pointOn, raise } from './turning'

/** Everything here is as drawn. Distances are from the axis, and `u` runs along it from the middle of the shaft. */
export type ShaftLook = {
  /** From one end to the other. */
  pieces: readonly Piece[]
  turn: number
  lift: number
  aside: number
  tip: number
  base: { aside: number }
  crate: { aside: number }
  mark: number
  /** Its heights are from the axis. */
  probe?: Probe | undefined
  touch?: { edge: number; raised: number; aside: number } | undefined
  /** Where the surface must stay: rings of their own, or one sleeve when they are joined. */
  zones: readonly { rings: readonly Ring[]; joined: boolean }[]
  /** Where the surface falls short, in the upright plane through the axis: how far along, and between which heights. */
  short: readonly { u: readonly [number, number]; from: readonly [number, number]; to: readonly [number, number] }[]
  /** The limits of an end face, for lengths. */
  ends: readonly { u: number; radius: number }[]
  cut: boolean
}

const { axis: AXIS } = SHAFT_HEIGHTS
/** Turned a little toward the viewer, so that one end can be seen. */
const TURN = 0.3
const ALONG: Vec2 = [RIGHT[0] * Math.cos(TURN) - RIGHT[1] * Math.sin(TURN), RIGHT[0] * Math.sin(TURN) + RIGHT[1] * Math.cos(TURN)]
/** Across the shaft, toward the viewer. */
const SIDE: Vec2 = [ALONG[1], -ALONG[0]]
const BED: Bed = { along: ALONG, side: SIDE, axis: AXIS }
const point = (u: number, side: number, up: number): P3 => pointOn(BED, u, side, up)
/** Where a point on the shaft is on the stage once it sits in its bearings. */
export const onShaft = (u: number, [side, up]: Vec2, lift = 0): P3 => point(u, side, AXIS + lift + up)
/** A shaft that lies in two open bearings, and turns under an indicator, a blade or a seal. */
export class ShaftScenery implements Scenery<ShaftLook> {
  readonly room = { width: 172, height: 150, middle: 42, cutMiddle: 34 }
  readonly objects: readonly THREE.Object3D[]
  private readonly shaft = new PartMesh('#dbe3e4')
  private readonly bearings = [new PartMesh('#e7be70', 201), new PartMesh('#e7be70', 201)] as const
  private readonly fixture = new THREE.Group()
  private readonly touch = new PartMesh('#c9855a', 203)
  private readonly holder = new THREE.Mesh(new THREE.BufferGeometry(), wash('#a7b094'))
  private readonly tool = new THREE.Group()
  private readonly crate = makeCrate()
  private readonly indicator = new Indicator({ along: ALONG, side: SIDE, base: AXIS, back: 38 })
  private readonly chalk = new THREE.Mesh(new THREE.BufferGeometry(), wash('#fffdf6'))
  private chalked = ''

  constructor(private readonly plan: ShaftPlan) {
    this.fixture.add(...this.bearings.map((b) => b.group))
    const reach = plan.touch === 'blade' ? 30 : 0
    const arms = (reach ? [-reach, reach] : [0]).flatMap((u) => [
      rail([[-40, AXIS + 24], [-3, AXIS + 24], [-3, AXIS + 29], [-40, AXIS + 29]], [u - 2.5, u + 2.5], ALONG, SIDE),
      rail([[-44, 0], [-39, 0], [-39, AXIS + 48], [-44, AXIS + 48]], [u - 2.5, u + 2.5], ALONG, SIDE),
    ])
    this.holder.geometry = mergeGeometries(arms)
    this.holder.castShadow = this.holder.receiveShadow = true
    this.tool.add(this.touch.group, this.holder)
    this.chalk.name = 'chalk'
    this.shaft.group.add(this.chalk)
    this.objects = [this.shaft.group, this.fixture, this.tool, this.crate, this.indicator.group]
  }

  cut({ cut }: ShaftLook): Cut | undefined { return cut ? { through: [0, 0], toward: SIDE } : undefined }

  build(look: ShaftLook, paint: Paint): void {
    const { pieces, turn, lift, aside, tip, cut, probe, touch, zones, short, mark, ends } = look
    const { ends: [a, b, c, d], journal } = this.plan

    // Offsets on the shaft are given as they stand at the start, with the first number up.
    const lengths = pieces.map((p) => ({ ...p, center: [turned(p.center[0], 0), turned(p.center[1], 0)] as const }))
    this.shaft.update([lengths, cut], () => shaft(lengths, ALONG, SIDE, cut))
    this.drawChalk(lengths)
    this.chalk.visible = !cut
    const { group } = this.shaft
    slideAside(group, aside, AXIS + lift)
    // From up toward the viewer, the way `turned` counts.
    group.quaternion.setFromAxisAngle(new THREE.Vector3(-SIDE[1], SIDE[0], 0), turn)
    if (tip) group.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.3 * tip))

    ;[[a, b], [c, d]].forEach(([from, to], i) => {
      this.bearings[i as 0 | 1].update(cut, () => bearing(BED, journal / 2, [(from as number) + 1.8, (to as number) - 1.8], cut))
    })
    slideAside(this.fixture, look.base.aside)
    slideAside(this.crate, look.crate.aside)

    this.indicator.group.visible = false
    // The dial stays where it was set while the surface moves its point.
    if (probe) this.indicator.show(probe, this.plan.reference / 2)
    this.tool.visible = touch !== undefined
    if (touch) {
      this.touch.update([touch.edge, cut], () => this.edge(touch.edge, cut))
      slideAside(this.tool, touch.aside, 34 * touch.raised)
      this.holder.visible = !cut
    }

    const height = AXIS + lift
    for (const zone of zones) paintSpace(BED, zone, height, paint)
    // A hair in front of the cut face, or of the plane through the axis.
    if (short.length) paint(sheets(short.map(({ u, from, to }) => [point(u[0], 0.3, height + from[0]), point(u[1], 0.3, height + from[1]), point(u[1], 0.3, height + to[1]), point(u[0], 0.3, height + to[0])])), 'clash')
    if (ends.length) paint(wires(ends.flatMap(({ u, radius }) => loop(BED, u, circle({ center: [0, 0] }, radius), height)), 0.9), 'line')
    if (mark > 0) for (const u of [[a, b], [c, d]] as const) paintSeat(BED, journal / 2, u, mark, paint)
  }

  /** What touches the surface: a straight edge along all of it, or the upper half of a seal around one ring. */
  private edge(radius: number, cut: boolean): Solid {
    const face = (u: readonly [number, number], from: number, to: number) => {
      const g = sheets([[point(u[0], 0.02, AXIS + from), point(u[1], 0.02, AXIS + from), point(u[1], 0.02, AXIS + to), point(u[0], 0.02, AXIS + to)]])
      g.computeVertexNormals()
      return g
    }
    if (this.plan.touch === 'blade') {
      const u = [this.plan.ends[1] - 2, this.plan.ends[2] + 2] as const
      const outline: Vec2[] = cut ? [[0, 0], [0, 17], [-3, 17], [-3, 5]] : [[0, 0], [3, 5], [3, 17], [-3, 17], [-3, 5]]
      return { body: rail(raise(outline, AXIS + radius), u, ALONG, SIDE), ...(cut && { section: face(u, radius, radius + 17) }) }
    }
    const half = (inner: number, outer: number): Vec2[] => {
      const [from, to] = [-Math.PI / 2, cut ? 0 : Math.PI / 2]
      return raise([...arc(outer, from, to), ...arc(inner, from, to).reverse()], AXIS)
    }
    const parts = [[radius, radius + 6, 1.2], [radius + 6, radius + 15, 5]] as const
    const body = mergeGeometries(parts.map(([inner, outer, wide]) => rail(half(inner, outer), [-wide, wide], ALONG, SIDE)))
    return { body, ...(cut && { section: mergeGeometries(parts.map(([inner, outer, wide]) => face([-wide, wide], inner, outer))) }) }
  }

  /** A line along the surface and a dot on the end, so that it can be seen to turn. */
  private drawChalk(lengths: readonly Piece[]): void {
    const key = JSON.stringify(lengths)
    if (key === this.chalked) return
    this.chalked = key
    const [from, to] = [0.92, 1.06]
    const g = sheets(lengths.filter((p) => Math.abs(p.u[0]) < Math.abs(this.plan.ends[1]) + 1 && Math.abs(p.u[1]) < Math.abs(this.plan.ends[2]) + 1 && p.u[1] - p.u[0] > 0).map(({ u, radius, center }) => {
      const on = (end: 0 | 1, angle: number) => point(u[end] + (end ? -4 : 4) * (Math.abs(Math.abs(u[end]) - this.plan.ends[2]) < 6 ? 1 : 0), center[end][0] + (radius[end] + 0.25) * Math.sin(angle), center[end][1] + (radius[end] + 0.25) * Math.cos(angle))
      return [on(0, from), on(1, from), on(1, to), on(0, to)] as const
    }))
    g.computeVertexNormals()
    this.chalk.geometry.dispose()
    this.chalk.geometry = g
  }
}
