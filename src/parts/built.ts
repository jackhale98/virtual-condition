import type { Control, Layer, Opening, Part, SizeLimits, Vec2 } from '../engine'
import { flatness, onAxis, profile, squareTo } from './callouts'

/*
 * A part made from pieces. One recipe gives the engine its features and datums, the drawing its views and
 * dimensions, and the bench its solid. A new part is then a few lines in a puzzle file and no new code.
 */

export type BuiltBore = { id: string; at: Vec2; size: SizeLimits; /** The letter, if this bore is a datum. */ datum?: string | undefined; controls: Control[] }
export type Recipe = {
  id: string
  /** From the seating face up. The first one is the outline that the part sits against its stops with. */
  layers: readonly Layer[]
  thickness: SizeLimits
  /** The letters of the face, of the side along its bottom and of the one along its left, in the order that it seats on them. A, B and C if they are left out. */
  letters?: { face: string; long: string; end: string } | undefined
  /** The side across from the long one, where that is a datum as well: its letter, and the profile that places it. */
  behind?: { letter: string; profile: number } | undefined
  /** For every surface that no other frame is on. */
  profile: number
  bores: readonly BuiltBore[]
  /** Holes and pockets that are only drawn, because the general profile holds them well enough. */
  openings?: readonly Opening[] | undefined
  /** The frames on the seating face, or on the thickness behind it, where those are the player's. The face is flat within 0.05 otherwise. */
  face?: Control[] | undefined
}

/** A flat part on its face, against its bottom side and then its left side. All its bores go right through. */
export function builtPart({ id, layers, thickness, letters = { face: 'A', long: 'B', end: 'C' }, behind, profile: general, bores, openings = [], face }: Recipe): Part {
  const [base] = layers
  if (!base || !('corners' in base)) throw new Error(`${id} needs an outline with corners first`)
  const corners = base.corners.map(([x, y]): Vec2 => [x, y])
  const [w, h] = [0, 1].map((k) => Math.max(...corners.map((c) => c[k as 0 | 1]))) as [number, number]
  const [first] = corners
  if (first?.[0] !== 0 || first[1] !== 0) throw new Error(`The outline of ${id} starts where its two datum sides meet, at 0, 0`)
  for (const b of bores) if (!inside(outlineOf(base), b.at)) throw new Error(`Bore ${b.id} is outside ${id}`)
  const top = Math.max(...layers.map((l) => l.to))
  for (const opening of openings) {
    const { at: [x, y], from, to } = opening
    if (from >= to || to > top) throw new Error(`The opening at ${x}, ${y} goes from ${from} to ${to}, which is not inside ${id}`)
    const beside = layers.filter((l) => l.from < to && l.to > from).map((l) => share(l, opening))
    if (beside.some((s) => s > 0 && s < 1)) throw new Error(`The opening at ${x}, ${y} goes over the edge of a piece of ${id}. It has to be inside a piece, or clear of it`)
    if (!beside.includes(1)) throw new Error(`The opening at ${x}, ${y} is outside ${id}`)
  }
  const { face: A, long: B, end: C } = letters
  const datums = [
    { letter: A, feature: 'face', attach: 'surface' as const }, { letter: B, feature: 'long-stop', attach: 'surface' as const }, { letter: C, feature: 'end-stop', attach: 'surface' as const },
    ...(behind ? [{ letter: behind.letter, feature: 'behind', attach: 'surface' as const }] : []),
    ...bores.flatMap((b) => (b.datum ? [{ letter: b.datum, feature: b.id, attach: 'size' as const }] : [])),
  ].sort((a, b) => (a.letter < b.letter ? -1 : 1))
  if (new Set(datums.map((d) => d.letter)).size < datums.length) throw new Error(`Two datums of ${id} have the same letter`)
  /** How much of a side is flat, where the corner at its far end is rounded. */
  const flat = (at: 0 | 1, long: number) => { const end = Math.max(...outlineOf(base).filter((p) => Math.abs(p[at ? 0 : 1]) < 1e-9).map((p) => p[at])); return end < long - 1e-9 ? { flat: end } : {} }
  return {
    id,
    features: [
      face ? { kind: 'slab', id: 'face', size: thickness } : { kind: 'plane', id: 'face', normal: 'z' },
      { kind: 'plane', id: 'long-stop', normal: 'y', length: w, ...flat(0, w) },
      { kind: 'plane', id: 'end-stop', normal: 'x', length: h, ...flat(1, h) },
      ...(behind ? [{ kind: 'plane' as const, id: 'behind', normal: 'y' as const, length: w, behind: 'long-stop' }] : []),
      ...bores.map((b) => ({ kind: 'cylinders' as const, id: b.id, material: 'internal' as const, centers: [b.at], size: b.size, statedCount: 1, squareTo: 'face' })),
      { kind: 'edge', id: 'edge', stations: corners.slice(1), squareTo: 'face' },
    ],
    datumFeatures: datums,
    seating: [A, B, C],
    thickness,
    looks: { layers: [...layers], ...(openings.length && { openings }) },
    controls: [
      ...(face ? [] : [flatness('face', 0.05)]), squareTo('long-stop', 0.05, A), squareTo('end-stop', 0.05, A, B), profile('edge', general, A, B, C),
      ...(behind ? [profile('behind', behind.profile, A, B, C)] : []),
      ...bores.flatMap((b) => b.controls), ...(face ?? []),
    ],
  }
}

/** The openings that go through a piece. Those beside it do not. */
export const openingsIn = (layer: Layer, openings: readonly Opening[]): readonly Opening[] => openings.filter((o) => share(layer, o) === 1)
/** How much of the edge of an opening is inside the outline of a piece, from 0 to 1. */
function share(layer: Layer, { at: [x, y], radius }: Opening): number {
  const outline = outlineOf(layer)
  const around = Array.from({ length: 48 }, (_, i) => (i / 24) * Math.PI)
  return around.filter((a) => inside(outline, [x + radius * Math.cos(a), y + radius * Math.sin(a)])).length / around.length
}

/** What is left of a part where it is cut open along its length: from where to where, and between which heights above its seating face. */
export function cutAcross(part: Part, y: number): { x: Vec2; z: Vec2 }[] {
  const cutOpen = (list: readonly Opening[]) => list.flatMap(({ at, radius, from, to }) => { const half = Math.sqrt(Math.max(0, radius ** 2 - (at[1] - y) ** 2)); return half > 0 ? [{ x: [at[0] - half, at[0] + half] as Vec2, from, to }] : [] })
  return (layersOf(part) ?? []).flatMap((layer) => {
    const openings = cutOpen(openingsIn(layer, openingsOf(part)))
    const outline = outlineOf(layer)
    const xs = outline.flatMap((a, i) => { const b = outline[(i + 1) % outline.length] as Vec2; return (a[1] <= y) === (b[1] <= y) ? [] : [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])] })
    if (xs.length < 2) return []
    const heights = [...new Set([layer.from, layer.to, ...openings.flatMap((o) => [o.from, o.to]).filter((z) => z > layer.from && z < layer.to)])].sort((a, b) => a - b)
    return heights.slice(1).flatMap((to, i) => {
      const from = heights[i] as number
      let spans: Vec2[] = [[Math.min(...xs), Math.max(...xs)]]
      for (const o of openings) if (o.from <= from && o.to >= to) spans = spans.flatMap(([a, b]): Vec2[] => (o.x[1] <= a || o.x[0] >= b ? [[a, b]] : [[a, o.x[0]], [o.x[1], b]])).filter(([a, b]) => b - a > 1e-6)
      return spans.map((x) => ({ x, z: [from, to] as Vec2 }))
    })
  })
}

/** A plain housing with a collar around each of two bores, for the handbook. The first is datum D. */
export function housingWithTwoBores({ id, size, at: [one, two], first, controls }: { id: string; size: SizeLimits; at: readonly [Vec2, Vec2]; first: { position: number; perpendicularity: number }; controls: Control[] }): Part {
  const radius = size.max / 2 + 5
  const [w, h] = [Math.max(one[0], two[0]) + radius + 8, Math.max(one[1], two[1]) + radius + 8]
  return builtPart({
    id, thickness: { min: 19.8, max: 20.2 }, profile: 0.6,
    layers: [{ corners: [[0, 0, 0], [w, 0, 10], [w, h, 10], [0, h, 10]], from: 0, to: 14 }, { round: one, radius, from: 14, to: 20 }, { round: two, radius, from: 14, to: 20 }],
    bores: [
      { id: 'first', at: one, size, datum: 'D', controls: [onAxis('first', first.position, 'A', 'B', 'C'), { ...squareTo('first', first.perpendicularity, 'A'), target: { feature: 'first', attach: 'size' }, segments: [{ value: first.perpendicularity, diameter: true, datums: [{ letter: 'A' }] }] }] },
      { id: 'second', at: two, size, controls },
    ],
  })
}

export const layersOf = ({ looks }: Part): readonly Layer[] | undefined => (looks && 'layers' in looks ? looks.layers : undefined)
export const openingsOf = ({ looks }: Part): readonly Opening[] => (looks && 'openings' in looks ? looks.openings ?? [] : [])
export const isBuilt = (part: Part): boolean => layersOf(part) !== undefined

const ARC = 8
/** The outline of a layer as points, with its corners rounded. It runs counterclockwise. */
export function outlineOf(layer: Layer): Vec2[] {
  if ('round' in layer) {
    const [x, y] = layer.round
    return Array.from({ length: 72 }, (_, i): Vec2 => [x + layer.radius * Math.cos((i / 36) * Math.PI), y + layer.radius * Math.sin((i / 36) * Math.PI)])
  }
  const { corners } = layer
  return corners.flatMap(([x, y, radius], i): Vec2[] => {
    if (!radius) return [[x, y]]
    const toward = ([px, py]: readonly [number, number, number]): Vec2 => { const d = Math.hypot(px - x, py - y); return [(px - x) / d, (py - y) / d] }
    const [before, after] = [corners.at(i - 1), corners[(i + 1) % corners.length]]
    if (!before || !after) return []
    const [a, b] = [toward(before), toward(after)]
    const half = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / 2
    // The middle of the arc is on the line that halves the corner.
    const along = Math.hypot(a[0] + b[0], a[1] + b[1])
    const reach = radius / Math.sin(half)
    const middle: Vec2 = [x + ((a[0] + b[0]) / along) * reach, y + ((a[1] + b[1]) / along) * reach]
    const touch = radius / Math.tan(half)
    const angle = ([dx, dy]: Vec2) => Math.atan2(y + dy * touch - middle[1], x + dx * touch - middle[0])
    const from = angle(a)
    const sweep = ((angle(b) - from + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
    return Array.from({ length: ARC + 1 }, (_, n): Vec2 => [middle[0] + radius * Math.cos(from + (sweep * n) / ARC), middle[1] + radius * Math.sin(from + (sweep * n) / ARC)])
  })
}

/** Whether a place is inside an outline that has no dents. */
const inside = (outline: readonly Vec2[], [x, y]: Vec2): boolean => outline.every(([ax, ay], i) => {
  const [bx, by] = outline[(i + 1) % outline.length] as Vec2
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= -1e-9
})
