import * as THREE from 'three'
import type { Vec2 } from '../engine'
import type { Kit } from '../parts/machines/kit'
import { makeCrate } from './bench'
import { bent, edgeOf, flexible, lying, type Pieces } from './faced-shape'
import { KitProps } from './machines/kit-props'
import { type Paint, paintShell, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import type { SlabLook } from './slab-scenery'
import { SLAB, type SlabBody, slabFloor } from './slab-shape'
import { type Cut, curvedPlate, type Height, rim, sheets, type Solid, wires } from './solids'
import { RIGHT } from './view'

const [METAL, BRASS] = ['#dbe3e4', '#e7be70']
/** How far a zone is carried on past the edge of the part. */
const PAST = 3
const ACROSS = new THREE.Vector3(RIGHT[0], RIGHT[1], 0)

type P3 = [number, number, number]
type Span = readonly [low: Height, high: Height, kind: 'zone' | 'clash']

/**
 * A part made from pieces that shows its seating face, because that is what the player controls. It lies on its
 * back, turns over, and goes on its machine. Without one, something flat comes down on it.
 */
export class FacedScenery implements Scenery<SlabLook> {
  readonly room: { width: number; height: number; middle: number; cutMiddle: number }
  readonly objects: readonly THREE.Object3D[]
  private readonly part: PartMesh
  private readonly mate = new PartMesh(BRASS, 201)
  private readonly crate = makeCrate()
  private readonly machine: KitProps | undefined
  /** The part before it is bent, whole and cut open. That is slow to make, and bending it is quick. */
  private readonly flat = new Map<string, Solid>()
  private readonly edges: { on: Vec2[]; out: Vec2[]; beside: Vec2[] }

  constructor(private readonly body: SlabBody, private readonly pieces: Pieces, alone = false, private readonly kit?: Kit) {
    const { radius, thickness } = body
    this.part = new PartMesh(body.color ?? METAL)
    this.machine = kit && new KitProps(kit)
    this.edges = { on: edgeOf(pieces), out: edgeOf(pieces, PAST), beside: edgeOf(pieces, 0.35) }
    this.crate.scale.setScalar((radius + 8) / 76)
    this.objects = [this.part.group, this.mate.group, this.crate, ...(this.machine ? [this.machine.group] : [])]
    const deep = pieces.size[1]
    const tall = kit ? kit.holds.foot + kit.holds.waits + thickness : thickness + SLAB.above + SLAB.housing
    this.room = alone ? { width: 2.3 * radius, height: 0.9 * thickness + 0.47 * deep + 24, middle: thickness / 2, cutMiddle: thickness }
      : kit ? { width: kit.room.wide, height: 0.88 * tall + kit.room.deep, middle: tall / 2, cutMiddle: kit.holds.foot + 8 }
      : { width: 2 * radius + 48, height: 0.88 * tall + 0.47 * deep + 12, middle: tall / 2, cutMiddle: thickness + 5 }
  }

  cut({ pose }: SlabLook): Cut | undefined { return pose.cut ? { through: [0, 0], toward: towardViewer(RIGHT) } : undefined }

  build(look: SlabLook, paint: Paint): void {
    const { pose, shape, sides, alone, zone, limits, allowed } = look
    const { thickness, radius } = this.body
    const { state, lift, aside, tip, flip } = pose.part
    const cut = this.cut(look)
    const { top, bottom, high } = shape.faces(state)
    const base = slabFloor(this.body) + lift
    const over = flip > 0.5
    /** The cut on the part itself, which has turned over along with it. */
    const own = cut && (over ? { ...cut, toward: [-cut.toward[0], -cut.toward[1]] as Vec2 } : cut)
    this.part.update([sides, sides ? 0 : [state, shape.factor], own], () => {
      if (sides) return lying(this.pieces, thickness, own, sides.outlines)
      return bent(this.straight(own), (u, z) => { const [a, r] = [u / radius, Math.abs(u / radius)]; const low = bottom(a, r); return low + ((top(a, r) - low) * z) / thickness })
    })

    // It turns over about a line across the view, halfway up.
    const turn = new THREE.Quaternion().setFromAxisAngle(ACROSS, Math.PI * flip)
    const middle = new THREE.Vector3(0, 0, high / 2)
    const off = middle.clone().sub(middle.clone().applyQuaternion(turn))
    slideAside(this.part.group, aside, base + 3 * tip + off.z, [off.x, off.y])
    this.part.group.quaternion.copy(turn).premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08 * tip, 0.05 * tip, 0.16 * tip)))

    if (this.kit && this.machine) {
      const back = (u: number) => base + (over ? high - bottom(u / radius, Math.abs(u / radius)) : high)
      const moves = this.kit.moves({ start: pose.start, run: pose.run, fate: pose.fate, over: back, drawn: shape.height })
      this.machine.pose({ moves, aside: Math.abs(pose.mate.aside), cut })
      if (alone) this.machine.group.visible = false
    } else this.mate.update(cut, () => curvedPlate(this.edges.on, 0, SLAB.housing, { cut }))
    slideAside(this.mate.group, pose.mate.aside, base + high + pose.mate.lift)
    this.mate.group.visible &&= !alone && !this.kit
    slideAside(this.crate, pose.crate.aside)

    if (Math.abs(aside) > 0.02 || tip > 0.02 || (flip > 0.02 && flip < 0.98)) return
    /** How high something is on the bench that is this high on the part while it lies on its back. */
    const at = (z: number) => base + (over ? high - z : z)
    if (zone) this.paintLayer(zone, at, cut, paint)
    for (const z of limits) this.paintRim(() => z, this.edges.out, at, paint)
    if (allowed) this.paintRoom([[(u, r) => Math.max(allowed.low(u, r), top(u, r)), allowed.high, 'zone'], ...(pose.clash > 0.5 ? [[top, allowed.low, 'clash'] as const] : [])], at, cut, paint)
    if (!sides) return
    for (const { shell, from, to } of sides.zones) paintShell(shell, base + thickness - to, to - from, paint)
  }

  private straight(cut: Cut | undefined): Solid {
    const key = cut ? cut.toward.map((n) => n.toFixed(3)).join() : ''
    const made = this.flat.get(key) ?? flexible(this.pieces, this.body.thickness, cut)
    this.flat.set(key, made)
    return made
  }

  private lift(points: readonly Vec2[], height: Height, at: (z: number) => number): P3[] {
    return points.map(([x, y]) => { const u = (x * RIGHT[0] + y * RIGHT[1]) / this.body.radius; return [x, y, at(height(u, Math.abs(u)))] })
  }

  private paintRim(height: Height, points: readonly Vec2[], at: (z: number) => number, paint: Paint): void {
    const line = this.lift(points, height, at)
    paint(wires(line.map((p, i) => [p, line[(i + 1) % line.length] as P3] as const), 0.6), 'line')
  }

  /** The room between two planes. Only what stands out round the part is painted, so that the face itself stays easy to see. */
  private paintLayer({ low, high }: { low: Height; high: Height }, at: (z: number) => number, cut: Cut | undefined, paint: Paint): void {
    const { on, out } = this.edges
    if (!cut) {
      const [under, over, inner] = [this.lift(out, low, at), this.lift(out, high, at), this.lift(on, high, at)]
      const next = (list: P3[], i: number) => list[(i + 1) % list.length] as P3
      paint(sheets(under.flatMap((a, i) => [[a, next(under, i), next(over, i), over[i] as P3] as const, [over[i] as P3, next(over, i), next(inner, i), inner[i] as P3] as const])))
    }
    for (const plane of [low, high]) this.paintRim(plane, out, at, paint)
  }

  /** The gap that is allowed, and where there is more of it: all round the outside, or across the cut. */
  private paintRoom(spans: readonly Span[], at: (z: number) => number, cut: Cut | undefined, paint: Paint): void {
    const { radius } = this.body
    const before = cut && ([cut.toward[0] * 0.4, cut.toward[1] * 0.4] as const)
    const line = before ? Array.from({ length: 73 }, (_, i): Vec2 => { const u = (i / 36 - 1) * radius; return [RIGHT[0] * u + before[0], RIGHT[1] * u + before[1]] }) : this.edges.beside
    for (const [low, high, kind] of spans) {
      // Heights on the part first, since the room there can be nothing at all.
      const open = (p: Vec2) => { const u = (p[0] * RIGHT[0] + p[1] * RIGHT[1]) / radius; return Math.max(0, high(u, Math.abs(u)) - low(u, Math.abs(u))) }
      const [from, to] = [this.lift(line, low, at), this.lift(line, (u, r) => Math.max(low(u, r), high(u, r)), at)]
      const quads = line.flatMap((p, i) => {
        const n = (i + 1) % line.length
        if ((cut && !n) || open(p) + open(line[n] as Vec2) < 1e-3) return []
        return [[from[i] as P3, from[n] as P3, to[n] as P3, to[i] as P3] as const]
      })
      if (quads.length) paint(sheets(quads), kind)
      if (kind === 'zone' && !cut) paint(wires(rim(line, at(high(0, 0)), true), 0.5), 'line')
    }
  }
}
