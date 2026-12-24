import type { Layer, Opening, SlabState, Vec2 } from '../engine'
import type { Height } from './solids'
import { onBench } from './view'

/**
 * A round plate with one face to look at. A cover lies on the bench with its sealing face up, and a housing
 * comes down on it. A spacer stands on a surface plate, and an indicator goes across its top. All in mm.
 */
export type SlabBody = {
  form: 'cover' | 'spacer'
  radius: number
  thickness: number
  /** What it goes on instead of a surface plate: how high that is, how wide, and how far above it the part waits. */
  on?: { height: number; radius: number; waits: number } | undefined
  /** The radius of a hole through its middle, and smaller ones that nothing goes through. */
  bore?: number | undefined
  drilled?: readonly { at: Vec2; radius: number }[] | undefined
  /** A part made from pieces, which is not round. Its length goes across the view, and `radius` is half of that. */
  pieces?: { layers: readonly Layer[]; openings: readonly Opening[]; size: Vec2; /** Whether it lies the other way round, with the far side of the drawing toward the viewer. */ turned?: boolean | undefined } | undefined
  color?: string | undefined
}

/** Heights on the stage: the surface plate, how far a spacer waits above it, the housing and its neck, how far it waits above a cover, and the box. */
export const SLAB = { plate: 8, float: 15, housing: 10, neck: 13, above: 46, crate: 4 } as const

/** Where a spacer stands, above the bench. */
export const slabFloor = ({ form, on }: SlabBody): number => on?.height ?? (form === 'spacer' ? SLAB.plate : 0)
export const slabWaits = ({ form, on }: SlabBody): number => on?.waits ?? (form === 'spacer' ? SLAB.float : 0)
/** Whether the part shows its face first, and then turns over to go on what it is for. */
export const turnsOver = ({ form, on }: SlabBody): boolean => form === 'cover' && on !== undefined
/** Where a place on the drawing of a part made from pieces is on the bench. The drawing looks at its face, so it lies with that up. */
export const lieDown = ({ size: [w, h], turned }: { size: Vec2; turned?: boolean | undefined }) => ([x, y]: Vec2): Vec2 => onBench(turned ? [w / 2 - x, h / 2 - y] : [x - w / 2, y - h / 2])
/** Where an indicator stays on a part that turns under it, as a share of its radius. What it is held by is in the way of the middle. */
export const BESIDE = 0.8
/** How high the face is at a place beside its middle, once the part has turned this far. */
export const faceAt = (face: Height, u: number, turn: number): number => face(u * Math.cos(turn), Math.abs(u))

export type SlabShape = ReturnType<typeof slabShape>

/**
 * A smooth face through heights at five even places across. What is the same on both sides goes all the way
 * round, so a bent plate is a shallow bowl. The rest rises from one side to the other.
 */
export function faceThrough(heights: readonly number[]): Height {
  const [a, b, m, d, e] = heights as [number, number, number, number, number]
  const [near, far] = [(b + d) / 2 - m, (a + e) / 2 - m]
  const fourth = (far / 4 - near) / (3 / 16)
  const second = far - fourth
  const [half, whole] = [(d - b) / 2, (e - a) / 2]
  const cubed = (whole / 2 - half) / (3 / 8)
  const first = whole - cubed
  return (u, r) => m + second * r ** 2 + fourth * r ** 4 + first * u + cubed * u ** 3
}

export const flatAt = (z: number): Height => () => z

/** Every error is drawn `factor` times as large, measured from a perfect part of the middle size. */
export function slabShape(body: SlabBody, factor: number) {
  const { form, thickness } = body
  /** How high something this far from the back of the part is drawn. */
  const height = (size: number) => thickness + factor * (size - thickness)
  /** The two faces as drawn, above whatever the part stands on, and the height of the highest place on top. */
  const faces = ({ face, back }: SlabState): { top: Height; bottom: Height; high: number } => {
    if (form === 'spacer') return { top: faceThrough(face.map(height)), bottom: flatAt(0), high: height(Math.max(...face)) }
    // The engine rests a cover on its own face. Here it lies the other way up, on its back.
    const high = height(Math.max(...back))
    return { top: faceThrough(face.map((f) => high - factor * f)), bottom: faceThrough(back.map((b) => high - height(b))), high }
  }
  return { body, factor, height, faces, length: (real: number) => factor * real }
}

const FACTORS = [100, 50, 20, 10, 5, 2, 1]
/** The largest factor at which errors this large still look like the same part. */
export const slabFactor = (reach: number): number => FACTORS.find((k) => k * reach <= 5 + 1e-9) ?? 1
