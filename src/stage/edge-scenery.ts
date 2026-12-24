import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import { EDGE_HEIGHTS, type EdgePose } from './edge-film'
import type { EdgeShape } from './edge-shape'
import { wash } from './ink'
import { type Paint, paintLimits, paintShell, PartMesh, type Scenery, type Shell, slideAside } from './scenery'
import { band, bow, curvedPlate, type Cut, offsetOutline, slab } from './solids'

export type EdgeLook = {
  pose: EdgePose
  /** The cover's outline at its underside, where its walls lean. */
  under?: Vec2[] | undefined
  /**
   * How far the face arches, and how far apart the two planes are that it stays between. Then how far the top is
   * above the middle of its limits, and how far from there it may be. All as drawn.
   */
  face?: { rise: number; limit: number; top: number; room: number } | undefined
  /** Where an edge or a side must stay, over the whole height of the cover. */
  zones: readonly Shell[]
  /** The true profile, as short strips. */
  profile: readonly Vec2[][]
  /** Shapes to tint red, where the step is past its limit. */
  beyond: readonly Vec2[][]
  section?: Cut | undefined
}

const STOP = 13
/** How far the stops run on past the true profile, so that a cover never hangs over the end of one, however far out its edge is drawn. */
export const PAST = 25
const { base: BASE, cover: COVER, stops: STOPS } = EDGE_HEIGHTS

const box = ([x0, y0]: Vec2, [x1, y1]: Vec2): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]

/** A plate with a curved edge on top of the part it must match, with both against the same two stops. */
export class EdgeScenery implements Scenery<EdgeLook> {
  readonly room = { width: 206, height: 178, middle: 36, cutMiddle: 28 }
  readonly objects: readonly THREE.Object3D[]
  private readonly cover = new PartMesh('#dbe3e4')
  private readonly base = new PartMesh('#e7be70', 201)
  private readonly stops = [new PartMesh('#a7b094', 202), new PartMesh('#a7b094', 202)] as const
  private readonly crate = makeCrate()
  private readonly profile = new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16'))
  private readonly fixture = new THREE.Group()
  private readonly nominal: Vec2[]
  private readonly rails: readonly [Vec2[], Vec2[]]

  constructor(private readonly shape: EdgeShape) {
    const [x, y] = [shape.size[1] / 2, shape.size[0] / 2]
    this.nominal = shape.outline(shape.line(() => 0))
    this.rails = [box([-x - STOP, -y - PAST], [-x, y + STOP]), box([-x, y], [x + PAST, y + STOP])]
    this.fixture.add(...this.stops.map((s) => s.group))
    this.objects = [this.cover.group, this.base.group, this.fixture, this.crate, this.profile]
  }

  cut({ section, pose }: EdgeLook): Cut | undefined {
    return pose.cut ? section : undefined
  }

  build(look: EdgeLook, paint: Paint): void {
    const { pose, under, face, zones, profile, beyond } = look
    const { outline, lift, slide, aside, tip } = pose.cover
    const cut = this.cut(look)

    this.cover.update([outline, under, face, cut], () => (face?.rise ? bow(outline, [], 0, COVER + face.top, face.rise) : curvedPlate(outline, 0, COVER + (face?.top ?? 0), { under, cut })))
    slideAside(this.cover.group, aside, lift + 4 * tip, [slide[1], -slide[0]])
    this.cover.group.rotation.set(0.05 * tip, 0.03 * tip, 0.22 * tip)
    this.base.update([pose.base.outline, cut], () => curvedPlate(pose.base.outline, 0, BASE, { cut }))
    slideAside(this.base.group, pose.base.aside)
    this.stops.forEach((stop, i) => { stop.update([i, cut], () => curvedPlate(this.rails[i as 0 | 1], 0, STOPS, { cut: i === 0 ? cut : undefined })) })
    slideAside(this.fixture, pose.stops.aside)
    slideAside(this.crate, pose.crate.aside)

    const top = lift + COVER
    this.profile.visible = profile.length > 0
    if (profile.length) {
      this.profile.geometry.dispose()
      this.profile.geometry = mergeGeometries(profile.flatMap((p) => slab(p, top + 1.3, 0.5) ?? []))
    }

    for (const zone of zones) paintShell(zone, lift, COVER, paint)
    if (pose.clash > 0) for (const shape of beyond) paint(slab(shape, lift, COVER * pose.clash + 0.6), 'clash')
    if (face) {
      const edge = offsetOutline(this.nominal, 1.6)
      for (const z of [lift - 0.7, lift + face.limit]) paint(band(edge, offsetOutline(edge, -1.7), z, 0.7))
      if (face.room) paintLimits(edge, lift + COVER, face.room, paint)
    }
    this.paintMarks(pose, paint)
  }

  /** Marking blue on whatever the cover has just come to rest against. */
  private paintMarks({ marks, cover }: EdgePose, paint: Paint): void {
    const [x, y] = [this.shape.size[1] / 2, this.shape.size[0] / 2]
    if (marks.face > 0) paint(slab(offsetOutline(this.nominal, 1.4 * marks.face), BASE - 0.7, 1.4))
    const wall = (width: number, depth: number, at: Vec2) => {
      paint(new THREE.BoxGeometry(width, depth, COVER + 3).translate(at[0], at[1], cover.lift + COVER / 2 + 1.5))
    }
    if (marks.long > 0) wall(2.4 * marks.long, 2 * y, [-x, 0])
    if (marks.end > 0) wall(2 * x, 2.4 * marks.end, [0, y])
  }
}
