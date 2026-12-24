import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import { wash } from './ink'
import { HOME, type Paint, PartMesh, RIGHT, type Scenery, slideAside } from './scenery'
import { SHAFT_HEIGHTS } from './shaft-film'
import { type Piece, type Ring, type ShaftPlan, turned } from './shaft-shape'
import { type Cut, rail, shaft, sheets, type Solid, wires } from './solids'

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
  /** `tip` is how high the point of the indicator is, and `lift` how far the dial is above where it stands to measure. The needle is an angle, 0 where it points straight up. */
  probe?: { u: number; tip: number; lift: number; aside: number; needle: number; allowed: boolean } | undefined
  touch?: { edge: number; raised: number; aside: number } | undefined
  /** Where the surface must stay: rings of their own, or one sleeve when they are joined. */
  zones: readonly { rings: readonly Ring[]; joined: boolean }[]
  /** Where the surface falls short, in the upright plane through the axis: how far along, and between which heights. */
  short: readonly { u: readonly [number, number]; from: readonly [number, number]; to: readonly [number, number] }[]
  /** The limits of an end face, for lengths. */
  ends: readonly { u: number; radius: number }[]
  cut: boolean
}

type P3 = [number, number, number]
const { axis: AXIS } = SHAFT_HEIGHTS
/** Turned a little toward the viewer, so that one end can be seen. */
const TURN = 0.3
const ALONG: Vec2 = [RIGHT[0] * Math.cos(TURN) - RIGHT[1] * Math.sin(TURN), RIGHT[0] * Math.sin(TURN) + RIGHT[1] * Math.cos(TURN)]
/** Across the shaft, toward the viewer. */
const SIDE: Vec2 = [ALONG[1], -ALONG[0]]
const point = (u: number, side: number, up: number): P3 => [ALONG[0] * u + SIDE[0] * side, ALONG[1] * u + SIDE[1] * side, up]
/** Where a point on the shaft is on the stage once it sits in its bearings. */
export const onShaft = (u: number, [side, up]: Vec2, lift = 0): P3 => point(u, side, AXIS + lift + up)
/** The two ways across the shaft that show at its outline in the usual view. */
const OUTLINE: Vec2 = (() => {
  const facing = Math.cos(HOME.azimuth) * SIDE[0] + Math.sin(HOME.azimuth) * SIDE[1]
  const [a, b] = [-Math.sin(HOME.elevation), facing * Math.cos(HOME.elevation)]
  const d = Math.hypot(a, b)
  return [a / d, b / d]
})()

const arc = (radius: number, from: number, to: number, steps = 40): Vec2[] =>
  Array.from({ length: steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps; return [radius * Math.sin(a), radius * Math.cos(a)] })
const circle = ({ center: [x, y] }: Pick<Ring, 'center'>, radius: number): Vec2[] => arc(radius, 0, 2 * Math.PI, 60).slice(0, -1).map(([s, z]) => [s + x, z + y])
const raise = (points: readonly Vec2[], by: number): Vec2[] => points.map(([s, z]) => [s, z + by])

/** One bearing, open at the top. Its seat is as wide as the journal is drawn. */
function bearing(journal: number, u: readonly [number, number], cut: boolean): Solid {
  const seat = raise(arc(journal, Math.PI / 2, cut ? Math.PI : (3 * Math.PI) / 2).map(([s, z]): Vec2 => [-s, z]), AXIS)
  const wall = journal + 6
  const outline: Vec2[] = cut
    ? [[0, 0], ...[...seat].reverse(), [-wall, AXIS], [-wall, 11], [-wall - 7, 7], [-wall - 7, 0]]
    : [[wall + 7, 0], [wall + 7, 7], [wall, 11], [wall, AXIS], ...[...seat].reverse(), [-wall, AXIS], [-wall, 11], [-wall - 7, 7], [-wall - 7, 0]]
  const face = cut ? sheets([[point(u[0], 0.02, 0), point(u[1], 0.02, 0), point(u[1], 0.02, AXIS - journal), point(u[0], 0.02, AXIS - journal)]]) : undefined
  face?.computeVertexNormals()
  return { body: rail(outline, u, ALONG, SIDE), ...(face && { section: face }) }
}

/** The dial indicator. Its point moves up and down in its stem while the rest stands still. */
class Indicator {
  readonly group = new THREE.Group()
  private readonly head = new THREE.Group()
  private readonly stem: THREE.Mesh
  private readonly arm: THREE.Mesh
  private readonly needle: THREE.Mesh
  private readonly arc: THREE.Mesh

  constructor() {
    const mesh = (g: THREE.BufferGeometry, color: string, soft = false) => {
      const m = new THREE.Mesh(g, wash(color, soft ? { finish: 'soft' } : {}))
      m.castShadow = m.receiveShadow = !soft
      return m
    }
    const flat = (g: THREE.BufferGeometry, forward: number) => g.rotateX(Math.PI / 2).translate(0, -forward, 0)
    const [back, height] = [38, 30]
    this.head.add(
      mesh(new THREE.CylinderGeometry(13, 13, 7, 48), '#a7b094'),
      mesh(flat(new THREE.CircleGeometry(11, 48), 3.7), '#fffdf6', true),
      mesh(new THREE.CylinderGeometry(2.2, 2.2, 9, 20).rotateX(Math.PI / 2).translate(0, 0, -16.5), '#a7b094'),
    )
    this.arc = mesh(flat(new THREE.RingGeometry(7.6, 10.2, 32, 1, Math.PI / 6, (2 * Math.PI) / 3), 3.85), '#9fb2ea', true)
    this.needle = mesh(flat(new THREE.ShapeGeometry(new THREE.Shape([[-0.8, -3], [0.8, -3], [0.25, 9.6], [-0.25, 9.6]].map(([x, y]) => new THREE.Vector2(x, y)))), 4.1), '#2b1e16', true)
    this.head.add(this.arc, this.needle)
    this.stem = mesh(mergeGeometries([new THREE.CylinderGeometry(1.1, 1.1, 24, 16).rotateX(Math.PI / 2).translate(0, 0, 14), new THREE.SphereGeometry(1.7, 20, 12).translate(0, 0, 1.7)]), '#dbe3e4')
    this.stem.name = 'point'
    // The dial faces the usual view. Its stand is behind the shaft.
    this.head.rotation.z = HOME.azimuth + Math.PI / 2
    this.head.position.z = height
    const [dx, dy] = [-SIDE[0] * back, -SIDE[1] * back]
    const post = mesh(new THREE.CylinderGeometry(2, 2, AXIS + 62, 20).rotateX(Math.PI / 2).translate(dx, dy, (AXIS + 62) / 2), '#a7b094')
    const foot = mesh(rail([[-back - 11, 0], [-back + 11, 0], [-back + 11, 9], [-back - 11, 9]], [-13, 13], ALONG, SIDE), '#c2452f')
    this.arm = mesh(new THREE.CylinderGeometry(1.7, 1.7, back, 16).rotateZ(Math.atan2(SIDE[1], SIDE[0]) - Math.PI / 2).translate(dx / 2, dy / 2, 0), '#a7b094')
    this.group.add(this.head, this.stem, this.arm, post, foot)
  }

  /** `body` is how high the dial stands, which does not change while its point moves. */
  show({ u, tip, lift, aside, needle, allowed }: NonNullable<ShaftLook['probe']>, body: number): void {
    slideAside(this.group, aside, 0, [ALONG[0] * u, ALONG[1] * u])
    const height = AXIS + body + 27 + lift
    this.head.position.z = height
    this.arm.position.z = height
    this.stem.position.z = AXIS + tip
    this.needle.rotation.y = needle
    this.arc.visible = allowed
  }
}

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
  private readonly indicator = new Indicator()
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
      this.bearings[i as 0 | 1].update(cut, () => bearing(journal / 2, [(from as number) + 1.8, (to as number) - 1.8], cut))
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
    for (const zone of zones) this.paintZone(zone, height, paint)
    // A hair in front of the cut face, or of the plane through the axis.
    if (short.length) paint(sheets(short.map(({ u, from, to }) => [point(u[0], 0.3, height + from[0]), point(u[1], 0.3, height + from[1]), point(u[1], 0.3, height + to[1]), point(u[0], 0.3, height + to[0])])), 'clash')
    if (ends.length) paint(wires(ends.flatMap(({ u, radius }) => loop(u, circle({ center: [0, 0] }, radius), height)), 0.9), 'line')
    if (mark > 0) {
      const wide = journal / 2 + 1.5 * mark
      const half = (r: number) => arc(r, Math.PI / 2, (3 * Math.PI) / 2)
      for (const [from, to] of [[a, b], [c, d]]) paint(rail(raise([...half(wide), ...half(journal / 2 - 0.4).reverse()], AXIS), [(from as number) + 1.2, (to as number) - 1.2], ALONG, SIDE))
    }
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

  private paintZone({ rings, joined }: ShaftLook['zones'][number], height: number, paint: Paint): void {
    for (const ring of rings) {
      const wide = joined ? 0.25 : 0.9
      paint(rail(raise(circle(ring, ring.outer), height), [ring.u - wide, ring.u + wide], ALONG, SIDE, raise(circle(ring, ring.inner), height)))
      if (joined) paint(wires(loop(ring.u, circle(ring, ring.outer), height), 0.5), 'line')
    }
    if (!joined) return
    const across = ({ center: [s, z] }: Ring, radius: number): Vec2 => [s + radius * OUTLINE[0], z + radius * OUTLINE[1]]
    const pairs = rings.slice(1).map((b, i) => [rings[i] as Ring, b] as const)
    const at = (r: Ring, radius: number): P3 => { const [s, z] = across(r, radius); return point(r.u, s, height + z) }
    paint(sheets(pairs.flatMap(([p, q]) => [1, -1].map((way) => [at(p, way * p.inner), at(q, way * q.inner), at(q, way * q.outer), at(p, way * p.outer)] as const))))
    paint(wires(pairs.flatMap(([p, q]) => [1, -1].flatMap((way) => [[at(p, way * p.outer), at(q, way * q.outer)], [at(p, way * p.inner), at(q, way * q.inner)]] as const)), 0.5), 'line')
  }
}

const loop = (u: number, points: readonly Vec2[], height: number) =>
  points.map((p, i) => { const q = points[(i + 1) % points.length] as Vec2; return [point(u, p[0], height + p[1]), point(u, q[0], height + q[1])] as const })
