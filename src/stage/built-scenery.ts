import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import type { GearPair } from '../parts/machines'
import { makeCrate } from './bench'
import { ring } from './bore-shape'
import type { BuiltPose } from './built-film'
import { along, BUILT_HEIGHTS, type BuiltBody, type BuiltShape, outlineOn } from './built-shape'
import type { ShownCylinder } from './exaggerate'
import { wash } from './ink'
import { GearPairProps } from './machines/gear-pair'
import { paintRest, type PlateRest } from './plate-rest'
import { axisLine, type Paint, paintPin, PartMesh, type Scenery, type Shell, slideAside, towardViewer, paintShell } from './scenery'
import { band, bow, curvedPlate, type Cut, offsetOutline, rim, sheets, slab, type Solid, wires } from './solids'

/** The rest of the example part, where the drawing lets it differ from a perfect one. All as drawn, in mm on the stage. */
export type BuiltRest = Omit<PlateRest, 'outline' | 'zones'> & {
  /** The outline of each piece, where that is not the basic one. */
  outlines?: readonly { top: Vec2[]; under?: Vec2[] | undefined }[]
  /** Where the sides must stay, and between which heights. */
  zones: readonly { shell: Shell; from: number; to: number }[]
}

/** Where an axis must stay. `lean` is how far its top is from its bottom, for a zone that leans with another bore. */
export type BuiltZone = { bore: number; at: Vec2; lean: Vec2; radius: number; shape: 'round' | 'one-way'; short: boolean }

export type BuiltLook = {
  pose: BuiltPose
  shape: BuiltShape
  /** Which bores have their axis drawn. */
  axes: readonly number[]
  /** Where it is cut open, if that is not along the line between two bores. */
  open?: Cut | undefined
  zones: readonly BuiltZone[]
  /** Pitch circles of the gears around these two axes, drawn on top of the part. */
  pitch?: { from: number; to: number; radii: Vec2 } | undefined
  /** The room that the gears leave: between which distances from the first axis the second one has to be, as drawn. */
  strip?: { from: number; to: number; near: number; far: number } | undefined
  rest?: BuiltRest | undefined
}

/** `from` is the bore that can be a datum, and `pair` the gears that run in two of them. */
export type BuiltOn = { body: BuiltBody; from: number | undefined; pair: { machine: GearPair; from: number; to: number } | undefined }

const { base: BASE, stops: STOPS } = BUILT_HEIGHTS
const STOP = 13
const [FIXTURE, BRASS, METAL] = ['#a7b094', '#e7be70', '#dbe3e4']
const GONE = 1

const box = ([x0, y0]: Vec2, [x1, y1]: Vec2): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const add = ([x, y]: Vec2, [u, v]: Vec2): Vec2 => [x + u, y + v]

/** One solid from pieces that stand on each other. Every bore runs on from one to the next, even if it leans. */
export function stack(shape: BuiltShape, holes: readonly ShownCylinder[], rest: BuiltRest | undefined, cut?: Cut): Solid {
  const { depth, pieces } = shape
  const made = pieces.map((piece, i): Solid => {
    const [z0, z1] = [piece.from, piece.to === depth ? depth + (rest?.top ?? 0) : piece.to]
    const through = [...piece.open ?? [], ...piece.bores.flatMap((b): ShownCylinder[] => { const h = holes[b]; return h ? [{ top: along(h, z1 / depth), bottom: along(h, z0 / depth), radius: h.radius }] : [] })]
    const own = rest?.outlines?.[i]
    const outline = own?.top ?? outlineOn(piece, holes)
    return rest?.form && !i ? bow(outline, through, z0, z1 - z0, rest.form) : curvedPlate(outline, z0, z1 - z0, { under: own?.under, holes: through, cut })
  })
  const sections = made.flatMap((m) => m.section ?? [])
  return { body: mergeGeometries(made.map((m) => m.body)), ...(sections.length && { section: mergeGeometries(sections) }) }
}

/** A part made from pieces, against its stops or on a pin in one of its bores, and the machine that it is for. */
export class BuiltScenery implements Scenery<BuiltLook> {
  readonly room = { width: 206, height: 184, middle: 44, cutMiddle: 30 }
  readonly objects: readonly THREE.Object3D[]
  private readonly part = new PartMesh(METAL)
  private readonly holder = new THREE.Group()
  private readonly base = new PartMesh(FIXTURE, 201)
  private readonly stops = [new PartMesh(FIXTURE, 202), new PartMesh(FIXTURE, 202)] as const
  private readonly pin = new PartMesh(BRASS, 203)
  private readonly fixture = new THREE.Group()
  private readonly crate = makeCrate()
  private readonly lines: readonly THREE.Mesh[]
  private readonly gears: GearPairProps | undefined
  private readonly plain: Vec2[]

  constructor(private readonly plan: BuiltOn) {
    const { body, pair } = plan
    const [x, y] = [body.size[1] / 2, body.size[0] / 2]
    this.plain = box([-x, -y], [x, y])
    this.lines = body.bores.map(() => new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16')))
    this.holder.add(this.part.group, ...this.lines)
    this.fixture.add(this.base.group, ...this.stops.map((s) => s.group), this.pin.group)
    this.gears = pair && new GearPairProps(pair.machine, body.thickness)
    this.objects = [this.holder, this.fixture, this.crate, ...(this.gears ? [this.gears.group] : [])]
  }

  /** Along the line between the two axes, so that the cut shows both. */
  cut({ pose, shape, open }: BuiltLook): Cut | undefined {
    const { pair } = this.plan
    if (open) return open
    const [a, b] = [shape.centers[pair?.from ?? 0], shape.centers[pair?.to ?? 1]]
    if (!pose.cut || !a || !b) return undefined
    const d = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { through: a, toward: towardViewer([(b[0] - a[0]) / d, (b[1] - a[1]) / d]) }
  }

  build(look: BuiltLook, paint: Paint): void {
    const { pose, shape, rest } = look
    const { holes, lift, slide, swing, aside, tip } = pose.part
    const cut = this.cut(look)
    // The part is cut where it is, not where it was drawn.
    const own = cut && { ...cut, through: [cut.through[0] - slide[0], cut.through[1] - slide[1]] as Vec2 }

    this.part.update([rest, holes, own], () => stack(shape, holes, rest, own))
    // It turns about the bore that is a datum, or else about its own middle.
    const pivot = this.plan.from === undefined ? ([0, 0] as Vec2) : along(holes[this.plan.from] as ShownCylinder, 0.5)
    const [c, s] = [Math.cos(swing), Math.sin(swing)]
    const turned: Vec2 = [pivot[0] - pivot[0] * c + pivot[1] * s, pivot[1] - pivot[0] * s - pivot[1] * c]
    slideAside(this.holder, aside, lift + 4 * tip, add(slide, turned))
    this.holder.rotation.set(0.05 * tip, 0.03 * tip, swing + 0.22 * tip)

    this.lines.forEach((line, i) => {
      const hole = holes[i]
      line.visible = look.axes.includes(i) && hole !== undefined && tip < 0.02
      if (!line.visible || !hole) return
      line.geometry.dispose()
      line.geometry = axisLine(hole, 0, shape.depth)
    })
    this.buildFixture(look, cut)
    slideAside(this.crate, pose.crate.aside)

    const { pair } = this.plan
    if (this.gears && pair) {
      const tops = [pair.from, pair.to].map((i) => add((holes[i] as ShownCylinder).top, slide)) as [Vec2, Vec2]
      const top = lift + shape.depth
      this.gears.pose({ room: shape.length(pair.machine.limit), at: tops, bores: [pair.from, pair.to].map((i) => (holes[i] as ShownCylinder).radius) as [number, number], top, ...pose.gears })
      if (pose.clash > 0.05 && pose.gears.drop < 0.1) paint(this.gears.meet(tops, top), 'clash')
    }
    this.paint(look, paint)
  }

  private buildFixture({ pose }: BuiltLook, cut: Cut | undefined): void {
    const { from: pinned } = this.plan
    const [[x0, y0], , [x1, y1]] = this.plain as [Vec2, Vec2, Vec2]
    const hole = pinned === undefined ? undefined : pose.part.holes[pinned]
    const at = hole && add(along(hole, 0.5), pose.part.slide)
    // The pin comes up through the base, so that has a hole in it there.
    const home = pinned === undefined ? undefined : this.centers()[pinned]
    this.base.update([cut], () => curvedPlate(this.plain, 0, BASE, { holes: home ? [{ top: home, bottom: home, radius: 9 }] : [], cut }))
    const rails = [box([x0 - STOP, y0 + 8], [x0, y1 - 4]), box([x0 + 4, y1], [x1 - 8, y1 + STOP])] as const
    const [long, end] = [pose.stops.long, pose.stops.end]
    rails.forEach((rail, i) => { this.stops[i as 0 | 1].update([i, cut], () => curvedPlate(rail, 0, STOPS, { cut })) })
    slideAside(this.stops[0].group, long === undefined ? GONE : 0, 0, [long ?? 0, 0])
    slideAside(this.stops[1].group, end === undefined ? GONE : 0, 0, [0, end ?? 0])

    const top = pose.part.lift + this.plan.body.thickness + 5
    const high = Math.max(0, pose.pin * top)
    this.pin.update([hole && [hole.radius, at], high > 1 ? Math.round(high * 20) : 0, cut], () => {
      if (!hole || !at || high <= 1) return undefined
      // Thinner until it is through, and then as wide as the bore.
      const wide = pose.pin > 0.98
      const foot = curvedPlate(ring(at, 8.6), 0, Math.min(high, pose.part.lift), { cut })
      if (high <= pose.part.lift) return foot
      const head = curvedPlate(ring(at, wide ? hole.radius - 0.05 : 8.6), pose.part.lift, high - pose.part.lift, { cut })
      const sections = [foot, head].flatMap((p) => p.section ?? [])
      return { body: mergeGeometries([foot.body, head.body]), ...(sections.length && { section: mergeGeometries(sections) }) }
    })
    slideAside(this.fixture, pose.fixture.aside)
  }

  private centers(): Vec2[] {
    const { size: [w, h], bores } = this.plan.body
    return bores.map(({ at: [x, y] }): Vec2 => [y - h / 2, w / 2 - x])
  }

  private paint({ pose, shape, zones, pitch, strip, rest }: BuiltLook, paint: Paint): void {
    const { holes, lift, slide, aside, swing } = pose.part
    if (Math.abs(aside) > 0.02 || Math.abs(swing) > 0.002) return
    const { depth } = shape
    const top = lift + depth
    for (const { at, lean, radius, shape: form, short } of zones) {
      const place = add(at, slide)
      if (form === 'round' && Math.hypot(...lean) > 0.02) paint(leaning(place, lean, Math.max(0.25, radius), lift, depth, short))
      else paintPin({ at: place, radius, shape: form, short }, lift, depth, paint)
    }
    if (pitch) {
      for (const [i, radius] of [[pitch.from, pitch.radii[0]], [pitch.to, pitch.radii[1]]] as const) {
        const hole = holes[i]
        if (hole) paint(wires(rim(ring(add(hole.top, slide), radius), top + 0.7, true), 1), 'line')
      }
    }
    if (strip && pose.strip > 0) this.paintStrip(strip, pose, depth, paint)
    if (rest) {
      paintRest({ ...rest, zones: [] }, shape.pieces[0]?.outline ?? this.plain, lift, depth, paint)
      for (const { shell, from, to } of rest.zones) paintShell(shell, lift + from, to - from, paint)
    }
    this.paintMarks(pose, depth, paint)
  }

  /** The strip that the second axis has to be in, measured from the first one, and a line for the distance. */
  private paintStrip({ from, to, near, far }: NonNullable<BuiltLook['strip']>, pose: BuiltPose, depth: number, paint: Paint): void {
    const { holes, lift, slide } = pose.part
    const [a, b] = [holes[from], holes[to]]
    if (!a || !b) return
    const u: Vec2 = [b.top[0] - a.top[0], b.top[1] - a.top[1]]
    const d = Math.hypot(...u)
    const [way, out] = [[u[0] / d, u[1] / d] as Vec2, towardViewer([u[0] / d, u[1] / d])]
    const at = (along1: number, h: number, by = 0.5): [number, number, number] => {
      const k = h / depth
      const [x, y] = [a.bottom[0] + (a.top[0] - a.bottom[0]) * k, a.bottom[1] + (a.top[1] - a.bottom[1]) * k]
      return [x + slide[0] + way[0] * along1 + out[0] * by, y + slide[1] + way[1] * along1 + out[1] * by, lift + h]
    }
    const [low, high] = [-7, depth + 7 + 16 * pose.strip]
    paint(sheets([[at(near, low), at(far, low), at(far, high), at(near, high)]]))
    paint(wires([[at(near, low), at(near, high)], [at(far, low), at(far, high)]], 0.5), 'line')
    const line = depth + 13
    paint(wires([[at(0, line), at(d, line)], [at(0, line - 3), at(0, line + 3)], [at(d, line - 3), at(d, line + 3)]], 0.6), pose.outside > 0.5 ? 'clash' : 'line')
    if (pose.outside > 0.5) paint(axisLine({ ...b, top: add(b.top, add(slide, [out[0] * 0.6, out[1] * 0.6])), bottom: add(b.bottom, add(slide, [out[0] * 0.6, out[1] * 0.6])) }, lift, depth, 0.8), 'clash')
  }

  private paintMarks({ marks, part, stops }: BuiltPose, depth: number, paint: Paint): void {
    const [[x0, y0], , [x1, y1]] = this.plain as [Vec2, Vec2, Vec2]
    const { lift, slide } = part
    if (marks.face > 0) paint(slab(offsetOutline(this.plain, 1.4 * marks.face), BASE - 0.7, 1.4))
    const wall = (width: number, long: number, [x, y]: Vec2) => { paint(new THREE.BoxGeometry(width, long, STOPS - lift + 3).translate(x, y, (lift + STOPS) / 2 + 1.5)) }
    if (marks.long > 0 && STOPS > lift) wall(2.4 * marks.long, y1 - y0 - 8, [x0 + (stops.long ?? 0), 0])
    if (marks.end > 0 && STOPS > lift) wall(x1 - x0 - 8, 2.4 * marks.end, [0, y1 + (stops.end ?? 0)])
    const hole = this.plan.from === undefined ? undefined : part.holes[this.plan.from]
    if (marks.axis > 0 && hole) paint(band(ring(add(hole.top, slide), hole.radius + 0.6 + marks.axis), ring(add(hole.top, slide), hole.radius), lift + depth - 0.4, 1.4))
  }
}

/** A zone that leans, carried as far past the part as an upright one. */
function leaning([x, y]: Vec2, [lx, ly]: Vec2, radius: number, lift: number, depth: number, short: boolean): THREE.BufferGeometry {
  const at = (h: number) => new THREE.Vector3(x + lx * (h / depth - 0.5), y + ly * (h / depth - 0.5), lift + h)
  const [from, to] = short ? [at(0), at(depth + 2.5)] : [at(-9), at(depth + 28)]
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())
  const middle = from.clone().add(to).multiplyScalar(0.5)
  return new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 48).applyQuaternion(turn).translate(middle.x, middle.y, middle.z)
}
