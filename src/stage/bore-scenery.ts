import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import type { BorePose } from './bore-film'
import { BORE_HEIGHTS, type BoreBody, type BoreShape, ring } from './bore-shape'
import { atTop, crescent } from './exaggerate'
import { wash } from './ink'
import { axisLine, type Paint, paintLimits, paintPin, paintShell, PartMesh, type Scenery, type Shell, slideAside, towardViewer } from './scenery'
import { band, bow, curvedPlate, type Cut, offsetOutline, sheets, slab } from './solids'
import { RIGHT } from './view'

/** The rest of the example part, where the drawing lets it differ from a perfect one. All as drawn, in mm on the stage. */
export type BoreRest = {
  /** The top of the part above the middle of its limits, and how far from there it may be. */
  top: number
  room: number
  /** How far a housing's face arches or a nozzle's shoulder tilts, and how far apart the two planes are that it stays between. */
  form: number
  limit: number
  /** A housing's outline at its top and its underside, which differ where a side leans. */
  outline?: { top: Vec2[]; under?: Vec2[] | undefined }
  /** Where the sides of a housing must stay. */
  zones: readonly Shell[]
  /** A nozzle's boss above the middle of its height limits, and how far from there it may be. */
  boss: number
  bossRoom: number
  /** A nozzle's flange: its radius, where its axis is, and how far that may be from the axis of the boss. */
  flange?: { radius: number; at: Vec2; zone: number }
}

export type BoreLook = {
  pose: BorePose
  shape: BoreShape
  axis: boolean
  /** Where the axis must stay for the player's frame. A one-way zone is two planes, so it is drawn as a wide slot. */
  zone?: { at: Vec2; radius: number; shape: 'round' | 'one-way'; short: boolean } | undefined
  /** The circle that no legal bore reaches past, drawn on the face around it. */
  boundary?: number | undefined
  rest?: BoreRest | undefined
}

const { base: BASE, stops: STOPS } = BORE_HEIGHTS
const STOP = 13
const [FIXTURE, BRASS, METAL] = ['#a7b094', '#e7be70', '#dbe3e4']
/** The collet around the boss, in mm. */
const GRIP = { wall: 7, height: 12, open: 2 }

const box = ([x0, y0]: Vec2, [x1, y1]: Vec2): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const cutAt = ({ pose, shape }: BoreLook): Cut | undefined => (pose.cut ? { through: shape.center, toward: towardViewer(RIGHT) } : undefined)
/** A little toward the viewer, so that the cut face does not hide what is painted on it. */
const near = (cut: Cut, by = 0.4): Cut => ({ ...cut, through: [cut.through[0] + cut.toward[0] * by, cut.through[1] + cut.toward[1] * by] })

export const boreScenery = (body: BoreBody): Scenery<BoreLook> => (body.form === 'housing' ? new HousingScenery(body.size, body.thickness) : new NozzleScenery())

/** The axis, its zone and the boundary of the bore, which look the same on every part that has one. */
class BorePaint {
  readonly axis = new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16'))

  paint({ pose, shape, axis, zone, boundary }: BoreLook, paint: Paint): void {
    const { hole, lift, aside } = pose.part
    this.axis.visible = axis && Math.abs(aside) < 0.02 && pose.part.tip < 0.02
    if (this.axis.visible) {
      this.axis.geometry.dispose()
      this.axis.geometry = axisLine(hole, lift, shape.depth)
    }
    if (zone) paintPin(zone, lift, shape.depth, paint)
    if (boundary) paint(new THREE.TorusGeometry(boundary, 0.42, 10, 80).translate(...shape.center, lift + shape.depth + 0.6))
  }
}

/** A housing against two stops, with a bore whose axis must be in the right place. */
class HousingScenery implements Scenery<BoreLook> {
  readonly room = { width: 206, height: 178, middle: 36, cutMiddle: 28 }
  readonly objects: readonly THREE.Object3D[]
  private readonly part = new PartMesh(METAL)
  private readonly base = new PartMesh(FIXTURE, 201)
  private readonly stops = [new PartMesh(FIXTURE, 202), new PartMesh(FIXTURE, 202)] as const
  private readonly crate = makeCrate()
  private readonly fixture = new THREE.Group()
  private readonly bore = new BorePaint()
  private readonly plain: Vec2[]
  private readonly rails: readonly [Vec2[], Vec2[]]

  constructor([w, h]: Vec2, private readonly thickness: number) {
    const [x, y] = [h / 2, w / 2]
    this.plain = box([-x, -y], [x, y])
    this.rails = [box([-x - STOP, -y + 8], [-x, y + STOP]), box([-x, y], [x - 8, y + STOP])]
    this.fixture.add(this.base.group, ...this.stops.map((s) => s.group))
    this.objects = [this.part.group, this.fixture, this.crate, this.bore.axis]
  }

  cut(look: BoreLook): Cut | undefined { return cutAt(look) }

  build(look: BoreLook, paint: Paint): void {
    const { pose, shape, rest } = look
    const { hole, lift, slide, aside, tip } = pose.part
    const cut = this.cut(look)
    const outline = rest?.outline?.top ?? this.plain
    const height = this.thickness + (rest?.top ?? 0)

    this.part.update([outline, rest?.outline?.under, hole, height, rest?.form, cut], () =>
      (rest?.form ? bow(outline, [hole], 0, height, rest.form) : curvedPlate(outline, 0, height, { under: rest?.outline?.under, holes: [hole], cut })))
    slideAside(this.part.group, aside, lift + 4 * tip, shape.turn([slide[0], slide[1]]))
    this.part.group.rotation.set(0.05 * tip, 0.03 * tip, 0.22 * tip)
    this.base.update([cut], () => curvedPlate(this.plain, 0, BASE, { cut }))
    this.stops.forEach((stop, i) => { stop.update([i, cut], () => curvedPlate(this.rails[i as 0 | 1], 0, STOPS, { cut })) })
    slideAside(this.fixture, pose.fixture.aside)
    slideAside(this.crate, pose.crate.aside)

    this.bore.paint(look, paint)
    this.paintLimits(look, paint)
    this.paintMarks(pose, paint)
    for (const zone of rest?.zones ?? []) paintShell(zone, lift, this.thickness, paint)
    const edge = offsetOutline(this.plain, 1.6)
    if (rest?.limit) for (const z of [lift - 0.7, lift + rest.limit]) paint(band(edge, offsetOutline(edge, -1.7), z, 0.7))
    if (rest?.room) paintLimits(edge, lift + this.thickness, rest.room, paint)
  }

  /** The room that the axis has: a thin pin at true position. An axis outside it is drawn over in red. */
  private paintLimits({ pose, shape }: BoreLook, paint: Paint): void {
    const { hole, lift, slide, aside } = pose.part
    if (pose.check < 0.5 || Math.hypot(...slide) > 0.01 || Math.abs(aside) > 0.02) return
    paintPin({ at: shape.center, radius: shape.show.length(shape.offset ?? 0), shape: 'round', short: false }, lift, shape.depth, paint)
    if (pose.clash > 0.5) paint(axisLine(hole, lift, shape.depth, 0.9), 'clash')
  }

  private paintMarks({ marks, part }: BorePose, paint: Paint): void {
    const [[x0, y0], , [x1, y1]] = this.plain as [Vec2, Vec2, Vec2]
    if (marks.face > 0) paint(slab(offsetOutline(this.plain, 1.4 * marks.face), BASE - 0.7, 1.4))
    const wall = (width: number, depth: number, [x, y]: Vec2) => {
      paint(new THREE.BoxGeometry(width, depth, this.thickness + 3).translate(x, y, part.lift + this.thickness / 2 + 1.5))
    }
    if (marks.long > 0) wall(2.4 * marks.long, y1 - y0, [x0, 0])
    if (marks.end > 0) wall(x1 - x0, 2.4 * marks.end, [0, y1])
  }
}

/** A nozzle that stands on its flange. A collet closes on its boss, then rests on the shoulder. */
class NozzleScenery implements Scenery<BoreLook> {
  readonly room = { width: 112, height: 97, middle: 21, cutMiddle: 19 }
  readonly objects: readonly THREE.Object3D[]
  private readonly part = new THREE.Group()
  private readonly flange = new PartMesh(METAL)
  private readonly boss = new PartMesh(METAL)
  private readonly collet = new PartMesh(BRASS, 201)
  private readonly crate = makeCrate()
  private readonly bore = new BorePaint()

  constructor() {
    this.part.add(this.flange.group, this.boss.group)
    this.crate.scale.setScalar(0.55)
    this.objects = [this.part, this.collet.group, this.crate, this.bore.axis]
  }

  cut(look: BoreLook): Cut | undefined { return cutAt(look) }

  build(look: BoreLook, paint: Paint): void {
    const { pose, shape, rest } = look
    const { body, depth } = shape
    if (body.form !== 'nozzle') return
    const { hole, outer, lift, aside, tip } = pose.part
    const cut = this.cut(look)
    const { radius, at } = rest?.flange ?? { radius: body.flange, at: [0, 0] as Vec2 }
    const shoulder = body.thickness + (rest?.top ?? 0)
    const [form, end] = [rest?.form ?? 0, depth + (rest?.boss ?? 0)]
    /** The bore where it passes one height. It may lean from end to end. */
    const through = (z: number): Vec2 => [0, 1].map((i) => { const k = i as 0 | 1; return hole.bottom[k] + ((hole.top[k] - hole.bottom[k]) * z) / depth }) as [number, number]
    const [low, middle, high] = [through(0), through(shoulder), through(end)]

    this.flange.update([hole, radius, at, shoulder, form, cut], () => {
      const solid = curvedPlate(ring(at, radius), 0, shoulder, { holes: [{ top: middle, bottom: low, radius: hole.radius }], cut })
      // The shoulder tilts about its middle.
      const points = solid.body.getAttribute('position')
      if (form) for (let i = 0; i < points.count; i++) if (points.getZ(i) === shoulder) points.setZ(i, shoulder + (form / 2) * ((points.getX(i) * RIGHT[0] + points.getY(i) * RIGHT[1]) / radius))
      return solid
    })
    const from = shoulder - form / 2
    this.boss.update([hole, outer, from, end, cut], () => {
      const solid = curvedPlate(ring([0, 0], outer), from, end - from, { holes: [{ top: high, bottom: through(from), radius: hole.radius }], cut })
      return solid
    })
    slideAside(this.part, aside, lift + 3 * tip)
    this.part.rotation.set(0.05 * tip, 0.03 * tip, 0.22 * tip)

    const { gap, open, aside: away } = pose.fixture
    const inside = outer + GRIP.open * open + 0.01
    this.collet.update([outer, inside, cut], () => curvedPlate(ring([0, 0], outer + GRIP.wall), 0, GRIP.height, { holes: [{ top: [0, 0], bottom: [0, 0], radius: inside }], cut }))
    slideAside(this.collet.group, away, shoulder + gap)
    slideAside(this.crate, pose.crate.aside)

    this.bore.paint(look, paint)
    this.paintWall(look, cut, paint)
    if (pose.marks.axis > 0) paint(band(ring([0, 0], outer + 0.5 + pose.marks.axis), ring([0, 0], outer + 0.05), shoulder + gap + GRIP.height, 1.2))
    if (pose.marks.shoulder > 0) paint(band(ring([0, 0], outer + GRIP.wall + 1.6 * pose.marks.shoulder), ring([0, 0], outer), shoulder - 0.5, 1.4))
    if (!rest) return
    const edge = ring([0, 0], body.flange + 1.6)
    if (rest.limit) for (const z of [-rest.limit / 2, rest.limit / 2]) paint(band(edge, offsetOutline(edge, -1.7), body.thickness + z - 0.35, 0.7))
    if (rest.room) paintLimits(edge, body.thickness, rest.room, paint)
    if (rest.bossRoom) paintLimits(ring([0, 0], outer + 1.4), depth, rest.bossRoom, paint)
    if (rest.flange?.zone) paintPin({ at: [0, 0], radius: rest.flange.zone, shape: 'round', short: false }, 0, body.thickness, paint)
  }

  /** The metal that must be left, between the boss and the circle that the bore must not reach past. */
  private paintWall({ pose, shape }: BoreLook, cut: Cut | undefined, paint: Paint): void {
    const { hole, outer, lift, aside } = pose.part
    if (pose.check < 0.5 || shape.wall === undefined || Math.abs(aside) > 0.02) return
    const limit = outer - shape.wall
    const top = lift + shape.depth
    if (cut) {
      const { toward } = near(cut)
      const at = (u: number, z: number): [number, number, number] => [RIGHT[0] * u + toward[0] * 0.4, RIGHT[1] * u + toward[1] * 0.4, z]
      paint(sheets([-1, 1].map((s) => [at(s * limit, lift), at(s * outer, lift), at(s * outer, top), at(s * limit, top)] as const)))
    } else paintShell({ outer: ring([0, 0], outer), inner: ring([0, 0], limit), closed: true }, top - 0.6, 0.6, paint)
    if (pose.clash > 0) {
      const beyond = crescent(atTop(hole), { at: [0, 0], radius: limit })
      if (beyond.length) paint(slab(beyond, cut ? lift : top - 0.6, (cut ? shape.depth : 0.6) * pose.clash + 0.7, cut && near(cut, 0.5)), 'clash')
    }
  }
}
