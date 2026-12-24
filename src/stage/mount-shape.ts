import { type Axis, type CylinderState, enclosing, poseFor, type Sides, type Skew, type Vec2 } from '../engine'
import { outlineOf } from '../parts/built'
import type { BuiltRest } from './built-scenery'
import { along, BUILT_HEIGHTS, type BuiltBody, type BuiltShape, builtShape } from './built-shape'
import type { ShownCylinder } from './exaggerate'
import type { Point3 } from './stage'

/*
 * A bracket that is measured one way and used another. Its sides are off, so in each of the two it lies a
 * little differently: whatever it is pushed against first decides how it is turned. All of that is worked
 * out here as it is drawn, with the same rule as the engine has for real errors.
 *
 * Places are on the drawing: x along the long side, y along the end, z up from the seating face.
 */

/** Heights on the stage in mm, measured from the bench mat. */
export const MOUNT = BUILT_HEIGHTS

export type MountShape = BuiltShape & { sides: Sides; /** How much of the long side is straight, and how much of the end. */ flat: Vec2; /** The size of the pin, and how large it is drawn. */ pin: number; /** How high the stops of the fixture are: almost as high as the bracket, so that a gap behind it shows. */ stops: number }
/** How the sides of a part are off, as drawn. `behind` is how far out the side across from the long one is, which only counts where that is a datum. */
export type Off = Skew & { behind?: number }
/** Small turns about x, y and z, as drawn, in radians. */
export type Turn = readonly [number, number, number]
/** A bracket as it was made: how its sides are off, and its hole, all as drawn. The hole is where it is on the bracket itself. */
export type Made = { skew: Off; hole: ShownCylinder }

const FACTORS = [100, 50, 40, 30, 20, 10, 5, 2, 1]

/** Stops as high as a part like this would hide it. */
const TALL = 60

/** How far a place is from the nearest edge. */
const clearOf = (outline: readonly Vec2[], [x, y]: Vec2) => Math.min(...outline.map(([ax, ay], i) => {
  const [bx, by] = outline[(i + 1) % outline.length] ?? [ax, ay]
  const [u, v] = [bx - ax, by - ay]
  const k = Math.min(1, Math.max(0, ((x - ax) * u + (y - ay) * v) / (u * u + v * v || 1)))
  return Math.hypot(ax + k * u - x, ay + k * v - y)
}))

/** The pin is drawn at its own size, and everything that is off by a little is drawn off by as much as the metal around the hole has room for. */
export function mountShape(body: BuiltBody, sides: Sides, pin: number, zone: number, behind = 0): MountShape {
  const [bore] = body.bores
  if (!bore) throw new Error('A bracket has a hole')
  const room = Math.min(...body.layers.map((layer) => clearOf(outlineOf(layer), bore.at)))
  // How large the hole is, how far off in its zone, how far the sides can throw that, and how far in the nearest side can be.
  const off = (bore.size.max - pin + zone) / 2 + 2 * sides.long.within + sides.end.within + behind
  const factor = FACTORS.find((k) => pin / 2 + k * off < room - 0.5) ?? 1
  const shape = builtShape(body, factor, pin)
  return { ...shape, stops: MOUNT.base + (shape.depth > TALL ? 0.4 * shape.depth : shape.depth - 0.6), sides, flat: [sides.long.length, sides.end.length], pin }
}

const times = ({ long, end, turn, behind = 0 }: Off, by: number): Off => ({ long: long * by, end: end * by, turn: turn * by, ...(behind && { behind: behind * by }) })
export const drawnSkew = ({ factor }: MountShape, skew: Off): Off => times(skew, factor)
/** How the bracket is turned once it has been pushed against its supports in this order. */
export const drawnTurn = ({ factor, sides }: MountShape, skew: Skew, order: readonly Axis[]): Turn => poseFor(sides, times(skew, factor), order).turn

export function turned([x, y, z]: Point3, [a, b, c]: Turn): Point3 {
  const angle = Math.hypot(a, b, c)
  if (angle < 1e-12) return [x, y, z]
  const [u, v, w] = [a / angle, b / angle, c / angle]
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const k = (u * x + v * y + w * z) * (1 - cos)
  return [x * cos + (v * z - w * y) * sin + u * k, y * cos + (w * x - u * z) * sin + v * k, z * cos + (u * y - v * x) * sin + w * k]
}

/** How far from its corner a side that is off still takes the rounding beside it along. */
const FADE = 14
/** Where a point of the outline is at some height, once the two sides are off. */
function offBy({ depth, flat, body }: MountShape, { long, end, turn, behind = 0 }: Off, [x, y]: Vec2, z: number): Vec2 {
  const [onLong, onEnd] = [Math.max(0, 1 - y / FADE), Math.max(0, 1 - x / FADE)]
  const onBehind = behind && Math.max(0, 1 - (body.size[1] - y) / (body.size[1] / 2))
  return [x + onEnd * ((end * z) / depth + (turn * y) / flat[1]), y + onLong * ((long * z) / depth) + onBehind * behind]
}

/** The outline of the whole bracket with its two sides as they were made. Cut open, it has one outline, halfway up. */
export function madeOutlines(shape: MountShape, skew: Off, cut: boolean): NonNullable<BuiltRest['outlines']> {
  return shape.body.layers.map((layer) => {
    const at = (z: number) => outlineOf(layer).map((p) => shape.toStage(offBy(shape, skew, p, z)))
    return cut ? { top: at((layer.from + layer.to) / 2) } : { top: at(layer.to), under: at(layer.from) }
  })
}

/**
 * How far the bracket goes along x, y and z to touch each of its three supports with whatever comes first. `far` pushes
 * the side behind against a support there, in place of the long side.
 */
export function contact(shape: MountShape, skew: Off, turn: Turn, far = false): Point3 {
  const { depth, flat: [w, h], body: { size: [, deep] } } = shape
  const least = (k: 0 | 1 | 2, points: readonly Vec2[], heights: readonly number[]) =>
    -Math.min(...points.flatMap((p) => heights.map((z) => turned([...offBy(shape, skew, p, z), z], turn)[k])))
  const face: Vec2[] = shape.body.layers.slice(0, 1).flatMap(outlineOf)
  const behind = () => deep - Math.max(...face.flatMap((p) => [0, depth].map((z) => turned([...offBy(shape, skew, p, z), z], turn)[1])))
  return [least(0, [[0, 0], [0, h]], [0, depth]), far ? behind() : least(1, [[0, 0], [w, 0]], [0, depth]), least(2, face, [0])]
}

/** Where a place on the bracket is, once that is turned and moved. */
export const placed = (p: Point3, turn: Turn, shift: Point3): Point3 => {
  const [x, y, z] = turned(p, turn)
  return [x + shift[0], y + shift[1], z + shift[2]]
}

/**
 * The hole on the bracket itself, for an axis that has to be in this place once the bracket is turned and moved.
 * `ends` are how far the top and the bottom of that axis are from where they belong, as drawn.
 */
export function holeIn(shape: MountShape, size: number, ends: readonly [Vec2, Vec2], turn: Turn, shift: Point3): ShownCylinder {
  const { body, depth } = shape
  const [x, y] = body.bores[0]?.at ?? [0, 0]
  const back: Turn = [-turn[0], -turn[1], -turn[2]]
  const [a, b] = ([[ends[1], 0], [ends[0], depth]] as const).map(([[dx, dy], z]) => turned([x + dx - shift[0], y + dy - shift[1], z - shift[2]], back)) as [Point3, Point3]
  const at = (z: number): Vec2 => { const u = (z - a[2]) / (b[2] - a[2]); return shape.toStage([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]) }
  return { top: at(depth), bottom: at(0), radius: (shape.pin + shape.factor * (size - shape.pin)) / 2 }
}

/** One bracket as the engine made it: how its sides are off, and where its hole is on the wing, against where it belongs. */
export function madeFor(shape: MountShape, { state: { size }, skew, ends }: { state: Pick<CylinderState, 'size'>; skew: Skew; ends: readonly [Vec2, Vec2] }): Made {
  const drawn = drawnSkew(shape, skew)
  const [top, bottom] = ends.map(([x, y]): Vec2 => [x * shape.factor, y * shape.factor]) as [Vec2, Vec2]
  return { skew: drawn, hole: holeIn(shape, size, [top, bottom], [0, 0, 0], contact(shape, drawn, [0, 0, 0])) }
}

/** Where the hole is on the stage at one height of the bracket, from 0 to 1. */
export function holeAt({ depth, toStage, body }: MountShape, { hole }: Made, turn: Turn, shift: Point3, u: number): Point3 {
  const [sx, sy] = along(hole, u)
  // Back from the stage to the drawing.
  const [x, y] = [body.size[0] / 2 - sy, sx + body.size[1] / 2]
  const at = placed([x, y, u * depth], turn, shift)
  return [...toStage([at[0], at[1]]), at[2]]
}

/** Where the largest pin through some holes goes, and how large it is. The holes are given at both their ends. */
export function pinThrough(holes: readonly (readonly [Vec2, Vec2])[], radius: number): { at: Vec2; radius: number } {
  const { center, radius: off } = enclosing(holes.flat())
  return { at: center, radius: radius - off }
}

export type Line = { at: Vec2; through: number; /** How far into the next one its tip gets, from 0 to 1. */ deep: number }

/**
 * Where a pin goes that is too large for the row: as near to the best place for all of them as the first bracket that it
 * meets still lets it. Each hole is given at its top and at its bottom.
 */
export function pinStops(all: readonly [readonly [Vec2, Vec2], readonly [Vec2, Vec2]], radius: number, pin: number): Line {
  const [first, second] = all
  /** How far a pin in this place gets into a hole before it meets metal. */
  const into = ([top, bottom]: readonly [Vec2, Vec2], [x, y]: Vec2) => {
    const clear = (u: number) => Math.hypot(top[0] + (bottom[0] - top[0]) * u - x, top[1] + (bottom[1] - top[1]) * u - y) <= radius - pin + 1e-6
    return Array.from({ length: 101 }, (_, i) => i / 100).find((u) => !clear(u)) ?? 1
  }
  const [own, best] = [pinThrough([first], radius), pinThrough(all, radius)]
  if (own.radius < pin - 1e-6) return { at: best.at, through: 0, deep: into(first, best.at) }
  const at = (u: number): Vec2 => [own.at[0] + (best.at[0] - own.at[0]) * u, own.at[1] + (best.at[1] - own.at[1]) * u]
  const clears = (u: number) => first.every((end) => Math.hypot(end[0] - at(u)[0], end[1] - at(u)[1]) <= radius - pin)
  let [low, high] = [0, 1]
  if (clears(1)) low = 1
  for (let i = 0; i < 30 && low < 1; i++) { const middle = (low + high) / 2; if (clears(middle)) low = middle; else high = middle }
  return { at: at(low), through: 1, deep: into(second, at(low)) }
}
