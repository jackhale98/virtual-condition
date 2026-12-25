import * as THREE from 'three'
import type { Vec2 } from '../engine'
import type { Printed } from '../parts/machines/kit'
import { halftone } from './ink'
import { printOf, type Prints } from './print'
import { slideAside } from './scenery'

/** A sheet of paper on its way out: where it goes, away from the viewer and up, how far its front edge has come along that, and what is printed on it. */
export type PageNow = { path: readonly Vec2[]; fed: number; aside: number; print: Prints }

/** The sheet that a drum prints on. */
export class Page {
  readonly group = new THREE.Group()
  private readonly look
  private readonly mesh: THREE.Mesh
  private printed = ''
  private laid = ''

  /** `onto` turns what is to the right and away onto the bench. */
  constructor(private readonly kit: Printed, private readonly onto: (p: Vec2) => Vec2) {
    this.look = halftone(kit.paper, kit.ink)
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.look.material)
    this.mesh.name = 'page'
    this.mesh.receiveShadow = true
    this.group.add(this.mesh)
  }

  show(now: PageNow | undefined): void {
    this.group.visible = now !== undefined && now.fed > 0.5
    if (!now || !this.group.visible) return
    slideAside(this.group, now.aside)
    const print = JSON.stringify(now.print)
    if (print !== this.printed) { this.printed = print; this.look.print(printOf(now.print, this.kit)) }
    const laid = JSON.stringify([now.path, now.fed])
    if (laid === this.laid) return
    this.laid = laid
    this.mesh.geometry.dispose()
    this.mesh.geometry = this.lay(now)
  }

  /** The sheet from where it is printed to its front edge, along its way. */
  private lay({ path, fed }: PageNow): THREE.BufferGeometry {
    const { wide, long } = this.kit.sheet
    const stations = stationsOf(path, Math.max(0, fed - long), fed)
    const points = stations.flatMap(({ at: [v, z] }) => [-wide / 2, wide / 2].flatMap((u) => [...this.onto([u, v]), z]))
    const uv = stations.flatMap(({ along }) => [0, (fed - along) / long, 1, (fed - along) / long])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(stations.slice(1).flatMap((_, i) => { const a = 2 * i; return [a, a + 2, a + 1, a + 1, a + 2, a + 3] }))
    g.computeVertexNormals()
    return g
  }
}

/** Every corner of a way between two distances along it, with both ends. */
export function stationsOf(path: readonly Vec2[], from: number, to: number): { at: Vec2; along: number }[] {
  const found: { at: Vec2; along: number }[] = []
  let gone = 0
  for (const [i, b] of path.entries()) {
    const a = path[i - 1]
    if (!a) continue
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    const [start, end] = [Math.max(from, gone), Math.min(to, gone + long)]
    const place = (along: number): Vec2 => { const t = (along - gone) / long; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
    if (end > start) {
      if (!found.length) found.push({ at: place(start), along: start })
      found.push({ at: place(end), along: end })
    }
    gone += long
  }
  return found
}
