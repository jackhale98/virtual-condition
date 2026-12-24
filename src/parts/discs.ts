import type { Control, CylinderPattern, Part, SizeLimits, Vec2 } from '../engine'
import { flatness } from './callouts'

const about = (size: number, by: number): SizeLimits => ({ min: size - by, max: size + by })
const outside = (size: number, thickness: SizeLimits, squareToFace: string): CylinderPattern =>
  ({ kind: 'cylinders', id: 'outside', material: 'external', centers: [[0, 0]], size: about(size, 0.3), height: thickness, statedCount: 1, squareTo: squareToFace })
const upright = (value: number): Control =>
  ({ id: 'perpendicularity-outside', characteristic: 'perpendicularity', target: { feature: 'outside', attach: 'size' }, segments: [{ value, diameter: true, datums: [{ letter: 'A' }] }], composite: false })

/** A round cover. Its sealing face is datum A. Frames on `face` point at that face, or at the thickness behind it. */
export function roundCover({ id, size, controls }: { id: string; size: SizeLimits; controls: Control[] }): Part {
  return {
    id,
    features: [{ kind: 'slab', id: 'face', size }, outside(80, size, 'face')],
    datumFeatures: [{ letter: 'A', feature: 'face', attach: 'surface' }],
    seating: ['A'],
    thickness: size,
    controls: [upright(0.2), ...controls],
  }
}

/** Holes evenly spaced on a circle. `turned` is how far round the first one is, in degrees. */
export type HoleCircle = { count: number; on: number; size: number; turned?: number | undefined }

const ringOf = ({ count, on, size, turned = 0 }: HoleCircle) => Array.from({ length: count }, (_, i) => {
  const a = (turned / 180 + (2 * i) / count) * Math.PI
  return { at: [(on / 2) * Math.cos(a), (on / 2) * Math.sin(a)] as Vec2, radius: size / 2 }
})

type Spacer = { id: string; size: SizeLimits; across?: number | undefined; holes?: readonly HoleCircle[] | undefined; controls: Control[] }

/**
 * A round spacer or a disc. It stands on its bottom face, datum A. Frames on `top` point at the face opposite, or at
 * the thickness. One hole on a circle of no size is in the middle. With holes, the outside is datum B, because they
 * are measured from the middle of the disc as well.
 */
export function roundSpacer({ id, size, across = 40, holes, controls }: Spacer): Part {
  return {
    id,
    features: [{ kind: 'plane', id: 'bottom', normal: 'z' }, { kind: 'slab', id: 'top', size, from: 'bottom' }, outside(across, size, 'bottom')],
    datumFeatures: [{ letter: 'A', feature: 'bottom', attach: 'surface' }, ...(holes ? [{ letter: 'B', feature: 'outside', attach: 'size' } as const] : [])],
    seating: ['A'],
    thickness: size,
    ...(holes && { looks: { general: 0.5, holes: holes.flatMap(ringOf) } }),
    controls: [flatness('bottom', 0.01), upright(0.1), ...controls],
  }
}
