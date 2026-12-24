import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { circle } from '../parts/machines/kit'
import { makeCrate } from './bench'
import { KitProps, lyingSolid } from './machines/kit-props'
import { perched, type RowPose } from './row-film'
import { CELLS, type RowPlan, type RowShape } from './row-shape'
import { type Paint, PartMesh, type Scenery, slideAside, towardViewer } from './scenery'
import { type Cut, curvedPlate, rim, sheets, slab, wires } from './solids'
import { onBench, RIGHT } from './view'

export type RowLook = { pose: RowPose; shape: RowShape }

const [PLATE, PIN] = ['#dbe3e4', '#a3aca8']
const CRATE = 5

/** Where a place in the machine's own picture is on the bench. */
export const onRow = (u: number, v: number, z: number): [number, number, number] => [...onBench([u, v]), z]

class Piece {
  readonly group = new THREE.Group()
  private readonly meshes: PartMesh[]

  constructor(private readonly plan: RowPlan, i: number) {
    this.meshes = plan.cell.pieces.map((p) => new PartMesh(p.color ?? (i % 2 ? CELLS[1] : CELLS[0]), 200 + (i % 2)))
    this.group.add(...this.meshes.map((m) => m.group))
  }

  /** `at` is its bottom left corner. It leans to the left about that. */
  put(thick: number, [u, z]: Vec2, lean: number, cut: Cut | undefined): void {
    const { scale, cell: { pieces } } = this.plan
    this.meshes.forEach((mesh, i) => {
      const piece = pieces[i]
      if (!piece) return
      // Whatever is on top is as thick as it is, so that only the part itself changes.
      mesh.update([thick, cut !== undefined], () => lyingSolid({ moves: '', color: '', u: [piece.along[0] * thick, piece.along[1] * thick], section: piece.section.map(([v, up]): Vec2 => [scale * v, scale * up]) }, onBench, cut && 0.01))
    })
    this.group.position.set(...onRow(u, 0, z))
    this.group.quaternion.setFromAxisAngle(new THREE.Vector3(...onBench([0, -1]), 0), lean)
  }
}

/** A row of parts between two plates, in the machine that they are for. */
export class RowScenery implements Scenery<RowLook> {
  readonly objects: readonly THREE.Object3D[]
  readonly room: { width: number; height: number; middle: number; cutMiddle: number }
  private readonly row = new THREE.Group()
  private readonly cells: Piece[]
  private readonly plates = [new PartMesh(PLATE, 202), new PartMesh(PLATE, 202)] as const
  private readonly pins = [new PartMesh(PIN, 203), new PartMesh(PIN, 203)] as const
  private readonly crate = makeCrate()
  private readonly thrown: { cell: Piece; plate: PartMesh }
  private readonly machine: KitProps | undefined

  constructor(private readonly plan: RowPlan) {
    const { machine, count, plate, floor, scale } = plan
    // One more, for the part that does not go in.
    this.cells = Array.from({ length: count + 1 }, (_, i) => new Piece(plan, i))
    this.thrown = { cell: new Piece(plan, 0), plate: new PartMesh(PLATE, 202) }
    this.machine = machine && new KitProps(machine)
    this.crate.scale.setScalar(0.8)
    this.row.add(...this.cells.map((c) => c.group), ...this.plates.map((p) => p.group), ...this.pins.map((p) => p.group))
    this.objects = [this.row, this.crate, this.thrown.cell.group, this.thrown.plate.group, ...(this.machine ? [this.machine.group] : [])]
    const tall = floor + scale * plate.high
    const wide = machine?.room.wide ?? scale * plan.span + 60
    this.room = { width: wide, height: 0.88 * (tall + 16) + (machine?.room.deep ?? 60), middle: tall / 2 + 3, cutMiddle: tall / 2 + 4 }
  }

  /** Along the row, through its middle. */
  cut({ pose }: RowLook): Cut | undefined { return pose.cut ? { through: [0, 0], toward: towardViewer(RIGHT) } : undefined }

  build(look: RowLook, paint: Paint): void {
    const { pose, shape } = look
    const { plan } = shape
    const { floor, scale, plate, cell } = plan
    const { row } = pose
    const cut = this.cut(look)
    const stuck = perched(plan, row)
    const moves = plan.machine?.moves({ start: pose.start, run: pose.run, fate: pose.fate, ...(stuck && { top: stuck.top[1], line: { at: stuck.top, through: row.cells.length } }) })
    const { slide = 0, jolt = 0 } = moves ?? {}
    // Loose parts go from one end of their room to the other.
    const along = ((slide + 1) / 2) * (moves?.slide === undefined ? 0 : row.left)

    slideAside(this.row, pose.machine.aside, jolt)
    this.cells.forEach((mesh, i) => {
      const [from, to] = row.cells[i] ?? [0, 0]
      const last = i === row.cells.length && stuck !== undefined
      mesh.group.visible = to > from || last
      if (last) mesh.put(row.out ?? 0, [stuck.perch.at[0], stuck.perch.at[1] + pose.out], stuck.perch.lean, cut)
      else if (to > from) mesh.put(to - from, [from + along, floor + (pose.cells[i] ?? 0)], 0, cut)
    })
    this.plates.forEach((mesh, i) => {
      const way = i ? -1 : 1
      const place = row.places[i as 0 | 1]
      const by = way * (row.inside[i as 0 | 1] - place) - scale * plan.reach
      mesh.update([place, by, cut], () => this.standing([place, floor], way, by, cut))
      mesh.group.position.z = pose.plates[i as 0 | 1]
    })
    this.pins.forEach((mesh, i) => {
      if (!plate.hole) return
      const place = row.places[i as 0 | 1]
      mesh.update([place, cut], () => curvedPlate(circle([place, 0], (scale * plate.hole) / 2, 48).map(onBench), floor - 5, scale * plate.high + 7, { cut }))
    })
    if (this.machine) {
      this.machine.pose({ moves: moves ?? { groups: {} }, aside: pose.machine.aside, cut })
      this.machine.group.position.z = jolt
    }

    slideAside(this.crate, pose.crate.aside)
    const { thrown } = pose
    this.thrown.cell.group.visible = thrown?.part === 'cell'
    this.thrown.plate.group.visible = thrown?.part === 'plate'
    if (thrown?.part === 'cell') this.thrown.cell.put(thrown.thick, [-thrown.thick / 2, CRATE + pose.drop], 0, undefined)
    if (thrown?.part === 'plate') {
      this.thrown.plate.update(thrown, () => this.standing([0, CRATE], 1, thrown.reach - scale * plan.reach, undefined))
      this.thrown.plate.group.position.z = pose.drop
    }
    if (pose.machine.aside > 0.02) return

    const [low, high] = [floor + 0.2, floor + scale * cell.high]
    const half = (scale * cell.deep) / 2
    // Cut open, it is on the cut. Before that it is all of the space, which the parts themselves hide where they are in it.
    const show = ([from, to]: Vec2, kind: 'zone' | 'clash', up = 0) => {
      if (to - from < 0.02) return
      if (cut) paint(sheets([[onRow(from, -0.3, low), onRow(to, -0.3, low), onRow(to, -0.3, high), onRow(from, -0.3, high)]]), kind)
      else paint(slab(([[from, -half - 0.3], [to, -half - 0.3], [to, half + 0.3], [from, half + 0.3]] as Vec2[]).map(onBench), low, high - low + 0.6 + up), kind)
    }
    if (pose.band > 0.5) {
      show(row.allowed, 'zone')
      const lines = row.allowed.map((u) => (cut ? [[onRow(u, -0.4, low - 2), onRow(u, -0.4, high + 5)] as const] : rim(([[u, -half], [u, half]] as Vec2[]).map(onBench), high + 0.8, false)))
      paint(wires(lines.flat(), 0.5), 'line')
    }
    if (pose.clash > 0.5) {
      const end = row.cells.at(-1)?.[1] ?? row.inside[0]
      if (row.out !== undefined) show([row.inside[1], row.ends], 'clash', scale * (plate.high - cell.high))
      else if (end + along < row.allowed[0] - 1e-3) show([end + along, row.allowed[0]], 'clash')
    }
  }

  /** One of the plates on whatever holds it. `by` is how far it is drawn away from there, toward the row. */
  private standing([place, floor]: Vec2, way: 1 | -1, by: number, cut: Cut | undefined) {
    const { scale, plate } = this.plan
    const put = ([u, v]: Vec2): Vec2 => onBench([place + way * (scale * u + by), way * scale * v])
    const holes = [...(plate.hole ? [{ at: onBench([place, 0]), radius: (scale * plate.hole) / 2 }] : []), ...plate.open.map(({ at, radius }) => ({ at: put(at), radius: scale * radius }))]
    return curvedPlate(plate.outline.map(put), floor, scale * plate.high, { holes: holes.map(({ at, radius }) => ({ top: at, bottom: at, radius })), cut })
  }
}
