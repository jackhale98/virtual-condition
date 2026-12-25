import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import type { ShownCylinder } from './exaggerate'
import { RIGHT } from './view'

export { offsetOutline } from './outlines'

/** Cuts a part open along a line. Whatever lies on the side `toward` points to is taken away. */
export type Cut = { through: Vec2; toward: Vec2 }

type Side = { a: Vec2; b: Vec2; na: Vec2; nb: Vec2; cut?: boolean }

const SEGMENTS = 72
const minus = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]

/** Sides that meet at less than about 25 degrees count as one curve when `smooth`, so no line is inked between them. */
function flatSides(points: readonly Vec2[], smooth = false): Side[] {
  const sides = points.map((a, i): Side => {
    const b = points[(i + 1) % points.length] as Vec2
    const [dx, dy] = minus(b, a)
    const length = Math.hypot(dx, dy) || 1
    const n: Vec2 = [dy / length, -dx / length]
    return { a, b, na: n, nb: n }
  })
  if (!smooth) return sides
  const between = (one: Side, other: Side): Vec2 | undefined => {
    if (dot(one.na, other.na) < 0.9) return undefined
    const [x, y]: Vec2 = [one.na[0] + other.na[0], one.na[1] + other.na[1]]
    const length = Math.hypot(x, y)
    return [x / length, y / length]
  }
  return sides.map((side, i) => ({
    ...side,
    na: between(sides.at(i - 1) as Side, side) ?? side.na,
    nb: between(side, sides[(i + 1) % sides.length] as Side) ?? side.nb,
  }))
}

function roundSides(at: Vec2, radius: number): Side[] {
  const unit = (i: number): Vec2 => [Math.cos((i / SEGMENTS) * 2 * Math.PI), Math.sin((i / SEGMENTS) * 2 * Math.PI)]
  const on = ([x, y]: Vec2): Vec2 => [at[0] + radius * x, at[1] + radius * y]
  return Array.from({ length: SEGMENTS }, (_, i) => ({ a: on(unit(i)), b: on(unit(i + 1)), na: unit(i), nb: unit(i + 1) }))
}

/** Keeps the part of a convex outline behind the cut, and runs the new edge around any hole it passes through. */
function cutSides(sides: readonly Side[], holes: readonly ShownCylinder[], { through, toward }: Cut): Side[] {
  const ahead = (p: Vec2) => dot(minus(p, through), toward)
  const kept: Side[] = []
  let leaves: Vec2 | undefined
  let returns: Vec2 | undefined
  for (const side of sides) {
    const [da, db] = [ahead(side.a), ahead(side.b)]
    const u = da / (da - db)
    const crossing: Vec2 = [side.a[0] + (side.b[0] - side.a[0]) * u, side.a[1] + (side.b[1] - side.a[1]) * u]
    if (da <= 0 && db <= 0) kept.push(side)
    else if (da <= 0) {
      kept.push({ ...side, b: crossing })
      leaves = crossing
    } else if (db <= 0) {
      kept.push({ ...side, a: crossing })
      returns = crossing
    }
  }
  if (!leaves || !returns) return kept

  // From here on, u runs along the cut and v runs back into the part.
  const length = Math.hypot(...minus(returns, leaves))
  const along: Vec2 = [(returns[0] - leaves[0]) / length, (returns[1] - leaves[1]) / length]
  const from = leaves
  const place = (u: number, v: number): Vec2 => [from[0] + along[0] * u - toward[0] * v, from[1] + along[1] * u - toward[1] * v]
  const edge: Side[] = []
  let u = 0
  const straight = (to: number) => {
    edge.push({ a: place(u, 0), b: place(to, 0), na: toward, nb: toward, cut: true })
    u = to
  }
  const crossed = holes
    .map(({ top, radius }) => ({ u: dot(minus(top, from), along), ahead: ahead(top), radius }))
    .filter((h) => Math.abs(h.ahead) < h.radius)
    .sort((a, b) => a.u - b.u)
  for (const hole of crossed) {
    const half = Math.sqrt(hole.radius ** 2 - hole.ahead ** 2)
    straight(hole.u - half)
    const last = Math.atan2(hole.ahead, half)
    const first = Math.PI - last
    const step = (i: number) => {
      const angle = first + ((last - first) * i) / SEGMENTS
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      const normal: Vec2 = [-(along[0] * c - toward[0] * s), -(along[1] * c - toward[1] * s)]
      return { p: place(hole.u + hole.radius * c, -hole.ahead + hole.radius * s), normal }
    }
    for (let i = 0; i < SEGMENTS; i++) {
      const [a, b] = [step(i), step(i + 1)]
      edge.push({ a: a.p, b: b.p, na: a.normal, nb: b.normal })
    }
    u = hole.u + half
  }
  straight(length)
  // The kept sides start somewhere on the outline. The new edge goes in where they leave it.
  const at = kept.findIndex((s) => s.b === leaves)
  return [...kept.slice(0, at + 1), ...edge, ...kept.slice(at + 1)]
}

export class Mesher {
  private positions: number[] = []
  private normals: number[] = []

  triangle(points: readonly [number, number, number][], normals: readonly [number, number, number][]) {
    const [a, b, c] = points as [[number, number, number], [number, number, number], [number, number, number]]
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const [nx, ny, nz] = normals[0] as [number, number, number]
    const facing = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz
    for (const i of facing < 0 ? [0, 2, 1] : [0, 1, 2]) {
      this.positions.push(...(points[i] as [number, number, number]))
      this.normals.push(...(normals[i] as [number, number, number]))
    }
  }

  /** A wall between two edges, one at each height. */
  wall(top: Side, bottom: Side, z0: number, z1: number, inward = false) {
    const s = inward ? -1 : 1
    const [na, nb] = [[s * top.na[0], s * top.na[1], 0], [s * top.nb[0], s * top.nb[1], 0]] as [[number, number, number], [number, number, number]]
    const [a0, b0, a1, b1] = [[...bottom.a, z0], [...bottom.b, z0], [...top.a, z1], [...top.b, z1]] as [number, number, number][]
    if (!a0 || !b0 || !a1 || !b1) return
    this.triangle([a0, b0, b1], [na, nb, nb])
    this.triangle([a0, b1, a1], [na, nb, na])
  }

  cap(outline: readonly Vec2[], holes: readonly (readonly Vec2[])[], z: number, up: 1 | -1) {
    const vectors = (points: readonly Vec2[]) => points.map(([x, y]) => new THREE.Vector2(x, y))
    const loops = [outline, ...holes]
    const all = loops.flat()
    for (const face of THREE.ShapeUtils.triangulateShape(vectors(outline), holes.map(vectors))) {
      const normal: [number, number, number] = [0, 0, up]
      this.triangle(face.map((i) => [...(all[i] as Vec2), z] as [number, number, number]), [normal, normal, normal])
    }
  }

  /** Both faces of a plate, with the walls of the holes between them. */
  bored(over: readonly Vec2[], under: readonly Vec2[], holes: readonly ShownCylinder[], z0: number, z1: number) {
    const rings = holes.map((h) => ({ top: roundSides(h.top, h.radius), bottom: roundSides(h.bottom, h.radius) }))
    for (const { top, bottom } of rings) top.forEach((s, i) => { this.wall(s, bottom[i] as Side, z0, z1, true) })
    const start = (list: readonly Side[]) => list.map((s) => s.a)
    if (over.length < 3) return
    this.cap(over, rings.map((r) => start(r.top)), z1, 1)
    this.cap(under, rings.map((r) => start(r.bottom)), z0, -1)
  }

  get empty() { return this.positions.length === 0 }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    return g
  }
}

export type Solid = { body: THREE.BufferGeometry; section?: THREE.BufferGeometry }

function extrude(sides: Side[], holes: readonly ShownCylinder[], z0: number, z1: number, cut?: Cut): Solid {
  const outline = cut ? cutSides(sides, holes, cut) : sides
  const inside = cut ? holes.filter((h) => dot(minus(h.top, cut.through), cut.toward) <= -h.radius) : holes
  const [body, section] = [new Mesher(), new Mesher()]
  // Where a hole on the cut leans, the cut runs around the other end of it at the bottom.
  const leans = cut && holes.some((h) => h.top[0] !== h.bottom[0] || h.top[1] !== h.bottom[1])
  const under = leans ? cutSides(sides, holes.map((h) => ({ ...h, top: h.bottom })), cut) : outline
  const foot = under.length === outline.length ? under : outline
  outline.forEach((side, i) => { (side.cut ? section : body).wall(side, foot[i] as Side, z0, z1) })
  const start = (list: readonly Side[]) => list.map((s) => s.a)
  body.bored(start(outline), start(foot), inside, z0, z1)
  return { body: body.geometry(), ...(!section.empty && { section: section.geometry() }) }
}

/** A flat plate with holes. The holes may lean, because each end has its own center. */
export function plate(outline: readonly Vec2[], holes: readonly ShownCylinder[], z0: number, height: number, cut?: Cut): Solid {
  return extrude(flatSides(outline), holes, z0, z0 + height, cut)
}

/** A plate whose curved sides stay smooth. `under` is its outline at the bottom, where that differs because a wall leans. */
export function curvedPlate(outline: readonly Vec2[], z0: number, height: number, options: { under?: readonly Vec2[] | undefined; holes?: readonly ShownCylinder[]; cut?: Cut | undefined } = {}): Solid {
  const { under, holes = [], cut } = options
  const top = flatSides(outline, true)
  if (!under) return extrude(top, holes, z0, z0 + height, cut)
  if (under.length !== outline.length) throw new Error('Both ends of a wall need the same number of points')
  const body = new Mesher()
  const bottom = flatSides(under, true)
  top.forEach((side, i) => { body.wall(side, bottom[i] as Side, z0, z0 + height) })
  body.bored(outline, under, holes, z0, z0 + height)
  return { body: body.geometry() }
}

/** Bows the underside of a plate, so that it rests on two edges and arches by `rise` between them. Or the top, which then dips as far. */
export function bow(outline: readonly Vec2[], holes: readonly ShownCylinder[], z0: number, height: number, rise: number, top = false): Solid {
  const steps = 24
  const fine = outline.flatMap((a, i) => {
    const b = outline[(i + 1) % outline.length] as Vec2
    return Array.from({ length: steps }, (_, n): Vec2 => [a[0] + ((b[0] - a[0]) * n) / steps, a[1] + ((b[1] - a[1]) * n) / steps])
  })
  const half = Math.max(...outline.map(([x]) => Math.abs(x)))
  const solid = extrude(flatSides(fine, true), holes, z0, z0 + height)
  const at = solid.body.getAttribute('position')
  const [face, by] = top ? [z0 + height, -rise] : [z0, rise]
  for (let i = 0; i < at.count; i++) if (Math.abs(at.getZ(i) - face) < 1e-4) at.setZ(i, face + by * (1 - (at.getX(i) / half) ** 2))
  return solid
}

/** A length of a round part that lies along the bench. `center` is how far each end is off the axis: sideways, toward the viewer, and up. */
export type Round = { u: readonly [number, number]; radius: readonly [number, number]; center: readonly [Vec2, Vec2] }

/** Round lengths end to end about one axis. `along` points down the axis, `side` across it. The cut takes away everything on that side. */
export function shaft(lengths: readonly Round[], along: Vec2, side: Vec2, cut = false): Solid {
  type P = [number, number, number]
  const place = (u: number, s: number, z: number): P => [along[0] * u + side[0] * s, along[1] * u + side[1] * s, z]
  const [from, sweep] = cut ? [Math.PI, Math.PI] : [0, 2 * Math.PI]
  const angle = (i: number) => from + (sweep * i) / SEGMENTS
  const [body, section] = [new Mesher(), new Mesher()]
  for (const { u, radius, center } of lengths) {
    const on = (end: 0 | 1, i: number): P => place(u[end], center[end][0] + radius[end] * Math.sin(angle(i)), center[end][1] + radius[end] * Math.cos(angle(i)))
    const out = (i: number): P => place(0, Math.sin(angle(i)), Math.cos(angle(i)))
    for (let i = 0; i < SEGMENTS; i++) {
      const [n, m] = [out(i), out(i + 1)]
      body.triangle([on(0, i), on(0, i + 1), on(1, i + 1)], [n, m, m])
      body.triangle([on(0, i), on(1, i + 1), on(1, i)], [n, m, n])
      for (const end of [0, 1] as const) {
        const face = place(end ? 1 : -1, 0, 0)
        body.triangle([place(u[end], ...center[end]), on(end, i), on(end, i + 1)], [face, face, face])
      }
    }
    if (cut) {
      const [a, b, c, d] = [on(0, 0), on(1, 0), on(1, SEGMENTS), on(0, SEGMENTS)]
      const face = place(0, 1, 0)
      section.triangle([a, b, c], [face, face, face])
      section.triangle([a, c, d], [face, face, face])
    }
  }
  return { body: body.geometry(), ...(cut && { section: section.geometry() }) }
}

/** A tube that lies along the bench. `up` is how far each end of its bore is above its axis, and `tilt` how much further out the top of its first end is than the bottom. */
export type Tube = { u: readonly [number, number]; radius: number; bore: number; up: readonly [number, number]; tilt?: number }

/** A tube, with the wall of its bore by itself, so that this can have a darker color. The cut takes away everything on the side that `side` points to. */
export function tube({ u, radius, bore, up, tilt = 0 }: Tube, along: Vec2, side: Vec2, cut = false): Solid & { lining: THREE.BufferGeometry } {
  type P = [number, number, number]
  const place = (a: number, s: number, z: number): P => [along[0] * a + side[0] * s, along[1] * a + side[1] * s, z]
  const [from, sweep] = cut ? [Math.PI, Math.PI] : [0, 2 * Math.PI]
  const [body, section, lining] = [new Mesher(), new Mesher(), new Mesher()]
  const turn = (i: number): Vec2 => { const a = from + (sweep * i) / SEGMENTS; return [Math.sin(a), Math.cos(a)] }
  const on = (end: 0 | 1, r: number, middle: number, i: number): P => { const [s, c] = turn(i); const z = middle + r * c; return place(u[end] - (end ? 0 : (tilt / 2) * (z / radius)), r * s, z) }
  const outer = (end: 0 | 1, i: number) => on(end, radius, 0, i)
  const inner = (end: 0 | 1, i: number) => on(end, bore, up[end], i)
  const out = (i: number, way: 1 | -1): P => { const [s, c] = turn(i); return place(0, way * s, way * c) }
  for (let i = 0; i < SEGMENTS; i++) {
    for (const [mesh, ring, way] of [[body, outer, 1], [lining, inner, -1]] as const) {
      const [n, m] = [out(i, way), out(i + 1, way)]
      mesh.triangle([ring(0, i), ring(0, i + 1), ring(1, i + 1)], [n, m, m])
      mesh.triangle([ring(0, i), ring(1, i + 1), ring(1, i)], [n, m, n])
    }
    for (const end of [0, 1] as const) {
      const face = place(end ? 1 : -1, 0, 0)
      body.triangle([outer(end, i), outer(end, i + 1), inner(end, i + 1)], [face, face, face])
      body.triangle([outer(end, i), inner(end, i + 1), inner(end, i)], [face, face, face])
    }
  }
  if (cut) for (const i of [0, SEGMENTS]) {
    const face = place(0, 1, 0)
    section.triangle([outer(0, i), outer(1, i), inner(1, i)], [face, face, face])
    section.triangle([outer(0, i), inner(1, i), inner(0, i)], [face, face, face])
  }
  return { body: body.geometry(), lining: lining.geometry(), ...(cut && { section: section.geometry() }) }
}

/** One height of an upright round part. `tilt` is how much higher its right side is than its left. */
export type Ring = { z: number; at: Vec2; radius: number; tilt?: number }

/**
 * An upright round part built from rings, so that it can bend or lean. With a cut, its middle has to stay
 * on the cut, and the half on the side that `toward` points to is taken away.
 */
export function column(rings: readonly Ring[], cut?: Cut): Solid {
  type P = [number, number, number]
  const start = cut ? Math.atan2(cut.toward[1], cut.toward[0]) + Math.PI / 2 : 0
  const sweep = cut ? Math.PI : 2 * Math.PI
  const unit = (i: number): Vec2 => [Math.cos(start + (sweep * i) / SEGMENTS), Math.sin(start + (sweep * i) / SEGMENTS)]
  const [body, section] = [new Mesher(), new Mesher()]
  const on = ({ z, at, radius, tilt = 0 }: Ring, i: number): P => {
    const [c, s] = unit(i)
    return [at[0] + radius * c, at[1] + radius * s, z + (tilt / 2) * (c * RIGHT[0] + s * RIGHT[1])]
  }
  const middle = ({ z, at }: Ring): P => [...at, z]
  rings.slice(1).forEach((upper, n) => {
    const lower = rings[n] as Ring
    // Where it grows wider or narrower, the surface also faces down or up.
    const [out, down] = [upper.z - lower.z, upper.radius - lower.radius]
    const slope = Math.hypot(out, down) || 1
    const facing = (i: number): P => { const [c, s] = unit(i); return down ? [(c * out) / slope, (s * out) / slope, -down / slope] : [c, s, 0] }
    for (let i = 0; i < SEGMENTS; i++) {
      const [a, b] = [facing(i), facing(i + 1)]
      body.triangle([on(lower, i), on(lower, i + 1), on(upper, i + 1)], [a, b, b])
      body.triangle([on(lower, i), on(upper, i + 1), on(upper, i)], [a, b, a])
    }
    if (!cut) return
    const face: P = [...cut.toward, 0]
    const [a, b, c, d] = [on(lower, 0), on(lower, SEGMENTS), on(upper, SEGMENTS), on(upper, 0)]
    section.triangle([a, b, c], [face, face, face])
    section.triangle([a, c, d], [face, face, face])
  })
  for (const [ring, up] of [[rings[0], -1], [rings.at(-1), 1]] as const) {
    if (!ring) continue
    for (let i = 0; i < SEGMENTS; i++) body.triangle([middle(ring), on(ring, i), on(ring, i + 1)], [[0, 0, up], [0, 0, up], [0, 0, up]])
  }
  return { body: body.geometry(), ...(cut && { section: section.geometry() }) }
}

/** The same surface in strips across the view, each `wide`, so that it can be bent without its triangles showing. */
export function strips(from: THREE.BufferGeometry, wide: number): THREE.BufferGeometry {
  type Corner = [number, number, number, number, number, number]
  const [position, normal] = [from.getAttribute('position'), from.getAttribute('normal')]
  const [positions, normals]: [number[], number[]] = [[], []]
  const across = (c: Corner) => c[0] * RIGHT[0] + c[1] * RIGHT[1]
  const add = (...corners: Corner[]) => { for (const c of corners) { positions.push(c[0], c[1], c[2]); normals.push(c[3], c[4], c[5]) } }
  /** What is left of a flat shape on one side of a line across the view. */
  const side = (shape: Corner[], u: number, right: boolean): Corner[] => shape.flatMap((a, i) => {
    const b = shape[(i + 1) % shape.length] as Corner
    const [da, db] = [across(a) - u, across(b) - u]
    const inside = right ? da >= 0 : da <= 0
    const crosses = (da < 0 && db > 0) || (da > 0 && db < 0)
    const k = da / (da - db)
    return [...(inside ? [a] : []), ...(crosses ? [a.map((v, n) => v + ((b[n] as number) - v) * k) as Corner] : [])]
  })
  for (let i = 0; i < position.count; i += 3) {
    const corner = (n: number): Corner => [position.getX(n), position.getY(n), position.getZ(n), normal.getX(n), normal.getY(n), normal.getZ(n)]
    const shape = [corner(i), corner(i + 1), corner(i + 2)]
    const us = shape.map(across)
    const [first, last] = [Math.floor(Math.min(...us) / wide + 1e-6), Math.ceil(Math.max(...us) / wide - 1e-6) - 1]
    if (last <= first) { add(...shape); continue }
    for (let s = first; s <= last; s++) {
      const cutOff = side(side(shape, s * wide, true), (s + 1) * wide, false)
      for (let n = 2; n < cutOff.length; n++) add(cutOff[0] as Corner, cutOff[n - 1] as Corner, cutOff[n] as Corner)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return g
}

/** Up to this much of a bend, an outline is taken for a curve. */
const SMOOTH = Math.cos((35 * Math.PI) / 180)

/**
 * A solid turned about an upright axis. `outline` is what is to the right of that axis: how far out, and how high, counterclockwise.
 * With a cut, the half on the side that `toward` points to is taken away, and `back` moves the cut face away from there by a hair.
 */
export function lathe(outline: readonly Vec2[], [x, y]: Vec2, cut?: Cut, back = 0): Solid {
  type P = [number, number, number]
  const start = cut ? Math.atan2(cut.toward[1], cut.toward[0]) + Math.PI / 2 : 0
  const sweep = cut ? Math.PI : 2 * Math.PI
  const unit = (i: number): Vec2 => [Math.cos(start + (sweep * i) / SEGMENTS), Math.sin(start + (sweep * i) / SEGMENTS)]
  const [body, section] = [new Mesher(), new Mesher()]
  const edges = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length] as Vec2
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return { a, b, out: [(b[1] - a[1]) / long, (a[0] - b[0]) / long] as Vec2 }
  })
  const blend = (p: Vec2, q: Vec2 | undefined): Vec2 => {
    if (!q || dot(p, q) < SMOOTH) return p
    const long = Math.hypot(p[0] + q[0], p[1] + q[1])
    return [(p[0] + q[0]) / long, (p[1] + q[1]) / long]
  }
  const on = (i: number, [r, z]: Vec2): P => { const [c, s] = unit(i); return [x + r * c, y + r * s, z] }
  const facing = (i: number, [r, z]: Vec2): P => { const [c, s] = unit(i); return [r * c, r * s, z] }
  edges.forEach(({ a, b, out }, k) => {
    if (a[0] < 1e-9 && b[0] < 1e-9) return
    const [na, nb] = [blend(out, edges.at(k - 1)?.out), blend(out, edges[(k + 1) % edges.length]?.out)]
    for (let i = 0; i < SEGMENTS; i++) {
      if (a[0] > 1e-9) body.triangle([on(i, a), on(i + 1, a), on(i + 1, b)], [facing(i, na), facing(i + 1, na), facing(i + 1, nb)])
      if (b[0] > 1e-9) body.triangle([on(i, a), on(i + 1, b), on(i, b)], [facing(i, na), facing(i + 1, nb), facing(i, nb)])
    }
  })
  if (cut) {
    const face: P = [...cut.toward, 0]
    const faces = THREE.ShapeUtils.triangulateShape(outline.map(([r, z]) => new THREE.Vector2(r, z)), [])
    for (const side of [0, SEGMENTS]) for (const f of faces) {
      section.triangle(f.map((n): P => { const [px, py, pz] = on(side, outline[n] as Vec2); return [px - cut.toward[0] * back, py - cut.toward[1] * back, pz] }), [face, face, face])
    }
  }
  return { body: body.geometry(), ...(cut && { section: section.geometry() }) }
}

/** Several solids as one, such as the lengths of a part that has holes of different depths. */
export function together(list: readonly Solid[]): Solid {
  const faces = list.flatMap(({ section }) => (section ? [section] : []))
  return { body: mergeGeometries(list.map((s) => s.body)), ...(faces.length && { section: mergeGeometries(faces) }) }
}

/** The height of a face at a place on it: how far across the view, from -1 to 1, and how far out, from 0 to 1. */
export type Height = (across: number, out: number) => number

/**
 * A round plate whose faces need not be flat or level. `lean` is how far its top edge is past its bottom
 * edge. The cut runs through its middle, across the view.
 */
export function disc({ radius, bore = 0, top, bottom, lean = [0, 0] }: { radius: number; /** The radius of a hole through the middle. */ bore?: number | undefined; top: Height; bottom: Height; lean?: Vec2 }, cut?: Cut): Solid {
  type P = [number, number, number]
  const rings = 12
  const start = cut ? Math.atan2(cut.toward[1], cut.toward[0]) + Math.PI / 2 : 0
  const sweep = cut ? Math.PI : 2 * Math.PI
  const unit = (i: number): Vec2 => [Math.cos(start + (sweep * i) / SEGMENTS), Math.sin(start + (sweep * i) / SEGMENTS)]
  const [body, section] = [new Mesher(), new Mesher()]
  const inner = bore / radius
  const share = (n: number) => inner + ((1 - inner) * n) / rings
  const at = (face: Height, x: number, y: number) => face(x * RIGHT[0] + y * RIGHT[1], Math.hypot(x, y))
  const on = (up: 1 | -1, i: number, n: number): P => {
    const [x, y] = unit(i).map((c) => c * share(n)) as [number, number]
    return [radius * x + (up * lean[0]) / 2, radius * y + (up * lean[1]) / 2, at(up > 0 ? top : bottom, x, y)]
  }
  const normal = (up: 1 | -1, i: number, n: number): P => {
    const [x, y] = unit(i).map((c) => c * share(n)) as [number, number]
    const face = up > 0 ? top : bottom
    const slope = ([dx, dy]: Vec2) => (at(face, x + dx, y + dy) - at(face, x - dx, y - dy)) / (0.02 * radius)
    const [sx, sy] = [slope([0.01, 0]), slope([0, 0.01])]
    const long = Math.hypot(sx, sy, 1)
    return [(-up * sx) / long, (-up * sy) / long, up / long]
  }
  for (const up of [1, -1] as const) {
    for (let n = 0; n < rings; n++) {
      for (let i = 0; i < SEGMENTS; i++) {
        const corners = [[i, n + 1], [i + 1, n + 1], [i + 1, n], [i, n]] as const
        const [p, q, r, s] = corners.map(([a, b]) => on(up, a, b)) as [P, P, P, P]
        const [np, nq, nr, ns] = corners.map(([a, b]) => normal(up, a, b)) as [P, P, P, P]
        body.triangle([p, q, r], [np, nq, nr])
        if (n > 0 || bore) body.triangle([p, r, s], [np, nr, ns])
      }
    }
  }
  for (let i = 0; i < SEGMENTS; i++) {
    const [a, b]: [P, P] = [[...unit(i), 0], [...unit(i + 1), 0]]
    const [p, q, r, s] = [on(-1, i, rings), on(-1, i + 1, rings), on(1, i + 1, rings), on(1, i, rings)]
    body.triangle([p, q, r], [a, b, b])
    body.triangle([p, r, s], [a, b, a])
    if (!bore) continue
    const [na, nb]: [P, P] = [[-a[0], -a[1], 0], [-b[0], -b[1], 0]]
    const [e, f, g, h] = [on(-1, i, 0), on(-1, i + 1, 0), on(1, i + 1, 0), on(1, i, 0)]
    body.triangle([f, e, h], [nb, na, na])
    body.triangle([f, h, g], [nb, na, nb])
  }
  if (cut) {
    const face: P = [...cut.toward, 0]
    // Down one side of the cut to the middle, and out along the other.
    const along = [...Array.from({ length: rings + 1 }, (_, n) => [0, rings - n] as const), ...Array.from({ length: rings + 1 }, (_, n) => [SEGMENTS, n] as const)]
    along.slice(1).forEach(([i, n], k) => {
      const [j, m] = along[k] as (typeof along)[number]
      // From one side to the other there is nothing to cut.
      if (i !== j) return
      const [p, q, r, s] = [on(-1, j, m), on(-1, i, n), on(1, i, n), on(1, j, m)]
      section.triangle([p, q, r], [face, face, face])
      section.triangle([p, r, s], [face, face, face])
    })
  }
  return { body: body.geometry(), ...(cut && { section: section.geometry() }) }
}

/** A round patch that lies on a face, however that face leans or bends. In a dark color it reads as a hole in it. */
export function patch(at: Vec2, radius: number, face: (x: number, y: number) => number): Solid {
  type P = [number, number, number]
  const body = new Mesher()
  const on = (i: number): P => {
    const [x, y] = [at[0] + radius * Math.cos((i * Math.PI) / 16), at[1] + radius * Math.sin((i * Math.PI) / 16)]
    return [x, y, face(x, y)]
  }
  for (let i = 0; i < 32; i++) body.triangle([[...at, face(...at)], on(i), on(i + 1)], [[0, 0, 1], [0, 0, 1], [0, 0, 1]])
  return { body: body.geometry() }
}

/** A straight length of one outline, drawn across the axis: sideways first, then up. */
export function rail(outline: readonly Vec2[], u: readonly [number, number], along: Vec2, side: Vec2, hole?: readonly Vec2[]): THREE.BufferGeometry {
  const path = (points: readonly Vec2[]) => points.map(([x, y]) => new THREE.Vector2(x, y))
  const shape = new THREE.Shape(path(outline))
  if (hole) shape.holes.push(new THREE.Path(path(hole)))
  const g = new THREE.ExtrudeGeometry(shape, { depth: u[1] - u[0], bevelEnabled: false })
  // Runs back from the far end, which keeps the three directions right-handed so that light falls on the right side.
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...side, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-along[0], -along[1], 0))
  return g.applyMatrix4(m).translate(along[0] * u[1], along[1] * u[1], 0)
}

/** Flat four-sided shapes, for tints that need no light. */
export function sheets(list: readonly (readonly [Point, Point, Point, Point])[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([a, b, c, d]) => [...a, ...b, ...c, ...a, ...c, ...d]), 3))
  return g
}

/** A band between two outlines, standing on `z0`. */
export function band(outer: readonly Vec2[], inner: readonly Vec2[], z0: number, height: number): THREE.BufferGeometry {
  const path = (points: readonly Vec2[]) => points.map(([x, y]) => new THREE.Vector2(x, y))
  const shape = new THREE.Shape(path(outer))
  shape.holes.push(new THREE.Path(path(inner)))
  return new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).translate(0, 0, z0)
}

/** An upright pin. Nothing is left of it if the cut takes it away. */
export function pin(at: Vec2, radius: number, z0: number, height: number, cut?: Cut): Solid | undefined {
  if (radius <= 0 || (cut && dot(minus(at, cut.through), cut.toward) >= radius)) return undefined
  const whole = cut && dot(minus(at, cut.through), cut.toward) <= -radius
  return extrude(roundSides(at, radius), [], z0, z0 + height, whole ? undefined : cut)
}

/** A leaning rod between two points, for axes. */
export function rod(a: readonly [number, number, number], b: readonly [number, number, number], radius: number): THREE.BufferGeometry {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
  const g = new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 12)
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())
  return g.applyQuaternion(turn).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
}

/** A flat shape with a little height, for tinted zones. Points in front of the cut are dropped. */
export function slab(points: readonly Vec2[], z0: number, height: number, cut?: Cut): THREE.BufferGeometry | undefined {
  // Where it is cut it has a wall like any other, because that is the side that is looked at.
  const sides = cut ? cutSides(flatSides(points), [], cut).map((s) => ({ ...s, cut: false })) : flatSides(points)
  return sides.length > 2 ? extrude(sides, [], z0, z0 + height).body : undefined
}

type Point = readonly [number, number, number]
type Segment = readonly [Point, Point]

/** A line along an outline at one height. */
export function rim(points: readonly Vec2[], z: number, closed: boolean): Segment[] {
  return points.flatMap(([x, y], i): Segment[] => {
    const next = points[i + 1] ?? (closed ? points[0] : undefined)
    return next ? [[[x, y, z], [...next, z]]] : []
  })
}

/** The edges of an upright wall: along its foot, along its top, and up every corner that is not part of a curve. */
export function frame(points: readonly Vec2[], z0: number, z1: number, closed: boolean): Segment[] {
  const corner = (i: number) => {
    const [before, at, after] = [points[i - 1] ?? (closed ? points.at(-1) : undefined), points[i], points[i + 1] ?? (closed ? points[0] : undefined)]
    if (!before || !at || !after) return true
    const [a, b] = [minus(at, before), minus(after, at)]
    return dot(a, b) < 0.9 * Math.hypot(...a) * Math.hypot(...b)
  }
  const up = points.flatMap(([x, y], i): Segment[] => (corner(i) ? [[[x, y, z0], [x, y, z1]]] : []))
  return [...rim(points, z0, closed), ...rim(points, z1, closed), ...up]
}

/** Thin lines that look the same from every side. Each is two crossed ribbons, which is far quicker to build than a tube. */
export function wires(segments: readonly Segment[], width = 0.55): THREE.BufferGeometry {
  const at: number[] = []
  const [along, one, other] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (const [a, b] of segments) {
    along.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    one.set(0, 0, 1)
    if (Math.abs(along.z) > 0.9) one.set(1, 0, 0)
    other.crossVectors(along, one).setLength(width / 2)
    one.crossVectors(other, along).setLength(width / 2)
    for (const { x, y, z } of [one, other]) {
      const [p, q, r, s] = [[a[0] - x, a[1] - y, a[2] - z], [a[0] + x, a[1] + y, a[2] + z], [b[0] + x, b[1] + y, b[2] + z], [b[0] - x, b[1] - y, b[2] - z]] as const
      at.push(...p, ...q, ...r, ...p, ...r, ...s)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  return g
}
