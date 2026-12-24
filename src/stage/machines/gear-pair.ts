import * as THREE from 'three'
import type { Vec2 } from '../../engine'
import { type GearPair, pitchRadii } from '../../parts/machines'
import { ring } from '../bore-shape'
import { wash } from '../ink'
import { HOME } from '../view'
import { PartMesh, slideAside } from '../scenery'
import { curvedPlate } from '../solids'
import { gearOutline, meshing, overlap, OVERLAP_CELL, placed } from '../../parts/gears'

/** Where the pair is at one moment. `at` is the axis of each bore at the top of the part, which is at height `top`. */
export type GearsNow = {
  /** How much closer than drawn the shafts can come before the teeth touch, as drawn. */
  room: number
  at: readonly [Vec2, Vec2]
  /** The radius of each bore as drawn, which its bearing fills. */
  bores: Vec2
  top: number
  /** How far above their places they still are. */
  drop: number
  /** How far each has turned, in radians. */
  turn: Vec2
  /** How far the egg has fallen out of the gripper, from 0 to 1. */
  egg: number
}

/** Above the top of the part: the gears, and what stands on them. */
const GEAR = { from: 2.5, height: 8 }
const SHAFT = 5
/** How far in front of its place the egg lands, clear of the part and the base. */
const FALL = 78
/** Where the pair is far enough up to be out of sight. */
export const GEARS_AWAY = 170

/** Two gears on their shafts and bearings. A hand crank turns the first, and the second turns a gripper that holds an egg. */
export class GearPairProps {
  readonly group = new THREE.Group()
  /** What a hand or the robot has hold of. It turns with its gear, but not from where the teeth happen to be. */
  private readonly tops = [0, 1].map(() => new THREE.Group()) as [THREE.Group, THREE.Group]
  private readonly wheels = [0, 1].map(() => new THREE.Group()) as [THREE.Group, THREE.Group]
  private readonly bearings = [new PartMesh('#b9c4c9', 203), new PartMesh('#b9c4c9', 203)] as const
  private readonly egg = new THREE.Mesh(new THREE.SphereGeometry(7.2, 40, 28).scale(1, 1, 1.32), wash('#f6e3c0'))
  /** What is left of it on the mat. */
  private readonly splash = new THREE.Group()
  private readonly teeth = [new PartMesh('#d9905a', 205), new PartMesh('#e2b45f', 206)] as const
  private outlines: readonly [Vec2[], Vec2[]] = [[], []]
  private made = NaN
  private readonly tall = GEAR.from + GEAR.height
  private clash: { key: string; cells: Vec2[] } = { key: '', cells: [] }

  constructor(private readonly machine: GearPair, depth: number) {
    const { carries } = machine
    const put = (to: THREE.Group, geometry: THREE.BufferGeometry, color: string) => {
      const mesh = new THREE.Mesh(geometry, wash(color))
      mesh.castShadow = mesh.receiveShadow = true
      to.add(mesh)
      return mesh
    }
    const round = (radius: number, from: number, height: number) => new THREE.CylinderGeometry(radius, radius, height, 48).rotateX(Math.PI / 2).translate(0, 0, from + height / 2)
    const box = (w: number, d: number, h: number, x: number, z: number) => new THREE.BoxGeometry(w, d, h).translate(x, 0, z + h / 2)
    this.wheels.forEach((wheel, i) => {
      wheel.add(this.teeth[i as 0 | 1].group)
      put(wheel, round(SHAFT, -depth + 2, depth + this.tall + 3), '#c3ccd0')
      put(wheel, round(SHAFT + 3.5, this.tall, 2), i ? '#c99a48' : '#bf7a48')
    })
    const [crank, arm] = this.tops
    put(crank, box(19, 6.5, 4, 6.5, this.tall + 3), '#8c9a86')
    put(crank, round(2.8, this.tall + 7, 12).translate(13, 0, 0), '#b5523a')
    if (carries === 'gripper') {
      put(arm, box(33, 13, 5, 0, this.tall + 3), '#8c9a86')
      for (const side of [-1, 1]) {
        put(arm, box(3.4, 11, 21, side * 14.2, this.tall + 8), '#a7b094')
        put(arm, box(5.2, 9, 7, side * 9.9, this.tall + 17), '#5d6a63')
      }
      this.egg.castShadow = this.egg.receiveShadow = true
      const [white, yolk] = [new THREE.CylinderGeometry(1, 1, 1, 44).rotateX(Math.PI / 2), new THREE.SphereGeometry(5, 32, 16).scale(1, 1, 0.5)]
      for (const [x, y, r] of [[0, 0, 11], [9, 5, 6], [-8, 6, 5.5], [3, -9, 5]] as const) put(this.splash, white.clone().scale(r, r, 0.9).translate(x, y, 0.45), '#fbf6e6')
      put(this.splash, yolk.translate(1, 1, 1), '#eda92f')
    } else this.egg.visible = false
    this.group.add(this.splash, ...this.wheels, ...this.tops, ...this.bearings.map((b) => b.group), this.egg)
  }

  pose({ room, at, bores, top, drop, turn, egg }: GearsNow): void {
    this.group.visible = drop < GEARS_AWAY - 1
    if (!this.group.visible) return
    if (room !== this.made) {
      const { module, teeth: [a, b] } = this.machine
      this.made = room
      this.outlines = [gearOutline(a, module, room), gearOutline(b, module, room)]
      this.teeth.forEach((mesh, i) => { mesh.update([room], () => curvedPlate(this.outlines[i as 0 | 1], GEAR.from, GEAR.height)) })
    }
    const rest = this.standing(at)
    const [[ax, ay], [bx, by]] = at
    // The crank starts out pointing away from where the teeth meet.
    const start = [Math.atan2(ay - by, ax - bx), 0.9]
    this.wheels.forEach((wheel, i) => {
      const [x, y] = at[i as 0 | 1]
      wheel.position.set(x, y, top + drop)
      wheel.rotation.z = rest[i as 0 | 1] + turn[i as 0 | 1]
      const held = this.tops[i as 0 | 1]
      held.position.copy(wheel.position)
      held.rotation.z = (start[i as 0 | 1] ?? 0) + turn[i as 0 | 1]
      const bore = bores[i as 0 | 1]
      this.bearings[i as 0 | 1].update([bore], () => curvedPlate(ring([0, 0], bore - 0.05), -9, 9.6, { holes: [{ top: [0, 0], bottom: [0, 0], radius: SHAFT + 1.2 }] }))
      slideAside(this.bearings[i as 0 | 1].group, 0, top + drop, [x, y])
    })
    if (!this.machine.carries) return
    // It sits between the pads. If the gripper lets go of it, it falls over the front of the part, onto the mat.
    const [x, y] = at[1]
    const held = top + drop + this.tall + 8 + 12.5
    const [cx, cy] = [Math.cos(HOME.azimuth) * FALL, Math.sin(HOME.azimuth) * FALL]
    this.egg.position.set(x + cx * egg, y + cy * egg, held + 14 * Math.sin(Math.PI * egg) - egg ** 3 * (held - 7))
    this.egg.rotation.set(egg * 2.2, egg * 0.6, 0)
    this.egg.visible = egg < 0.995
    this.splash.position.set(x + cx, y + cy, 0)
    this.splash.visible = !this.egg.visible
  }

  /** Small squares wherever the two gears are in the same place. */
  meet(at: readonly [Vec2, Vec2], top: number): THREE.BufferGeometry | undefined {
    const key = JSON.stringify([at, this.made])
    if (key !== this.clash.key) {
      const [a, b] = this.standing(at)
      this.clash = { key, cells: overlap(placed(this.outlines[0], at[0], a), placed(this.outlines[1], at[1], b), this.mesh(at), 11) }
    }
    const { cells } = this.clash
    if (!cells.length) return undefined
    const [half, z] = [OVERLAP_CELL * 0.8, top + GEAR.from + GEAR.height + 0.2]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(cells.flatMap(([x, y]) => [
      x - half, y - half, z, x + half, y - half, z, x + half, y + half, z, x - half, y - half, z, x + half, y + half, z, x - half, y + half, z,
    ]), 3))
    return g
  }

  /** The point where the two gears meet, on the line between their shafts. */
  mesh([[ax, ay], [bx, by]]: readonly [Vec2, Vec2]): Vec2 {
    const [first] = pitchRadii(this.machine)
    const d = Math.hypot(bx - ax, by - ay)
    return [ax + ((bx - ax) * first) / d, ay + ((by - ay) * first) / d]
  }

  private standing([a, b]: readonly [Vec2, Vec2]): Vec2 { return meshing(a, b, this.machine.teeth[1]) }
}
/** The height of the teeth above the top of the part, where a lens has to look. */
export const TEETH = GEAR.from + GEAR.height
