import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { type Tint, wash } from './ink'
import { band, type Cut, frame, rim, slab, type Solid, wires } from './solids'

/** The usual view: 28 degrees above the bench, from the front right. */
export const HOME = { azimuth: -0.944, elevation: 0.492 }
/** To the right in that view, along the bench. */
export const RIGHT: Vec2 = [-Math.sin(HOME.azimuth), Math.cos(HOME.azimuth)]
/** Far enough that a part slid aside is out of sight. */
const ASIDE = 330

/** Adds a tinted shape over the parts: a zone or contact, the edges of a zone, or interference. */
export type Paint = (geometry: THREE.BufferGeometry | undefined, kind?: Tint) => void

/** The space between two surfaces that both stand square to the bench, such as a profile zone. */
export type Shell = { outer: readonly Vec2[]; inner: readonly Vec2[]; /** Whether both run all the way round. */ closed: boolean }

/** Paints a zone over the whole height it applies to, with its edges drawn. */
export function paintShell({ outer, inner, closed }: Shell, z0: number, height: number, paint: Paint): void {
  // A hair above the part, or the top of the zone and the top of the part would fight over the same pixels.
  paint(closed ? band(outer, inner, z0, height + 0.4) : slab([...outer, ...[...inner].reverse()], z0, height + 0.4))
  const [low, high] = [z0 + 0.1, z0 + height + 0.5]
  paint(wires([...frame(outer, low, high, closed), ...rim(inner, high, closed), ...rim(inner, low, closed)]), 'line')
}

/** Paints the lowest and the highest the top of a plate may be, as two thin frames around it. */
export function paintLimits(outline: readonly Vec2[], middle: number, half: number, paint: Paint): void {
  for (const z of [middle - half, middle + half]) paint(wires(rim(outline, z, true), 0.9), 'line')
}

/** One kind of part on the bench, with whatever it meets. `T` says how everything stands at one moment. */
export type Scenery<T> = {
  readonly objects: readonly THREE.Object3D[]
  /** What the view has to hold, in mm: its width and height, and the height above the bench it is centered on. */
  readonly room: { width: number; height: number; middle: number; cutMiddle: number }
  /** Puts everything where it belongs at this moment. */
  build(moment: T, paint: Paint): void
  /** Where the parts are cut open at this moment. */
  cut(moment: T): Cut | undefined
}

export class PartMesh {
  readonly group = new THREE.Group()
  private readonly body: THREE.Mesh
  private readonly section: THREE.Mesh
  private key = ''

  /** `hatch` numbers the cut face. See the shader in ink.ts for how it sets the pattern. */
  constructor(color: string, hatch = 200) {
    this.body = new THREE.Mesh(new THREE.BufferGeometry(), wash(color))
    this.section = new THREE.Mesh(new THREE.BufferGeometry(), wash(color, { finish: 'cut', number: hatch }))
    for (const m of [this.body, this.section]) m.castShadow = m.receiveShadow = true
    this.group.add(this.body, this.section)
  }

  /** Rebuilds the shape only when what it was made from has changed. */
  update(from: unknown, make: () => Solid | undefined): void {
    const key = JSON.stringify(from)
    if (key === this.key) return
    this.key = key
    const solid = make()
    this.body.geometry.dispose()
    this.section.geometry.dispose()
    this.body.visible = solid !== undefined
    this.section.visible = solid?.section !== undefined
    this.body.geometry = solid?.body ?? new THREE.BufferGeometry()
    this.section.geometry = solid?.section ?? new THREE.BufferGeometry()
  }
}

/** `aside` is how far a thing has slid off to the right, or to the left when negative. 1 is out of sight. */
export function slideAside(group: THREE.Object3D, aside: number, z = 0, [x, y]: Vec2 = [0, 0]): void {
  group.position.set(x + RIGHT[0] * aside * ASIDE, y + RIGHT[1] * aside * ASIDE, z)
  group.visible = Math.abs(aside) < 1
}

/** Which side of a cut to take away: the side nearer the viewer. */
export function towardViewer([dx, dy]: Vec2): Vec2 {
  const facing = -dy * Math.cos(HOME.azimuth) + dx * Math.sin(HOME.azimuth)
  return facing >= 0 ? [-dy, dx] : [dy, -dx]
}
