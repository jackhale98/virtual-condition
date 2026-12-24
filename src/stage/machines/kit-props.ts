import * as THREE from 'three'
import type { Vec2 } from '../../engine'
import { circle, isRound, type Kit, type Moves, type Piece, type Place } from '../../parts/machines/kit'
import { wash } from '../ink'
import { PartMesh, slideAside } from '../scenery'
import { curvedPlate, type Cut } from '../solids'
import { RIGHT } from '../view'

/** Away from the viewer, along the bench. */
export const AWAY: Vec2 = [-RIGHT[1], RIGHT[0]]
/** From the way a machine is described to where it is on the bench. */
export const onBench = ([u, v]: Vec2): Vec2 => [RIGHT[0] * u + AWAY[0] * v, RIGHT[1] * u + AWAY[1] * v]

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
  private readonly groups = new Map<string, { holder: THREE.Group; parts: { piece: Piece; mesh: PartMesh; order: number }[] }>()
  private readonly noise = new THREE.Group()

  constructor(private readonly kit: Kit) {
    kit.pieces.forEach((piece, i) => {
      const known = this.groups.get(piece.moves) ?? { holder: new THREE.Group(), parts: [] }
      this.groups.set(piece.moves, known)
      const mesh = new PartMesh(piece.color, 201 + (i % 6))
      known.parts.push({ piece, mesh, order: i })
      known.holder.add(mesh.group)
    })
    this.group.add(...[...this.groups.values()].map((g) => g.holder), this.noise)
    const ink = wash('#2b1e16', { finish: 'soft' })
    // One set of short strokes for each place that can knock, like the ones a cartoonist draws around a noise.
    const most = Math.max(0, ...(['works', 'tight', 'loose', 'shakes'] as const).map((fate) => kit.moves({ start: 0, run: 0, fate }).bangs?.length ?? 0))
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
      const { turn = 0, shift = [0, 0, 0] as Place, color: tint, gone } = moves.groups[name] ?? {}
      const left = this.kit.fromLeft.includes(name)
      const [px, py] = onBench(this.kit.about?.[name] ?? [0, 0])
      const [sx, sy] = onBench([shift[0], shift[1]])
      const [c, s] = [Math.cos(turn), Math.sin(turn)]
      slideAside(holder, left ? -aside : aside, shift[2], [px - px * c + py * s + sx, py - px * s - py * c + sy])
      holder.rotation.z = turn
      holder.visible &&= !gone
      if (!holder.visible) continue
      for (const { piece, mesh, order } of parts) {
        // Whatever is cut open stands still, so the cut is where it would be on the bench.
        mesh.update([cut], () => solidOf(piece, cut && behind(cut, 0.02 * (order + 1))))
        mesh.paint(color(tint ?? piece.color))
      }
    }
    this.noise.children.forEach((burst, i) => {
      const bang = moves.bangs?.[i]
      burst.visible = bang !== undefined && bang.hard > 0.02 && aside < 0.01
      if (!bang) return
      burst.position.set(...onBench([bang.at[0], bang.at[1]]), bang.at[2])
      burst.scale.setScalar(0.7 + 0.6 * bang.hard)
    })
  }
}

/**
 * The same cut, a hair further from the viewer. Pieces that run into each other would otherwise have their cut faces
 * in one plane, and flicker. Now the first of them is in front, and the player's own part is in front of them all.
 */
const behind = ({ through: [x, y], toward }: Cut, by: number): Cut => ({ through: [x - toward[0] * by, y - toward[1] * by], toward })

function solidOf({ shape, hole, from, to }: Piece, cut: Cut | undefined) {
  const outline = (isRound(shape) ? circle(shape.at, shape.radius, 72) : shape).map(onBench)
  const at = hole && onBench(hole.at)
  return curvedPlate(outline, from, to - from, { ...(hole && at && { holes: [{ top: at, bottom: at, radius: hole.radius }] }), cut })
}
