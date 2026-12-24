import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { wash } from './ink'
import type { Probe } from './needle'
import { HOME, slideAside } from './scenery'
import { rail } from './solids'

type Place = {
  /** The way that `u` runs, and the way toward the viewer. */
  along: Vec2
  side: Vec2
  /** The height that `tip` is measured from, and how far behind the point its stand is. */
  base: number
  back: number
  /** How high whatever it stands on is. */
  floor?: number
}

/** The dial indicator. Its point moves up and down in its stem while the rest stands still. */
export class Indicator {
  readonly group = new THREE.Group()
  private readonly head = new THREE.Group()
  private readonly stem: THREE.Mesh
  private readonly arm: THREE.Mesh
  private readonly needle: THREE.Mesh
  private readonly arc: THREE.Mesh

  constructor(private readonly place: Place) {
    const { along, side, base, back, floor = 0 } = place
    const mesh = (g: THREE.BufferGeometry, color: string, soft = false) => {
      const m = new THREE.Mesh(g, wash(color, soft ? { finish: 'soft' } : {}))
      m.castShadow = m.receiveShadow = !soft
      return m
    }
    const flat = (g: THREE.BufferGeometry, forward: number) => g.rotateX(Math.PI / 2).translate(0, -forward, 0)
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
    // The dial faces the usual view. Its stand is behind the part.
    this.head.rotation.z = HOME.azimuth + Math.PI / 2
    const [dx, dy] = [-side[0] * back, -side[1] * back]
    const tall = base + 62 - floor
    const post = mesh(new THREE.CylinderGeometry(2, 2, tall, 20).rotateX(Math.PI / 2).translate(dx, dy, floor + tall / 2), '#a7b094')
    const foot = mesh(rail([[-back - 11, floor], [-back + 11, floor], [-back + 11, floor + 9], [-back - 11, floor + 9]], [-13, 13], along, side), '#c2452f')
    this.arm = mesh(new THREE.CylinderGeometry(1.7, 1.7, back, 16).rotateZ(Math.atan2(side[1], side[0]) - Math.PI / 2).translate(dx / 2, dy / 2, 0), '#a7b094')
    this.group.add(this.head, this.stem, this.arm, post, foot)
  }

  /** `body` is how high the dial stands, which does not change while its point moves. */
  show({ u, tip, lift, aside, needle, allowed }: Probe, body: number): void {
    const { along, base } = this.place
    slideAside(this.group, aside, 0, [along[0] * u, along[1] * u])
    const height = base + body + 27 + lift
    this.head.position.z = height
    this.arm.position.z = height
    this.stem.position.z = base + tip
    this.needle.rotation.y = needle
    this.arc.visible = allowed
  }
}
