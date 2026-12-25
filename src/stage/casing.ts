import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../engine'
import { type Casing, cutFaces, filled, type Turn, WIND_FROM, WIND_TO, windAt, type Winds } from '../parts/casing'
import { Mesher, type Solid } from './solids'
import type { Bed, P3 } from './turning'

/*
 * What turns about an axis that lies along the bench, or is turned about one: housings, with a channel around them if
 * they have one, and wheels with blades. All of it is as drawn, around an axis at height `axis` of its bed.
 */

const ROUND = 72
/** Where a surface has a channel in it, it is made of pieces this long, so that the ones inside of the channel can be left out. */
const FINE = 0.9
/** Up to this much of a bend, an outline is taken for a curve. */
const SMOOTH = Math.cos((32 * Math.PI) / 180)

type Corner = { u: number; r: number; off: Vec2; n: Vec2 }

/** The pieces of an outline, with which way each faces at both of its ends: along the axis, and out. */
function facets(points: readonly Turn[], fine: number | undefined): (readonly [Corner, Corner])[] {
  const edges = points.slice(1).flatMap((b, i) => {
    const a = points[i] as Turn
    const long = Math.hypot(b.u - a.u, b.r - a.r)
    return long < 1e-9 ? [] : [{ a, b, long, n: [-(b.r - a.r) / long, (b.u - a.u) / long] as Vec2 }]
  })
  const blend = (p: Vec2, q: Vec2 | undefined): Vec2 => { if (!q || p[0] * q[0] + p[1] * q[1] < SMOOTH) return p; const v: Vec2 = [p[0] + q[0], p[1] + q[1]]; const long = Math.hypot(...v); return [v[0] / long, v[1] / long] }
  return edges.flatMap(({ a, b, long, n }, i) => {
    const [from, to] = [blend(n, i ? edges[i - 1]?.n : undefined), blend(n, edges[i + 1]?.n)]
    const parts = fine === undefined ? 1 : Math.max(1, Math.ceil(long / fine))
    const [p, q] = [a.off ?? [0, 0], b.off ?? [0, 0]]
    const at = (k: number): Corner => { const t = k / parts; const mix = (x: number, y: number) => x + (y - x) * t; return { u: mix(a.u, b.u), r: mix(a.r, b.r), off: [mix(p[0], q[0]), mix(p[1], q[1])], n: [mix(from[0], to[0]), mix(from[1], to[1])] } }
    return Array.from({ length: parts }, (_, k) => [at(k), at(k + 1)] as const)
  })
}

/** How far out an outline is at this place along the axis. */
export function reachOf(points: readonly Turn[], u: number): number | undefined {
  const all = points.slice(1).flatMap((b, i) => { const a = points[i] as Turn; return u < Math.min(a.u, b.u) || u > Math.max(a.u, b.u) || a.u === b.u ? [] : [a.r + ((b.r - a.r) * (u - a.u)) / (b.u - a.u)] })
  return all.length ? Math.max(...all) : undefined
}

/** A housing. With `cut` the half nearer the viewer is taken away, and `back` moves the cut face away from there by a hair. */
export function cased(casing: Casing, bed: Bed, cut = false, back = 0): Solid {
  const { outside, inside, scroll } = casing
  const { along, side, axis } = bed
  const place = (u: number, s: number, z: number): P3 => [along[0] * u + side[0] * s, along[1] * u + side[1] * s, axis + z]
  const way = (u: number, s: number, z: number): P3 => [along[0] * u + side[0] * s, along[1] * u + side[1] * s, z]
  // From the top toward the viewer, and all the way round. What is away from the viewer is the second half of that.
  const [from, steps] = cut ? [Math.PI, ROUND / 2] : [0, ROUND]
  const angle = (i: number) => from + (i * 2 * Math.PI) / ROUND
  const body = new Mesher()
  const loop = [...outside, ...[...inside].reverse(), outside[0] as Turn]
  const pieces = facets(loop, scroll && FINE)
  for (let i = 0; i < steps; i++) {
    const turns = [angle(i), angle(i + 1)].map((a): Vec2 => [Math.sin(a), Math.cos(a)]) as [Vec2, Vec2]
    const channel = scroll && windAt(scroll, 2 * Math.PI - angle(i + 0.5))
    for (const [a, b] of pieces) {
      if (channel && Math.hypot((a.u + b.u) / 2 - channel.u, (a.r + b.r) / 2 - channel.r) < channel.size) continue
      const on = ({ u, r, off }: Corner, [s, c]: Vec2) => place(u, off[0] + r * s, off[1] + r * c)
      const facing = ({ n: [nu, nr] }: Corner, [s, c]: Vec2) => way(nu, nr * s, nr * c)
      const [p, q] = turns
      if (a.r > 1e-6) body.triangle([on(a, p), on(a, q), on(b, q)], [facing(a, p), facing(a, q), facing(b, q)])
      if (b.r > 1e-6) body.triangle([on(a, p), on(b, q), on(b, p)], [facing(a, p), facing(b, q), facing(b, p)])
    }
  }
  if (scroll) wind(body, casing, scroll, { place, way }, cut)
  if (!cut) return { body: body.geometry() }
  const section = new Mesher()
  const { solid, open } = cutFaces(casing)
  const face = way(0, 1, 0)
  for (const [a, b, c, d] of filled(solid, open)) {
    const [p, q, r, t] = [a, b, c, d].map(([u, z]) => place(u, -back, z)) as [P3, P3, P3, P3]
    section.triangle([p, q, r], [face, face, face])
    section.triangle([p, r, t], [face, face, face])
  }
  return { body: body.geometry(), section: section.geometry() }
}

/** The channel around it, and the pipe that it leaves by. */
function wind(body: Mesher, { outside, inside }: Casing, scroll: Winds, { place, way }: Record<'place' | 'way', (u: number, s: number, z: number) => P3>, cut: boolean): void {
  const AROUND = 40
  const [first, last] = cut ? [0, Math.PI] : [WIND_FROM, WIND_TO]
  const steps = Math.round((last - first) / (Math.PI / 32))
  const around = (k: number): Vec2 => { const a = (k * 2 * Math.PI) / AROUND; return [Math.cos(a), Math.sin(a)] }
  /** A point of the wall, by where the channel is and how far around that. `more` is the thickness of the wall, or nothing for the inside of it. */
  const on = (theta: number, k: number, more: number) => {
    const { u, r, size } = windAt(scroll, theta) as { u: number; r: number; size: number }
    const [c, s] = around(k)
    const [at, out] = [u + (size + more) * c, r + (size + more) * s]
    const [across, up] = [-Math.sin(theta), Math.cos(theta)]
    return { at, out, p: place(at, out * across, out * up), n: way(c, s * across, s * up) }
  }
  for (const more of cut ? [scroll.wall, 0] : [scroll.wall]) for (let i = 0; i < steps; i++) for (let k = 0; k < AROUND; k++) {
    const [t0, t1] = [i, i + 1].map((n) => first + ((last - first) * n) / steps) as [number, number]
    const [a, b, c, d] = [on(t0, k, more), on(t0, k + 1, more), on(t1, k + 1, more), on(t1, k, more)]
    // Nothing of it is in the middle of the housing, where the wheel is, and what is inside of the metal can't be seen.
    const [u, r] = [(a.at + c.at) / 2, (a.out + c.out) / 2]
    const [hole, skin] = [reachOf(inside, u), reachOf(outside, u)]
    if (hole !== undefined && r < hole) continue
    if (more && skin !== undefined && r < skin - 0.5) continue
    const turn = (n: P3): P3 => (more ? n : [-n[0], -n[1], -n[2]])
    body.triangle([a.p, b.p, c.p], [turn(a.n), turn(b.n), turn(c.n)])
    body.triangle([a.p, c.p, d.p], [turn(a.n), turn(c.n), turn(d.n)])
  }
  if (cut) return
  // It leaves in front, straight up. Its end is open, and one can look a little way into it.
  const { u, r, size } = windAt(scroll, WIND_TO) as { u: number; r: number; size: number }
  const [wide, lip, flange] = [size + scroll.wall, size + scroll.wall + 3.5, 5]
  const point = (radius: number, k: number, z: number): P3 => { const [c, s] = around(k); return place(u + radius * c, r + radius * s, z) }
  const facing = (k: number, by: 1 | -1): P3 => { const [c, s] = around(k); return way(by * c, by * s, 0) }
  const [up, down]: [P3, P3] = [[0, 0, 1], [0, 0, -1]]
  const walls: [number, number, number, 1 | -1][] = [[wide, 0, scroll.out - flange, 1], [lip, scroll.out - flange, scroll.out, 1], [size, scroll.out - 14, scroll.out, -1]]
  const faces: [number, number, number, P3][] = [[wide, lip, scroll.out - flange, down], [size, lip, scroll.out, up], [0, size, scroll.out - 14, up]]
  for (let k = 0; k < AROUND; k++) {
    for (const [radius, z0, z1, by] of walls) {
      body.triangle([point(radius, k, z0), point(radius, k + 1, z0), point(radius, k + 1, z1)], [facing(k, by), facing(k + 1, by), facing(k + 1, by)])
      body.triangle([point(radius, k, z0), point(radius, k + 1, z1), point(radius, k, z1)], [facing(k, by), facing(k + 1, by), facing(k, by)])
    }
    for (const [r0, r1, z, n] of faces) {
      body.triangle([point(r0, k, z), point(r1, k, z), point(r1, k + 1, z)], [n, n, n])
      if (r0) body.triangle([point(r0, k, z), point(r1, k + 1, z), point(r0, k + 1, z)], [n, n, n])
    }
  }
  // The start of the channel has an end of its own.
  const start = windAt(scroll, WIND_FROM) as { u: number; r: number; size: number }
  const [across, high] = [-Math.sin(WIND_FROM), Math.cos(WIND_FROM)]
  const cap = way(0, high, -across)
  for (let k = 0; k < AROUND; k++) body.triangle([place(start.u, start.r * across, start.r * high), on(WIND_FROM, k, scroll.wall).p, on(WIND_FROM, k + 1, scroll.wall).p], [cap, cap, cap])
}

/** A wheel with blades between what is in the middle of it and their tips. Both lines run from where the air comes in, or leaves, to the wide end of the wheel. */
export type Bladed = {
  /** How far along the axis and how far out, at as many places on both. */
  hub: readonly Vec2[]
  tip: readonly Vec2[]
  count: number
  /** How far a blade has turned by its narrow end, and by its wide end, in radians. */
  sweep: Vec2
  thick: number
}

/** The blades of a wheel, each a thin sheet with an edge at its tip. */
export function blades({ hub, tip, count, sweep, thick }: Bladed, { along, side, axis }: Bed): Solid {
  const [LONG, HIGH] = [12, 3]
  const mesh = new Mesher()
  const on = (line: readonly Vec2[], t: number): Vec2 => {
    const at = t * (line.length - 1)
    const i = Math.min(line.length - 2, Math.floor(at))
    const [a, b] = [line[i], line[i + 1]] as [Vec2, Vec2]
    return [a[0] + (b[0] - a[0]) * (at - i), a[1] + (b[1] - a[1]) * (at - i)]
  }
  const turned = (t: number) => sweep[0] * (1 - t) ** 1.7 + sweep[1] * t ** 2.2
  const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  for (let n = 0; n < count; n++) {
    const start = (n * 2 * Math.PI) / count
    /** On one side of the blade: how far along it, and how far from the hub to the tip. */
    const at = (i: number, k: number, face: 1 | -1): P3 => {
      const t = i / LONG
      const [p, q] = [on(hub, t), on(tip, t)]
      const [u, r] = [p[0] + (q[0] - p[0]) * (k / HIGH), p[1] + (q[1] - p[1]) * (k / HIGH)]
      const a = start + turned(t) + (face * thick) / 2 / Math.max(4, r)
      return [along[0] * u + side[0] * r * Math.sin(a), along[1] * u + side[1] * r * Math.sin(a), axis + r * Math.cos(a)]
    }
    const quad = (a: P3, b: P3, c: P3, d: P3) => { const n = cross(minus(b, a), minus(d, a)); const m = n.some((v) => Math.abs(v) > 1e-9) ? n : cross(minus(c, b), minus(d, b)); mesh.triangle([a, b, c], [m, m, m]); mesh.triangle([a, c, d], [m, m, m]) }
    for (let i = 0; i < LONG; i++) {
      for (const face of [1, -1] as const) for (let k = 0; k < HIGH; k++) quad(at(i, k, face), at(i + 1, k, face), at(i + 1, k + 1, face), at(i, k + 1, face))
      quad(at(i, HIGH, 1), at(i + 1, HIGH, 1), at(i + 1, HIGH, -1), at(i, HIGH, -1))
    }
    quad(at(0, 0, 1), at(0, HIGH, 1), at(0, HIGH, -1), at(0, 0, -1))
  }
  return { body: mesh.geometry() }
}

/** Several of these as one, without their cut faces. */
export const joined = (list: readonly Solid[]): Solid => ({ body: mergeGeometries(list.map((s) => s.body)) })
