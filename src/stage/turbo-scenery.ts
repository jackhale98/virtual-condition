import * as THREE from 'three'
import type { Vec2 } from '../engine'
import type { Turn } from '../parts/casing'
import type { Kit } from '../parts/machines/kit'
import { AXIS, type RotorLength, SCALE, type Shown, turboDrawn, type TurboDrawn, type TurboFit, wheelsOf } from '../parts/turbo'
import { makeCrate } from './bench'
import { blades, cased, joined } from './casing'
import { Indicator } from './indicator'
import { wash } from './ink'
import { KitProps } from './machines/kit-props'
import type { Probe } from './needle'
import { type Paint, PartMesh, type Scenery, slideAside } from './scenery'
import { type Ring, turned } from './shaft-shape'
import { type Cut, rail, rod, sheets, wires } from './solids'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { type Bed, bearing, circle, loop, type P3, paintSpace, pointOn, raise } from './turning'
import { AWAY, RIGHT } from './view'

/** What is off is given as drawn, across the axis: toward the viewer, and up. */
export type RotorNow = {
  at: Vec2
  turn: number
  /** The size of the wheel in mm, and how far it is off the axis of the shaft while that has not turned. */
  size: number
  offset: Vec2
  /** How far the turbine with the shaft, and the wheel with its nut, still are from their places along the axis. */
  hot: number
  cold: number
  skin?: number
  /** Only the player's wheel, without the rest of the rotor. */
  single?: boolean
}
export type CasingNow = { at: Vec2; made: Shown; from: number; skin?: number }

export type TurboLook = {
  /** How much larger than they are errors are drawn. Where the parts are `apart`, there is no gap to draw. */
  by: number
  apart: boolean
  /** How high the axis is, and whether the rotor lies in two open bearings there. */
  axis: number
  bearings: boolean
  rotor?: RotorNow | undefined
  housing?: CasingNow | undefined
  cover?: CasingNow | undefined
  /** All of these moved together. */
  moved: { aside: number; lift: number; tip: number }
  probe?: { at: Probe; body: number } | undefined
  /** The rest of the machine. With `bare` only what the housing stands on is there. */
  machine?: ({ aside: number } & Parameters<Kit['moves']>[0] & { bare?: boolean }) | undefined
  crate: { aside: number }
  /** Whether the housings are cut open, or the rotor too. */
  cut: 'whole' | 'open' | 'section'
  view: number
  shows: 'turbo' | 'rotor' | 'part'
  /** The space for the wheel, and where the axis of something round has to be. */
  rings?: { rings: readonly Ring[]; joined: boolean } | undefined
  zones: readonly { at: Vec2; radius: number; u: Vec2 }[]
  /** Axes, each from one place along the bench to another. The first is the one that the zone is for. */
  axes: readonly { at: Vec2; u: Vec2 }[]
  /** Where the tips of the blades have to end on the cut face: how far from the axis of the throat, and which part of that they miss. */
  band?: { at: Vec2; u: Vec2; inner: number; outer: number; tips: Vec2; clash: number } | undefined
}

export const COLORS = { rotor: '#dbe3e4', hot: '#b7a99a', shaft: '#c3cbc9', nut: '#e58a2c', housing: '#e7be70', cover: '#b9cfd3', bushing: '#c98a4b' } as const
/** The axis runs square to the usual view, as it does in the machine. */
export const BED: Bed = { along: RIGHT, side: [-AWAY[0], -AWAY[1]], axis: 0 }
/** Where a place on the turbocharger is on the stage: along the axis, across it, and how high the axis is. */
export const onTurbo = (u: number, [side, up]: Vec2, axis: number): P3 => pointOn(BED, u, side, axis + up)

const ends = ({ u, r }: RotorLength): Turn[] => [{ u: u[0], r: r[0] }, { u: u[1], r: r[1] }]
const onAxis = (outside: readonly Turn[]): Turn[] => [outside.at(0), outside.at(-1)].flatMap((p) => (p ? [{ u: p.u, r: 0 }] : []))

/** One wheel: what is in the middle of it, with its disc, and the lines from the narrow end of its blades to the wide one. */
function bladed(list: readonly RotorLength[], small: number) {
  const disc = list.find((l) => !l.blades)
  const own = list.filter((l) => l.blades)
  if (!disc || !own.length) throw new Error('A wheel needs blades and a disc')
  const right = (own[0]?.u[0] ?? 0) >= disc.u[1] - 1e-6
  const line = own.flatMap(ends).filter((p, i, all) => i === 0 || Math.abs(p.u - (all[i - 1]?.u ?? 0)) > 1e-6)
  const tip = right ? line.toReversed() : line
  const [narrow, wide] = [tip.at(0), tip.at(-1)] as [Turn, Turn]
  const hub = Array.from({ length: 13 }, (_, i): Turn => { const a = (i / 12) * (Math.PI / 2); return { u: narrow.u + (wide.u - narrow.u) * Math.sin(a), r: small + (wide.r - 0.6 - small) * (1 - Math.cos(a)) } })
  const across = right ? hub.toReversed() : hub
  return { tip, hub, core: right ? [...ends(disc), ...across] : [...across, ...ends(disc)], envelope: { outside: line, inside: across } }
}
const plain = (line: readonly Turn[]) => line.map(({ u, r }): Vec2 => [u, r])

type Wheel = { group: THREE.Group; core: PartMesh; vanes: PartMesh; swept: PartMesh }

/** The rotor, the center housing and the cover of a turbocharger: each by itself, or put together in their machine. */
export class TurboScenery implements Scenery<TurboLook> {
  readonly objects: readonly THREE.Object3D[]
  room = { width: 236, height: 214, middle: 82, cutMiddle: 90 }
  private readonly together = new THREE.Group()
  private readonly rotor = new THREE.Group()
  private readonly hot = wheel(COLORS.hot, 202, 206)
  private readonly cold = wheel(COLORS.rotor, 200, 204)
  private readonly shaft = new PartMesh(COLORS.shaft, 201)
  private readonly nut = new PartMesh(COLORS.nut, 203)
  private readonly housing = new PartMesh(COLORS.housing, 201)
  private readonly cover = new PartMesh(COLORS.cover, 202)
  private readonly bushings = new PartMesh(COLORS.bushing, 206)
  private readonly blocks = [new PartMesh('#e7be70', 201), new PartMesh('#e7be70', 201)] as const
  private readonly lines = new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16'))
  private readonly crate = makeCrate()
  private readonly props: KitProps | undefined
  private indicator: { axis: number; it: Indicator } | undefined
  private readonly dial = new THREE.Group()
  private drawn: { key: string; it: TurboDrawn } | undefined

  constructor(readonly fit: TurboFit, private readonly kit?: Kit) {
    this.hot.group.add(this.shaft.group)
    this.cold.group.add(this.nut.group)
    this.rotor.add(this.hot.group, this.cold.group)
    this.together.add(this.rotor, this.housing.group, this.cover.group, this.bushings.group)
    this.props = kit && new KitProps(kit)
    this.crate.scale.setScalar(1.3)
    this.objects = [this.together, ...this.blocks.map((b) => b.group), this.lines, this.crate, this.dial, ...(this.props ? [this.props.group] : [])]
  }

  private as({ by, apart }: Pick<TurboLook, 'by' | 'apart'>): TurboDrawn {
    const key = `${by} ${String(apart)}`
    if (this.drawn?.key !== key) this.drawn = { key, it: turboDrawn(this.fit, by, apart) }
    return this.drawn.it
  }

  cut({ cut }: TurboLook): Cut | undefined { return cut === 'whole' ? undefined : { through: [0, 0], toward: BED.side } }

  build(look: TurboLook, paint: Paint): void {
    const { rotor, housing, cover, axis, moved, machine, crate, shows } = look
    const drawn = this.as(look)
    const open = look.cut !== 'whole'
    this.room = shows === 'turbo' ? { width: 232, height: 214, middle: 82, cutMiddle: AXIS - 6 } : shows === 'rotor' ? { width: 176, height: 150, middle: 50, cutMiddle: 56 } : { width: 168, height: 170, middle: 74, cutMiddle: axis - 8 }

    slideAside(this.together, moved.aside, axis + moved.lift)
    this.together.quaternion.setFromAxisAngle(new THREE.Vector3(...BED.side, 0), 0.16 * moved.tip)
    this.rotor.visible = rotor !== undefined
    if (rotor) this.buildRotor(rotor, drawn, look.cut === 'section')
    for (const [mesh, now, which, back] of [[this.housing, housing, 'housing', 0.04], [this.cover, cover, 'cover', 0.06]] as const) {
      mesh.group.visible = now !== undefined
      if (!now) continue
      mesh.update([look.by, look.apart, now.made, now.skin, open], () => cased(drawn.casing(which, now.made, now.skin), BED, open, back))
      place(mesh.group, now.from, look.cut === 'section' ? [0, now.at[1]] : now.at)
    }
    this.buildBushings(look, drawn, open)

    const journals = drawn.lengths().filter((l) => l.feature && l.feature !== this.fit.wheel.id)
    journals.forEach((l, i) => {
      const block = this.blocks[i as 0 | 1]
      block.group.visible = look.bearings
      if (look.bearings) block.update([axis], () => bearing({ ...BED, axis }, l.r[0], [l.u[0] + 0.8, l.u[1] - 0.8], false))
    })
    slideAside(this.crate, crate.aside)
    if (look.probe) this.dialAt(axis).show(look.probe.at, look.probe.body)
    this.dial.visible = look.probe !== undefined

    if (this.props && this.kit) {
      this.props.group.visible = machine !== undefined && Math.abs(machine.aside) < 1
      if (machine && this.props.group.visible) {
        const moves = this.kit.moves(machine)
        const groups = { ...moves.groups }
        const names = new Set([...this.kit.pieces, ...(this.kit.cased ?? []), ...(this.kit.flats ?? [])].map((p) => p.moves))
        if (machine.bare) for (const name of names) if (name !== 'stand') groups[name] = { gone: true }
        // The clamp for the cover hangs on that until both are there.
        if (!machine.bare) groups['band'] = { shift: [cover?.from ?? 0, 0, 0], gone: cover === undefined }
        this.props.pose({ moves: { ...moves, groups }, aside: machine.aside, cut: this.cut(look) })
      }
    }
    this.drawZones(look, paint)
  }

  private buildRotor(now: RotorNow, drawn: TurboDrawn, cut: boolean): void {
    const { hot, cold, shaft, nut } = wheelsOf(drawn.lengths(now.size, now.skin))
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...BED.along, 0), cut ? 0 : now.turn)
    place(this.rotor, 0, cut ? [0, now.at[1]] : now.at)
    this.rotor.quaternion.copy(turn)
    place(this.hot.group, now.hot, [0, 0])
    this.hot.group.visible = !now.single
    // What is cut open turns behind its cut, which stays where it is. So only what is off goes up and down there.
    place(this.cold.group, now.cold, cut ? [0, wheelAt(now.offset, now.turn)[1]] : now.offset)
    const key = [now.size, now.skin, drawn.by, cut]
    const body = (outside: readonly Turn[], back: number, inside = onAxis(outside)) => cased({ outside, inside }, BED, cut, back)
    for (const [mesh, list, small, count, sweep] of [[this.hot, hot, 7, 11, [-0.75, 0.1]], [this.cold, cold, (nut[0]?.r[0] ?? 6) + 1.2, 12, [0.95, -0.55]]] as const) {
      const it = bladed(list, small)
      mesh.core.update([key, 'core'], () => body(it.core, 0))
      mesh.swept.update([key, 'swept'], () => (cut ? body(it.envelope.outside, 0.02, it.envelope.inside) : undefined))
      mesh.vanes.update([key, 'vanes'], () => (cut ? undefined : joined([blades({ hub: plain(it.hub), tip: plain(it.tip), count, sweep, thick: 1.5 }, BED)])))
    }
    this.shaft.update([key, 'shaft'], () => body(shaft.flatMap(ends), 0.01))
    this.nut.update([key, 'nut'], () => body(nut.flatMap(ends), 0.01))
  }

  /** Two rings of bronze that float on the oil between the shaft and the housing. */
  private buildBushings({ rotor, housing, moved }: TurboLook, drawn: TurboDrawn, open: boolean): void {
    this.bushings.group.visible = rotor !== undefined && housing !== undefined && rotor.hot === 0 && moved.tip === 0
    if (!this.bushings.group.visible || !rotor || !housing) return
    const { bore } = this.fit
    const at = housing.made[bore.id]
    const outer = drawn.bore(at?.size ?? bore.size.min) - 0.75
    this.bushings.update([drawn.by, outer, open], () => {
      const rings = drawn.lengths().filter((l) => l.feature && l.feature !== this.fit.wheel.id).map(({ u: [a, b], r }) => {
        const [u0, u1] = [a + 0.8, b - 0.8]
        return cased({ outside: [{ u: u0, r: outer }, { u: u1, r: outer }], inside: [{ u: u0, r: r[0] + 0.5 }, { u: u1, r: r[0] + 0.5 }] }, BED, open, 0.03)
      })
      const sections = rings.flatMap((r) => (r.section ? [r.section] : []))
      return { body: mergeGeometries(rings.map((r) => r.body)), ...(sections.length && { section: mergeGeometries(sections) }) }
    })
    const [x, y] = at?.off ?? [0, 0]
    place(this.bushings.group, 0, [housing.at[0] + drawn.by * x, housing.at[1] + drawn.by * y])
  }

  /** Its stand is as high as the axis, so there is one for each height. */
  private dialAt(axis: number): Indicator {
    if (this.indicator?.axis !== axis) {
      this.dial.clear()
      this.indicator = { axis, it: new Indicator({ along: BED.along, side: BED.side, base: axis, back: 52 }) }
      this.dial.add(this.indicator.it.group)
    }
    return this.indicator.it
  }

  private drawZones({ axis, rings, zones, axes, band }: TurboLook, paint: Paint): void {
    const { along, side } = BED
    if (rings) paintSpace(BED, rings, axis, paint)
    for (const { at, radius, u } of zones) {
      const outline = circle({ center: at }, Math.max(0.3, radius))
      paint(rail(raise(outline, axis), u, along, side))
      paint(wires(u.flatMap((x) => loop(BED, x, outline, axis)), 0.45), 'line')
    }
    this.lines.visible = axes.length > 0
    if (axes.length) {
      this.lines.geometry.dispose()
      this.lines.geometry = mergeGeometries(axes.flatMap(({ at, u: [a, b] }, i) => dashes(a, b).map(([from, to]) => rod(onTurbo(from, at, axis), onTurbo(to, at, axis), i ? 0.24 : 0.36))))
    }
    if (!band) return
    const { at: [, up], u, inner, outer, tips, clash } = band
    const flat = (from: number, to: number, out: number) => [onTurbo(u[0], [out, from], axis), onTurbo(u[1], [out, from], axis), onTurbo(u[1], [out, to], axis), onTurbo(u[0], [out, to], axis)] as const
    const both = ([1, -1] as const).map((way) => ({ way, inner: up + way * inner, outer: up + way * outer, tip: tips[way > 0 ? 1 : 0] }))
    paint(sheets(both.map((b) => flat(b.inner, b.outer, 0.2))))
    paint(wires(both.flatMap((b) => [b.inner, b.outer].map((z) => [onTurbo(u[0], [0.25, z], axis), onTurbo(u[1], [0.25, z], axis)] as const)), 0.5), 'line')
    if (clash < 0.05) return
    // The tips are past the outer line, or do not come as far as the inner one.
    const wrong = both.flatMap(({ way, inner: near, outer: far, tip }) => (way * (tip - far) > 1e-3 ? [flat(far, tip, 0.35)] : way * (near - tip) > 1e-3 ? [flat(tip, near, 0.35)] : []))
    if (wrong.length) paint(sheets(wrong), 'clash')
  }
}

function wheel(color: string, hatch: number, other: number): Wheel {
  const [group, core, vanes, swept] = [new THREE.Group(), new PartMesh(color, hatch), new PartMesh(color, hatch), new PartMesh(color, other)]
  group.add(core.group, vanes.group, swept.group)
  return { group, core, vanes, swept }
}

/** Where something that is off the axis of the rotor is after a turn, across that and up as everything here is. */
export const wheelAt = ([side, up]: Vec2, turn: number): Vec2 => turned([up, side], turn)

/** `at` is how far off the axis it is, across that and up, and `u` how far along it. */
function place(group: THREE.Object3D, u: number, at: Vec2): void { group.position.set(...onTurbo(u, at, 0)) }

/** Long and short pieces of a center line between two places. */
function dashes(from: number, to: number): Vec2[] {
  const list: Vec2[] = []
  for (let u = from; u < to; u += 15) list.push([u, Math.min(to, u + 9)], [Math.min(to - 0.1, u + 11.2), Math.min(to, u + 12.8)])
  return list.filter(([a, b]) => b - a > 0.3)
}
export const lengthwise = (long: number) => SCALE * long
