import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { type Paint, PartMesh, RIGHT, type Scenery } from './scenery'
import { type Solid, wires } from './solids'

/** All as drawn. `bend` is how far the middle of the pin stands off from its ends, and `angle` is the way it bends. */
export type PinLook = { radius: number; bend: number; angle: number; envelope: number }

const LENGTH = 112
/** Turned a little toward the viewer, so that one end can be seen. */
const TURN = 0.42
const ALONG: Vec2 = [RIGHT[0] * Math.cos(TURN) - RIGHT[1] * Math.sin(TURN), RIGHT[0] * Math.sin(TURN) + RIGHT[1] * Math.cos(TURN)]

/** From along the y axis to lying on the bench. */
const lay = (g: THREE.BufferGeometry, height: number) =>
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...ALONG, 0))).translate(0, 0, height)

/** Where the middle of a bent pin is, at `share` of the way from its middle, 0, to either end, 1. It stays centered in its envelope. */
export const bendAt = (bend: number, share: number): number => bend * (0.5 - share * share)

/** A pin lying down, inside the perfect cylinder that it must not leave. */
export class PinScenery implements Scenery<PinLook> {
  readonly room = { width: 150, height: 90, middle: 12, cutMiddle: 12 }
  readonly objects: readonly THREE.Object3D[]
  private readonly pin = new PartMesh('#dbe3e4')

  constructor() { this.objects = [this.pin.group] }

  cut(): undefined { return undefined }

  build({ radius, bend, angle, envelope }: PinLook, paint: Paint): void {
    this.pin.update([radius, bend, angle, envelope], (): Solid => {
      const body = new THREE.CylinderGeometry(radius, radius, LENGTH, 72, 40)
      const at = body.getAttribute('position')
      for (let i = 0; i < at.count; i++) {
        const off = bendAt(bend, Math.abs(at.getY(i)) / (LENGTH / 2))
        at.setX(i, at.getX(i) + off * Math.cos(angle))
        at.setZ(i, at.getZ(i) + off * Math.sin(angle))
      }
      return { body: lay(body, envelope) }
    })
    // Only the edges of the envelope are drawn, or the pin inside it could not be seen.
    const size = envelope + 0.2
    const point = (n: number, y: number) => { const a = (n / 48) * 2 * Math.PI; return [size * Math.cos(a), y, size * Math.sin(a)] as const }
    const rings = [-1, 0, 1].flatMap((end) => Array.from({ length: 48 }, (_, i) => [point(i, (end * LENGTH) / 2), point(i + 1, (end * LENGTH) / 2)] as const))
    const sides = Array.from({ length: 8 }, (_, i) => [point(6 * i, -LENGTH / 2), point(6 * i, LENGTH / 2)] as const)
    paint(lay(wires([...rings, ...sides], 0.7), envelope), 'line')
  }
}
