import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../../engine'
import { type Cased, circle, FATES, type Flat, heights, isRound, type Kit, type Lying, type Moves, type Piece, type Place, rightOf, type Turned } from '../../parts/machines/kit'
import { cased } from '../casing'
import { wash } from '../ink'
import { PartMesh, slideAside } from '../scenery'
import { curvedPlate, type Cut, lathe, rail, shaft, sheets, type Solid, tube } from '../solids'
import { AWAY, onBench, RIGHT } from '../view'

export type KitNow = {
  moves: Moves
  /** How far the machine has slid off to its own side, from 0 to 1. 1 is out of sight. */
  aside: number
  cut: Cut | undefined
}

const color = (value: string) => new THREE.Color().setStyle(new THREE.Color(value).getStyle(), THREE.LinearSRGBColorSpace)

/** A machine made from pieces, on the bench. It only puts things where the description says that they are. */
export class KitProps {
  readonly group = new THREE.Group()
  private readonly groups = new Map<string, { holder: THREE.Group; parts: { piece: Piece | Lying | Turned | Cased | Flat; mesh: PartMesh; order: number }[] }>()
  private readonly noise = new THREE.Group()

  /**
   * `onto` turns what is to the right and away in the machine's own description onto the bench. Most machines stand
   * square to the usual view. One whose player's part lies on the bench another way stands as that part does.
   */
  constructor(private readonly kit: Kit, private readonly onto: (p: Vec2) => Vec2 = onBench) {
    /** Pieces that move together and look the same are one body, so the lines across its cut face run on from one to the next. */
    const bodies = [...new Set([...kit.pieces, ...(kit.lying ?? []), ...(kit.turned ?? []), ...(kit.cased ?? [])].map((p) => `${p.moves} ${p.color}`))]
    ;[...kit.pieces, ...(kit.lying ?? []), ...(kit.turned ?? []), ...(kit.cased ?? []), ...(kit.flats ?? [])].forEach((piece, i) => {
      const known = this.groups.get(piece.moves) ?? { holder: new THREE.Group(), parts: [] }
      this.groups.set(piece.moves, known)
      known.holder.name = piece.moves
      const mesh = new PartMesh(piece.color, 201 + (bodies.indexOf(`${piece.moves} ${piece.color}`) % 6))
      known.parts.push({ piece, mesh, order: i })
      known.holder.add(mesh.group)
    })
    this.group.add(...[...this.groups.values()].map((g) => g.holder), this.noise)
    const ink = wash('#2b1e16', { finish: 'soft' })
    // One set of short strokes for each place that can knock, like the ones a cartoonist draws around a noise.
    const most = Math.max(0, ...FATES.map((fate) => kit.moves({ start: 0, run: 0, fate }).bangs?.length ?? 0))
    for (let n = 0; n < most; n++) {
      const burst = new THREE.Group()
      for (let i = 0; i < 7; i++) {
        const a = ((i - 3) / 3) * 1.25
        const stroke = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.5, 12, 8).translate(0, 15, 0), ink)
        // A fan that stands up across the view.
        stroke.applyMatrix4(new THREE.Matrix4().makeRotationZ(-a).premultiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(...RIGHT, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-AWAY[0], -AWAY[1], 0))))
        burst.add(stroke)
      }
      this.noise.add(burst)
    }
  }

  pose({ moves, aside, cut }: KitNow): void {
    for (const [name, { holder, parts }] of this.groups) {
      const { turn = 0, roll = 0, spin = 0, shift = [0, 0, 0] as Place, color: tint, gone } = moves.groups[name] ?? {}
      const left = this.kit.fromLeft.includes(name)
      const [px, py] = this.onto(this.kit.about?.[name] ?? [0, 0])
      const [sx, sy] = this.onto([shift[0], shift[1]])
      const [c, s] = [Math.cos(turn), Math.sin(turn)]
      slideAside(holder, left ? -aside : aside, shift[2], [px - px * c + py * s + sx, py - px * s - py * c + sy])
      holder.rotation.set(0, 0, turn)
      if (roll) {
        // Turned about its hinge, which itself stays where it is.
        const [u, z] = this.kit.hinges?.[name] ?? [0, 0]
        const hinge = new THREE.Vector3(...this.onto([u, 0]), z)
        const by = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...this.onto([0, -1]), 0), roll)
        holder.position.add(hinge).sub(hinge.clone().applyQuaternion(by))
        holder.quaternion.premultiply(by)
      }
      if (spin) {
        // Turned about the axis of the player's part, from up toward the viewer.
        const axle = new THREE.Vector3(0, 0, this.kit.holds.foot)
        const by = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...this.onto([1, 0]), 0), spin)
        holder.position.add(axle).sub(axle.clone().applyQuaternion(by))
        holder.quaternion.premultiply(by)
      }
      holder.visible &&= !gone
      if (!holder.visible) continue
      for (const { piece, mesh, order } of parts) {
        // Whatever is cut open stands still, so the cut is where it would be on the bench.
        if ('casing' in piece) mesh.update([cut !== undefined], () => cased(piece.casing, { along: this.onto([1, 0]), side: this.onto([0, -1]), axis: piece.axis }, cut !== undefined, 0.02 * (order + 1)))
        else if ('at' in piece) mesh.update([cut], () => lathe(piece.outline, this.onto(piece.at), cut, 0.02 * (order + 1)))
        else if ('outline' in piece) mesh.update([cut !== undefined], () => flatSolid(piece, cut !== undefined))
        else if ('u' in piece) mesh.update([cut !== undefined], () => lyingSolid(piece, this.onto, cut ? 0.02 * (order + 1) : undefined))
        else mesh.update([cut], () => solidOf(piece, this.onto, cut && behind(cut, 0.02 * (order + 1))))
        mesh.paint(color(tint ?? piece.color))
      }
    }
    this.noise.children.forEach((burst, i) => {
      const bang = moves.bangs?.[i]
      burst.visible = bang !== undefined && bang.hard > 0.02 && aside < 0.01
      if (!bang) return
      burst.position.set(...this.onto([bang.at[0], bang.at[1]]), bang.at[2])
      burst.scale.setScalar(0.7 + 0.6 * bang.hard)
    })
  }
}

/**
 * The same cut, a hair further from the viewer. Pieces that run into each other would otherwise have their cut faces
 * in one plane, and flicker. Now the first of them is in front, and the player's own part is in front of them all.
 */
const behind = ({ through: [x, y], toward }: Cut, by: number): Cut => ({ through: [x - toward[0] * by, y - toward[1] * by], toward })

/** Local x to the right, y up and z toward the viewer. */
const FACING = new THREE.Matrix4().makeBasis(new THREE.Vector3(...RIGHT, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-AWAY[0], -AWAY[1], 0))
/** What is flat and faces the viewer. Nearer than the middle, it goes with what is cut away. */
export function flatSolid({ outline, v }: Flat, open: boolean): Solid | undefined {
  if (open && v < 0) return undefined
  const { body } = curvedPlate(outline, -v - 1, 1)
  return { body: body.applyMatrix4(FACING) }
}

function solidOf({ shape, holes = [], from, to }: Piece, onto: (p: Vec2) => Vec2, cut: Cut | undefined) {
  const outline = (isRound(shape) ? circle(shape.at, shape.radius, 72) : shape).map(onto)
  return curvedPlate(outline, from, to - from, { holes: holes.map(({ at, radius }) => ({ top: onto(at), bottom: onto(at), radius })), cut })
}

/** What lies along the view. `cut` is how far behind the middle it is cut open, if it is, and then everything nearer than that is gone. */
export function lyingSolid({ u, section }: Lying, onto: (p: Vec2) => Vec2, cut: number | undefined): Solid | undefined {
  const [along, side] = [onto([1, 0]), onto([0, -1])]
  if ('radius' in section) {
    const { at: [v, z], radius, bore = 0 } = section
    if (cut !== undefined && v < -1e-6) return undefined
    const open = cut !== undefined && v < 1e-6
    const [x, y] = onto([0, v + (open ? cut : 0)])
    const { body, section: face, lining } = bore > 0 ? tube({ u, radius, bore, up: [0, 0] }, along, side, open)
      : { ...shaft([{ u, radius: [radius, radius], center: [[0, 0], [0, 0]] }], along, side, open), lining: undefined }
    return { body: (lining ? mergeGeometries([body, lining]) : body).translate(x, y, z), ...(face && { section: face.translate(x, y, z) }) }
  }
  const kept = cut === undefined ? section : rightOf(section, cut)
  if (kept.length < 3) return undefined
  const body = rail(kept.map(([v, z]): Vec2 => [-v, z]), u, along, side)
  if (cut === undefined) return { body }
  const at = (across: number, z: number): [number, number, number] => [...onto([across, cut - 0.01]), z]
  const face = sheets(heights({ moves: '', u, section, color: '' }).map(([z0, z1]) => [at(u[0], z0), at(u[1], z0), at(u[1], z1), at(u[0], z1)]))
  face.computeVertexNormals()
  return { body, section: face }
}
