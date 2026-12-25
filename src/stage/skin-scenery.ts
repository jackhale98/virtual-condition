import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { makeCrate } from './bench'
import { Indicator } from './indicator'
import { wash } from './ink'
import type { Probe } from './needle'
import { type Paint, PartMesh, type Scenery, slideAside } from './scenery'
import { type Air, AirProps } from './skin-air'
import { BESIDE, CHORD, CUT, IN_WING, ON_PLATE, placed, SHEET, type SkinPlan, type Skins, skinShape, SPAN, type Stance } from './skin-shape'
import { type Cut, rail, rod, type Solid, wires } from './solids'
import type { Point3 } from './stage'

export type SkinLook = {
  panel: {
    /** Cut along the chord: its skin, and then back along its underside. */
    outline: readonly Vec2[]
    /** From its near side to its far one, and how much further out the near one is at its top than at its foot. */
    sides: Vec2
    lean: number
    stance: Stance
    /** How high its skin is at each of its holes. */
    holes: readonly { at: Vec2; high: number; slope: number }[]
  }
  plate: { aside: number }
  crate: { aside: number }
  marks: { landing: number; front: number; side: number }
  probe?: { at: Probe; body: number } | undefined
  /** The space that a stretch of its skin has. Only the one that the player works on is filled in. */
  zones: readonly { outline: readonly Vec2[]; upper: readonly Vec2[]; lower: readonly Vec2[]; filled: boolean }[]
  /** Its true profile. */
  profile: readonly Vec2[]
  /** Lines on the panel that show how far something may go. */
  limits: readonly (readonly [Point3, Point3])[]
  /** The wing, and how far its skin is off. */
  wing?: { aside: number; skins: Skins; factor: number; screws: number; steps: readonly (readonly Vec2[])[]; beyond: readonly (readonly Vec2[])[] } | undefined
  air?: Air | undefined
  cut: boolean
  wide: number
}

const COLORS = { panel: '#dbe3e4', wing: '#efe5cd', stripe: '#2f6673', plate: '#e7be70', stop: '#a7b094', hole: '#4a3b30', screw: '#c9b48a', wood: '#cf9c62', pipe: '#b9713c' } as const
const TOWARD: Vec2 = [-SPAN[0], -SPAN[1]]
/** Where something this far along the chord and along the wing is. */
export const onSkin = (u: number, v: number, z: number): Point3 => [CHORD[0] * u + SPAN[0] * v, CHORD[1] * u + SPAN[1] * v, z]

/** From how the shapes of the panel are built, in its place on the bench, to how it stands. */
function standing(stance: Stance): THREE.Matrix4 {
  const at = (p: Point3) => new THREE.Vector3(...placed(stance, p))
  const zero = at([0, 0, 0])
  const [x, y, z] = [at([1, 0, 0]).sub(zero), at([0, 1, 0]).sub(zero), at([0, 0, 1]).sub(zero)]
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(zero).multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(...CHORD, 0), new THREE.Vector3(...SPAN, 0), new THREE.Vector3(0, 0, 1)).invert())
}

const box = ([a, b]: Vec2, [low, high]: Vec2): Vec2[] => [[a, low], [b, low], [b, high], [a, high]]
const round = ([u, z]: Vec2, r: number): Vec2[] => Array.from({ length: 28 }, (_, i) => [u + r * Math.cos((2 * Math.PI * i) / 28), z + r * Math.sin((2 * Math.PI * i) / 28)])

/** What has the same section all the way along the wing. The cut takes away whatever is nearer than it. `back` keeps faces that would lie in one plane apart by a hair. */
function slice(outline: readonly Vec2[], [from, to]: Vec2, cut: boolean, back = 0, hole?: readonly Vec2[]): Solid | undefined {
  const start = CUT + back * 0.04
  if (cut && to <= start) return undefined
  const open = cut && from < start
  return {
    body: rail(outline, [open ? start : from, to], SPAN, CHORD, hole),
    ...(open && { section: rail(outline, [start - 0.03, start], SPAN, CHORD, hole) }),
  }
}
const both = (list: readonly (Solid | undefined)[]): Solid | undefined => {
  const solids = list.filter((s) => s !== undefined)
  const faces = solids.flatMap((s) => (s.section ? [s.section] : []))
  return solids.length ? { body: mergeGeometries(solids.map((s) => s.body)), ...(faces.length && { section: mergeGeometries(faces) }) } : undefined
}

/** A panel of a wing: on the plate where it is measured, and in the wing with the wind over it. */
export class SkinScenery implements Scenery<SkinLook> {
  readonly objects: readonly THREE.Object3D[]
  room = { width: 0, height: 0, middle: 0, cutMiddle: 0 }
  private readonly panel = new PartMesh(COLORS.panel)
  private readonly holes = new PartMesh(COLORS.hole)
  private readonly profile = new THREE.Mesh(new THREE.BufferGeometry(), wash('#2b1e16'))
  private readonly plate = new PartMesh(COLORS.plate, 201)
  private readonly stops = [new PartMesh(COLORS.stop, 202), new PartMesh(COLORS.stop, 202)] as const
  private readonly fixture = new THREE.Group()
  private readonly crate = makeCrate()
  private readonly indicator = new Indicator({ along: CHORD, side: TOWARD, base: ON_PLATE, back: 60 })
  private readonly wing = new THREE.Group()
  private readonly skin = new PartMesh(COLORS.wing, 201)
  private readonly shelves = new PartMesh(COLORS.wing, 201)
  private readonly stripes = new PartMesh(COLORS.stripe, 201)
  private readonly pipe = new PartMesh(COLORS.pipe, 203)
  private readonly cable = new PartMesh('#5d6b63', 206)
  private readonly blocks = new PartMesh(COLORS.wood)
  private readonly screws: readonly PartMesh[]
  private readonly air = new AirProps()

  constructor(private readonly plan: SkinPlan) {
    const { holes, sides, along, long } = skinShape(plan, 1)
    this.screws = holes.map(() => new PartMesh(COLORS.screw))
    this.panel.group.add(this.holes.group, this.profile)
    this.fixture.add(this.plate.group, ...this.stops.map((s) => s.group))
    this.wing.add(this.skin.group, this.shelves.group, this.stripes.group, this.pipe.group, this.cable.group, this.blocks.group, ...this.screws.map((s) => s.group), this.air.group)
    const [near, far] = sides
    const [front, rear] = [along(0), along(long)]
    this.plate.update(0, () => slice(box([front - 9, rear + 8], [0, ON_PLATE]), [near - 9, far + 8], false))
    // They stay well below the skin, however low that lies.
    this.stops[0].update(0, () => slice(box([front - 7, front], [ON_PLATE, ON_PLATE + 4]), [near + 8, far - 8], false))
    this.stops[1].update(0, () => slice(box([front + 12, rear - 12], [ON_PLATE, ON_PLATE + 2.4]), [near - 7, near], false))
    this.objects = [this.panel.group, this.fixture, this.crate, this.wing, this.indicator.group]
    this.room = this.roomFor(0)
  }

  /** The nose of a wing is nearer to the panel than its tail, so it is moved to the left while all of it is in the picture. */
  private roomFor(wide: number) {
    const mix = (near: number, far: number) => near + (far - near) * wide
    const { long, sides: [near, far] } = skinShape(this.plan, 1)
    const across = long * 0.5
    return { width: mix(across + (far - near) * 0.5 + 40, across * 2.52), height: mix(124, 146), middle: mix(16, 34), cutMiddle: mix(IN_WING + 4, 34) }
  }

  cut({ cut }: SkinLook): Cut | undefined { return cut ? { through: [SPAN[0] * CUT, SPAN[1] * CUT], toward: TOWARD } : undefined }

  build(look: SkinLook, paint: Paint): void {
    const { panel, plate, crate, marks, probe, zones, profile, limits, wing, air, cut, wide } = look
    this.room = this.roomFor(wide)
    /** The wing is not centered on its panel. */
    const shift = -13 * wide
    const { stance, outline, sides, lean, holes } = panel

    this.panel.update([outline, sides, lean, cut], () => leaning(slice(outline, sides, cut), sides[0], lean, Math.max(...outline.map(([, z]) => z))))
    this.holes.update([holes, cut], () => discs(holes.filter((h) => !cut || h.at[1] > CUT + 2), 1.55, 0.25))
    const { group } = this.panel
    const holder = new THREE.Object3D()
    slideAside(holder, stance.aside, 0, [CHORD[0] * shift, CHORD[1] * shift])
    const moved = standing(stance).premultiply(new THREE.Matrix4().makeTranslation(holder.position))
    group.matrixAutoUpdate = false
    group.matrix.copy(moved)
    group.visible = holder.visible

    slideAside(this.fixture, plate.aside)
    slideAside(this.crate, crate.aside)
    this.indicator.group.visible = false
    if (probe) this.indicator.show(probe.at, probe.body)
    this.drawProfile(cut ? [] : profile, sides[0])

    this.wing.visible = wing !== undefined && Math.abs(wing.aside) < 1
    if (wing && this.wing.visible) this.showWing(look, shift)
    this.air.show(wing && this.wing.visible ? air : undefined)

    if (!group.visible) return
    const over = (g: THREE.BufferGeometry | undefined, kind?: 'line' | 'clash') => { paint(g?.applyMatrix4(moved), kind) }
    const [near, far] = [sides[0] - 0.5, sides[1] + 0.5]
    for (const { outline: band, upper, lower, filled } of zones) {
      if (filled) over(rail(band, [near, far], SPAN, CHORD))
      const [ends, along] = [[near, far], [upper, lower]] as const
      over(wires([
        ...ends.flatMap((v) => along.flatMap((l) => l.slice(1).map((p, i) => { const a = l[i] as Vec2; return [onSkin(a[0], v, a[1]), onSkin(p[0], v, p[1])] as const }))),
        // Across, at both of its ends.
        ...along.flatMap((l) => [l[0], l.at(-1)].flatMap((p) => (p ? [[onSkin(p[0], near, p[1]), onSkin(p[0], far, p[1])] as const] : []))),
        ...ends.flatMap((v) => [0, -1].flatMap((n) => { const [a, b] = [upper.at(n), lower.at(n)]; return a && b ? [[onSkin(a[0], v, a[1]), onSkin(b[0], v, b[1])] as const] : [] })),
      ], filled ? 0.55 : 0.35), 'line')
    }
    if (limits.length) over(wires(limits.map(([a, b]) => [onSkin(...a), onSkin(...b)] as const), 0.8), 'line')
    const [front, rear] = [Math.min(...outline.map((p) => p[0])), Math.max(...outline.map((p) => p[0]))]
    if (marks.landing > 0) over(rail(box([front - 1.2, rear + 1.2], [-0.7, 0.7]), [sides[0] - 1.2, sides[1] + 1.2], SPAN, CHORD))
    if (marks.front > 0) over(rail(box([front - 1, front + 0.3], [0, 4.6]), [sides[0] + 8, sides[1] - 8], SPAN, CHORD))
    if (marks.side > 0) over(rail(box([front + 12, rear - 12], [0, 3]), [sides[0] - 1, sides[0] + 0.3], SPAN, CHORD))
    if (wing && Math.abs(wing.aside) < 1) {
      const from = cut ? CUT - 0.5 : near
      for (const band of wing.steps) over(rail(band, [CUT - 0.45, CUT - 0.15], SPAN, CHORD))
      for (const red of wing.beyond) over(rail(red, [from, far], SPAN, CHORD), 'clash')
    }
  }

  /** The true profile, in short dashes along the near side of the panel. */
  private profiled = ''
  private drawProfile(profile: readonly Vec2[], near: number): void {
    const key = JSON.stringify(profile)
    if (key === this.profiled) return
    this.profiled = key
    this.profile.visible = profile.length > 0
    this.profile.geometry.dispose()
    const pieces = profile.slice(1).flatMap((p, i) => { const a = profile[i] as Vec2; return i % 2 ? [] : [rod(onSkin(a[0], near - 1, a[1]), onSkin(p[0], near - 1, p[1]), 0.24)] })
    this.profile.geometry = pieces.length ? mergeGeometries(pieces) : new THREE.BufferGeometry()
  }

  private showWing({ wing, cut, panel }: SkinLook, shift: number): void {
    if (!wing) return
    slideAside(this.wing, wing.aside, IN_WING, [CHORD[0] * shift, CHORD[1] * shift])
    const { skins, factor, screws } = wing
    const shape = skinShape(this.plan, factor)
    const [near, far] = shape.opening ?? shape.sides
    const drawn = [skins, factor, cut]
    const at = shape.wingAt(skins)
    if (!at) return
    const [from, to] = [near - BESIDE, far + BESIDE]
    this.skin.update(drawn, () => both([
      slice(at.whole.outline, [from, near], cut, 0, at.whole.hole), slice(at.open, [near, far], cut), slice(at.whole.outline, [far, to], cut, 0, at.whole.hole),
    ]))
    this.shelves.update(drawn, () => both(([[near - 0.2, near + 9], [far - 9, far + 0.2]] as const).map((v) => slice(box(at.shelf, [-SHEET, 0]), [...v], cut, 1))))
    this.stripes.update(drawn, () => both(at.stripes.map((s) => slice(s, [from - 0.1, to + 0.1], cut, 2))))
    this.pipe.update(cut, () => slice(round([shape.along(shape.long * 0.3), -11], 3.4), [from, to], cut, 3))
    this.cable.update(cut, () => slice(round([shape.along(shape.long * 0.62), -13], 1.6), [from, to], cut, 4))
    this.blocks.update(cut, () => both([-62, 66].map((u) => slice(box([u, u + 16], [-IN_WING, at.foot + 0.2]), [from + 6, to - 6], cut))))
    this.screws.forEach((screw, i) => {
      const hole = panel.holes[i]
      if (!hole) return
      // One after the other, and each turns as it goes in.
      const now = Math.max(0, Math.min(1, screws * 2.2 - (1.2 * i) / this.screws.length))
      screw.group.visible = now > 0 && (!cut || hole.at[1] > CUT + 2)
      screw.update([hole], () => discs([{ ...hole, at: [0, 0], high: 0 }], 2.5, 1))
      screw.group.position.set(...onSkin(...hole.at, hole.high + 24 * (1 - now) ** 2))
      screw.group.rotation.z = -9 * (1 - now)
    })
  }
}

/** Flat round things that lie on the skin, as steep as it is there. */
function discs(list: readonly { at: Vec2; high: number; slope: number }[], radius: number, height: number): Solid | undefined {
  if (!list.length) return undefined
  const toStage = new THREE.Matrix4().makeBasis(new THREE.Vector3(...CHORD, 0), new THREE.Vector3(...SPAN, 0), new THREE.Vector3(0, 0, 1))
  return {
    body: mergeGeometries(list.map(({ at: [u, v], high, slope }) => new THREE.CylinderGeometry(radius, radius, height, 24).rotateX(Math.PI / 2).translate(0, 0, height / 2 - 0.05)
      .rotateY(-Math.atan(slope)).translate(u, v, high).applyMatrix4(toStage))),
  }
}

/** Moves the near side out by `lean` at its top, and by nothing at its foot. */
function leaning(solid: Solid | undefined, near: number, lean: number, tall: number): Solid | undefined {
  if (!solid || !lean) return solid
  const at = solid.body.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const v = at.getX(i) * SPAN[0] + at.getY(i) * SPAN[1]
    if (Math.abs(v - near) > 1e-3) continue
    const by = -lean * (at.getZ(i) / tall)
    at.setXY(i, at.getX(i) + SPAN[0] * by, at.getY(i) + SPAN[1] * by)
  }
  return solid
}
