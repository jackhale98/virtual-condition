import * as THREE from 'three'
import type { Vec2 } from '../engine'
import type { Kit } from '../parts/machines/kit'
import { makeCrate } from './bench'
import { Indicator } from './indicator'
import { wash } from './ink'
import { KitProps } from './machines/kit-props'
import type { Probe } from './needle'
import { STAND } from './rotor-film'
import type { Against, RotorPlan } from './rotor-shape'
import { Page, type PageNow } from './page'
import { type Paint, PartMesh, type Scenery, slideAside } from './scenery'
import { type Piece, type Ring, turned } from './shaft-shape'
import { type Cut, shaft, sheets, tube, wires } from './solids'
import { type Bed, bearing, circle, loop, type P3, paintSeat, paintSpace, pointOn } from './turning'
import { AWAY, onBench, RIGHT } from './view'

/** Everything here is as drawn. Distances are from the axis, and `u` runs along it from the middle of the shaft. */
export type RotorLook = {
  /** From one end to the other. */
  pieces: readonly Piece[]
  turn: number
  /** How high the axis is. */
  height: number
  aside: number
  tip: number
  stand: { aside: number }
  crate: { aside: number }
  mark: number
  /** What the indicator does, and how high the surface is that it was set on. Its heights are from the axis. */
  probe?: { at: Probe; body: number } | undefined
  /** Left out where nothing is made. `lips` has where each lip touches, by the surface it runs on. */
  machine?: { aside: number; start: number; run: number; fate: Parameters<Kit['moves']>[0]['fate']; lips: Readonly<Record<string, number>> } | undefined
  /** What it prints, if its machine is a printer. */
  page?: PageNow | undefined
  /** The space that a surface has, around the shaft. */
  zones: readonly { rings: readonly Ring[]; joined: boolean }[]
  /** The same on the cut face, and where a surface falls short of it. */
  bands: readonly ({ u: readonly [number, number]; /** Only above the axis, where what it runs against is. */ above?: boolean } & Against)[]
  short: readonly { u: readonly [number, number]; from: readonly [number, number]; to: readonly [number, number] }[]
  /** The limits of an end face, for lengths. */
  ends: readonly { u: number; radius: number }[]
  cut: boolean
  wide: number
  view: number
}

/** The shaft lies square to the usual view, as the machine does. */
export const BED: Bed = { along: RIGHT, side: [-AWAY[0], -AWAY[1]], axis: STAND }
const point = (u: number, side: number, up: number): P3 => pointOn(BED, u, side, up)
/** Where a point on the shaft is on the stage, with its axis this high. */
export const onRotor = (u: number, [side, up]: Vec2, height: number): P3 => point(u, side, height + up)

/** A shaft with any number of lengths: in two open bearings where it is checked, and in the machine that it is for. */
export class RotorScenery implements Scenery<RotorLook> {
  readonly objects: readonly THREE.Object3D[]
  private readonly shaft = new PartMesh('#dbe3e4')
  private readonly bearings = [new PartMesh('#e7be70', 201), new PartMesh('#e7be70', 201)] as const
  private readonly stand = new THREE.Group()
  private readonly crate = makeCrate()
  private readonly indicator = new Indicator({ along: BED.along, side: BED.side, base: STAND, back: 40 })
  private readonly chalk = new THREE.Mesh(new THREE.BufferGeometry(), wash('#fffdf6'))
  private readonly lips: { feature: string; u: number; opening: number; mesh: PartMesh }[]
  private readonly machine: KitProps
  private readonly page: Page | undefined
  private readonly ends: readonly [Vec2, Vec2]
  private readonly journal: number
  private chalked = ''
  room: { width: number; height: number; middle: number; cutMiddle: number }

  constructor(private readonly plan: RotorPlan) {
    const { machine, surfaces, steps } = plan
    const [first, last] = [steps[0], steps.at(-1)]
    if (!first || !last) throw new Error('This shaft has no ends')
    this.ends = [[...first.u], [...last.u]]
    this.journal = first.radius
    this.stand.add(...this.bearings.map((b) => b.group))
    this.chalk.name = 'chalk'
    this.shaft.group.add(this.chalk)
    this.machine = new KitProps(machine)
    this.lips = surfaces.filter((s) => s.touch === 'lip').map(({ feature, u, opening }) => ({ feature, u: (u[0] + u[1]) / 2, opening, mesh: new PartMesh(machine.runsIn?.[feature]?.color ?? '#4b3a33', 204) }))
    this.page = machine.prints && new Page(machine.prints, onBench)
    this.crate.scale.setScalar(1.16)
    this.objects = [this.shaft.group, this.stand, this.crate, this.machine.group, ...this.lips.map((l) => l.mesh.group), ...(this.page ? [this.page.group] : []), this.indicator.group]
    this.room = this.roomFor(0)
  }

  private roomFor(wide: number) {
    const mix = (near: number, far: number) => near + (far - near) * wide
    const { room, holds } = this.plan.machine
    // A page comes out toward the viewer, so there has to be room under the shaft for it.
    if (this.page) return { width: mix(holds.long + 34, room.wide), height: mix(172, 168), middle: mix(18, 22), cutMiddle: mix(36, 46) }
    return { width: mix(holds.long + 34, room.wide), height: mix(150, 124 + room.deep * 0.5), middle: mix(48, 52), cutMiddle: mix(36, 50) }
  }

  /** Lengthwise through its axis. */
  cut({ cut }: RotorLook): Cut | undefined { return cut ? { through: [0, 0], toward: BED.side } : undefined }

  build(look: RotorLook, paint: Paint): void {
    const { pieces, height, aside, tip, cut, probe, zones, bands, short, mark, ends, machine: now } = look
    this.room = this.roomFor(look.wide)
    const kit = this.plan.machine
    const { foot } = kit.holds
    const lift = Math.max(0, height - foot)
    const moves = now && kit.moves({ start: now.start, run: now.run, fate: now.fate, lift })
    const turn = look.turn + (moves?.turn ?? 0)

    // A shaft that is cut open turns behind its cut, so its offsets are turned here instead of all of it.
    const lengths = pieces.map((p) => ({ ...p, center: [turned(p.center[0], cut ? turn : 0), turned(p.center[1], cut ? turn : 0)] as const }))
    this.shaft.update([lengths, cut], () => shaft(lengths, BED.along, BED.side, cut))
    if (!cut) this.drawChalk(lengths)
    this.chalk.visible = !cut
    const { group } = this.shaft
    slideAside(group, aside, height + 7 * tip)
    // From up toward the viewer, the way `turned` counts.
    group.quaternion.setFromAxisAngle(new THREE.Vector3(...BED.along, 0), cut ? 0 : turn)
    if (tip) group.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...BED.side, 0), 0.12 * tip))

    this.ends.forEach(([from, to], i) => { this.bearings[i as 0 | 1].update(cut, () => bearing(BED, this.journal, [from + 1.8, to - 1.8], cut)) })
    slideAside(this.stand, look.stand.aside)
    slideAside(this.crate, look.crate.aside)
    this.indicator.group.visible = false
    if (probe) this.indicator.show(probe.at, probe.body)

    this.machine.group.visible = now !== undefined && now.aside < 1
    if (now && moves && this.machine.group.visible) this.machine.pose({ moves, aside: now.aside, cut: this.cut(look) })
    for (const { feature, u, opening, mesh } of this.lips) {
      const edge = now?.lips[feature]
      mesh.group.visible = false
      if (!now || edge === undefined) continue
      // It comes with what holds it, which is on the shaft before that goes down.
      mesh.update([edge, cut], () => { const { body, section } = tube({ u: [u - 1.3, u + 1.3], radius: opening, bore: Math.min(edge, opening - 0.5), up: [0, 0] }, BED.along, BED.side, cut); return { body, ...(section && { section }) } })
      slideAside(mesh.group, -now.aside, foot + lift)
    }

    // It lies in front of the plane that everything is cut open at.
    this.page?.show(cut ? undefined : look.page)

    for (const zone of zones) paintSpace(BED, zone, height, paint)
    // A hair in front of the cut face, or of the plane through the axis.
    const flat = (u: readonly [number, number], from: readonly [number, number], to: readonly [number, number], out: number) => [point(u[0], out, height + from[0]), point(u[1], out, height + from[1]), point(u[1], out, height + to[1]), point(u[0], out, height + to[0])] as const
    if (bands.length) {
      paint(sheets(bands.flatMap(({ u, inner, edge, above }) => (above ? [1] : [1, -1]).map((way) => flat(u, [way * inner, way * inner], [way * edge, way * edge], 0.25)))))
      paint(wires(bands.flatMap(({ u, inner, edge, above }) => (above ? [1] : [1, -1]).flatMap((way) => [inner, edge].map((r) => [point(u[0], 0.3, height + way * r), point(u[1], 0.3, height + way * r)] as const))), 0.45), 'line')
    }
    if (short.length) paint(sheets(short.map(({ u, from, to }) => flat(u, from, to, 0.4))), 'clash')
    if (ends.length) paint(wires(ends.flatMap(({ u, radius }) => loop(BED, u, circle({ center: [0, 0] }, radius), height)), 0.9), 'line')
    if (mark > 0) for (const u of this.ends) paintSeat(BED, this.journal, u, mark, paint)
  }

  /** A line along every length but the journals, so that it can be seen to turn. */
  private drawChalk(lengths: readonly Piece[]): void {
    const key = JSON.stringify(lengths)
    if (key === this.chalked) return
    this.chalked = key
    const [from, to] = [0.92, 1.04]
    const [[, left], [right]] = this.ends
    const shoulders = new Set(this.plan.steps.flatMap((s) => [...s.u]))
    const g = sheets(lengths.filter(({ u }) => u[0] >= left - 1 && u[1] <= right + 1).map(({ u, radius, center }) => {
      const on = (end: 0 | 1, angle: number) => point(u[end] + (shoulders.has(u[end]) ? (end ? -2.5 : 2.5) : 0), center[end][0] + (radius[end] + 0.2) * Math.sin(angle), center[end][1] + (radius[end] + 0.2) * Math.cos(angle))
      return [on(0, from), on(1, from), on(1, to), on(0, to)] as const
    }))
    g.computeVertexNormals()
    this.chalk.geometry.dispose()
    this.chalk.geometry = g
  }
}
