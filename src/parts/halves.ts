import type { Control, Cradle, CylinderPattern, Half, Part, SizeLimits, Vec2 } from '../engine'
import { flatness, squareTo } from './callouts'
import { outlineOf } from './built'

/*
 * One half of a housing that closes around something round, such as the motor of a drill. It is drawn looking at the
 * face where it meets the other half, with the groove in that face. The other half is its mirror image.
 */

export type HalfRecipe = {
  id: string
  thickness: SizeLimits
  /** For every surface that no other frame is on. */
  profile: number
  half: Half
  /** The groove: how far along the barrel it runs, how high its axis is, and its true radius. */
  cradle: { from: number; to: number; at: number; radius: number }
  /** The two holes that hold the half in line, in the order they do that: where they are, their size, and how far the second may be from its place. */
  holes: { at: readonly [Vec2, Vec2]; size: SizeLimits; square: number; apart: number }
  /** On the groove. */
  controls: Control[]
}

/** How many places around the groove are measured, from one of its rims to the other. */
const STATIONS = 13
export const [FIRST, SECOND, CRADLE] = ['first-hole', 'second-hole', 'cradle'] as const

export function moldedHalf({ id, thickness, profile, half, cradle, holes, controls }: HalfRecipe): Part {
  const { barrel, grip } = half
  const low = cradle.at - barrel.wide / 2
  if (cradle.radius >= Math.min(barrel.wide / 2, thickness.min)) throw new Error(`The groove in ${id} goes through its wall`)
  if (cradle.from < barrel.from || cradle.to > barrel.to || cradle.from >= cradle.to) throw new Error(`The groove in ${id} runs past the end of its barrel`)
  const [first, last] = [grip[0], grip.at(-1)]
  if (!first || !last || grip.length < 4 || [first, last].some(([x, y]) => Math.abs(y - low) > 1e-9 || x < barrel.from || x > barrel.to) || first[0] >= last[0]) {
    throw new Error(`The grip of ${id} starts and ends on the underside of its barrel, at ${low}, and goes around counterclockwise`)
  }
  const r = holes.size.max / 2
  const { cap, grip: hanging } = piecesOf({ half, cradle })
  for (const at of holes.at) if (!within(cap, at, r) && !within(hanging, at, r)) throw new Error(`The hole at ${at.join(', ')} is not in the solid part of ${id}`)
  const hole = (name: string, at: Vec2): CylinderPattern => ({ kind: 'cylinders', id: name, material: 'internal', centers: [at], size: holes.size, statedCount: 1, squareTo: 'face' })
  const onSize = (control: Control): Control => ({ ...control, target: { ...control.target, attach: 'size' }, segments: control.segments.map((s) => ({ ...s, diameter: true })) })
  return {
    id,
    features: [
      { kind: 'plane', id: 'face', normal: 'z' }, hole(FIRST, holes.at[0]), hole(SECOND, holes.at[1]),
      { kind: 'cradle', id: CRADLE, at: cradle.at, from: cradle.from, to: cradle.to, radius: cradle.radius, stations: STATIONS },
    ],
    datumFeatures: [{ letter: 'A', feature: 'face', attach: 'surface' }, { letter: 'B', feature: FIRST, attach: 'size' }, { letter: 'C', feature: SECOND, attach: 'size' }],
    seating: ['A', 'B', 'C'],
    thickness,
    controls: [
      flatness('face', 0.05), onSize(squareTo(FIRST, holes.square, 'A')),
      { id: `position-${SECOND}`, characteristic: 'position', target: { feature: SECOND, attach: 'size' }, segments: [{ value: holes.apart, diameter: true, datums: [{ letter: 'A' }, { letter: 'B' }] }], composite: false },
      ...controls,
    ],
    looks: { general: profile, half: { barrel: { ...barrel }, grip: [...grip] } },
  }
  function within(outline: readonly Vec2[], [x, y]: Vec2, clear: number): boolean {
    return Array.from({ length: 24 }, (_, i): Vec2 => [x + clear * Math.cos((i / 12) * Math.PI), y + clear * Math.sin((i / 12) * Math.PI)]).every((p) => around(outline, p))
  }
}

/** Whether a place is inside an outline, which can have dents. */
export function around(outline: readonly Vec2[], [x, y]: Vec2): boolean {
  let inside = false
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length] as Vec2
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside
  })
  return inside
}

export type HalfBody = { half: Half; cradle: Cradle; high: number; holes: readonly CylinderPattern[]; general: number }

/** The half that a part is, or nothing if it is not one. */
export function halfOf({ looks, features, thickness }: Part): HalfBody | undefined {
  const cradle = features.find((f): f is Cradle => f.kind === 'cradle')
  if (!looks || !('half' in looks) || !cradle || !thickness) return undefined
  return { half: looks.half, general: looks.general, cradle, high: (thickness.min + thickness.max) / 2, holes: features.filter((f): f is CylinderPattern => f.kind === 'cylinders') }
}

type Outlined = { half: Half; cradle: Pick<Cradle, 'at' | 'from'> }

/** All of it, seen from its open face. */
export function silhouetteOf({ half: { barrel, grip }, cradle: { at } }: Outlined): Vec2[] {
  const [low, high] = [at - barrel.wide / 2, at + barrel.wide / 2]
  return outlineOf({ from: 0, to: 1, corners: [[barrel.from, low, barrel.round], ...grip, [barrel.to, low, 0], [barrel.to, high, 0], [barrel.from, high, barrel.round]] })
}

/** What is solid all the way through: the back of the barrel, and the grip. The rest of the barrel has the groove in it. */
export function piecesOf({ half: { barrel, grip }, cradle: { at, from } }: Outlined): { cap: Vec2[]; grip: Vec2[] } {
  const [low, high] = [at - barrel.wide / 2, at + barrel.wide / 2]
  const solid = (corners: readonly (readonly [number, number, number])[]) => outlineOf({ from: 0, to: 1, corners })
  return {
    cap: solid([[barrel.from, low, barrel.round], [from, low, 0], [from, high, 0], [barrel.from, high, barrel.round]]),
    grip: solid(grip.map(([x, y, r], i) => [x, y, i === 0 || i === grip.length - 1 ? 0 : r])),
  }
}

/**
 * The barrel cut across, looking along the groove from its open end: sideways from its axis, with the top of the housing
 * to the right, and then up, with the open face at 0. `arc` is the groove from the right rim to the left one.
 */
export const acrossBarrel = (wide: number, high: number, arc: readonly Vec2[]): Vec2[] => [[-wide / 2, -high], [wide / 2, -high], [wide / 2, 0], ...arc, [-wide / 2, 0]]

/** A half circle below the open face, from its right end to its left one. `radiusAt` takes how far around it is, from 0 to 1. */
export const halfCircle = (radiusAt: (share: number) => number, points = 60): Vec2[] => Array.from({ length: points + 1 }, (_, i): Vec2 => {
  const [a, r] = [(i / points) * Math.PI, radiusAt(i / points)]
  // Exactly level at both ends, or the walls beside it would have a sliver of a step.
  return [i === points ? -r : i === 0 ? r : r * Math.cos(a), i === 0 || i === points ? 0 : -r * Math.sin(a)]
})
