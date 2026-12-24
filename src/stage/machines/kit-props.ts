import * as THREE from 'three'
import type { Vec2 } from '../../engine'
import { circle, FATES, type Flat, isRound, type Kit, type Moves, type Piece, type Place } from '../../parts/machines/kit'
import { wash } from '../ink'
import { PartMesh, slideAside } from '../scenery'
import { curvedPlate, type Cut, type Solid } from '../solids'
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
  private readonly groups = new Map<string, { holder: THREE.Group; parts: { piece: Piece | Flat; mesh: PartMesh; order: number }[] }>()
  private readonly noise = new THREE.Group()

  /**
   * `onto` turns what is to the right and away in the machine's own description onto the bench. Most machines stand
   * square to the usual view. One whose player's part lies on the bench another way stands as that part does.
   */
  constructor(private readonly kit: Kit, private readonly onto: (p: Vec2) => Vec2 = onBench) {
    /** Pieces that move together and look the same are one body, so the lines across its cut face run on from one to the next. */
    const bodies = [...new Set(kit.pieces.map((p) => `${p.moves} ${p.color}`))]
    ;[...kit.pieces, ...(kit.flats ?? [])].forEach((piece, i) => {
      const known = this.groups.get(piece.moves) ?? { holder: new THREE.Group(), parts: [] }
      this.groups.set(piece.moves, known)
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
      const { turn = 0, roll = 0, shift = [0, 0, 0] as Place, color: tint, gone } = moves.groups[name] ?? {}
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
      holder.visible &&= !gone
      if (!holder.visible) continue
      for (const { piece, mesh, order } of parts) {
        // Whatever is cut open stands still, so the cut is where it would be on the bench.
        if ('outline' in piece) mesh.update([], () => standing(piece))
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
function standing({ outline, v }: Flat): Solid {
  const { body } = curvedPlate(outline, -v - 1, 1)
  return { body: body.applyMatrix4(FACING) }
}

function solidOf({ shape, holes = [], from, to }: Piece, onto: (p: Vec2) => Vec2, cut: Cut | undefined) {
  const outline = (isRound(shape) ? circle(shape.at, shape.radius, 72) : shape).map(onto)
  return curvedPlate(outline, from, to - from, { holes: holes.map(({ at, radius }) => ({ top: onto(at), bottom: onto(at), radius })), cut })
}
