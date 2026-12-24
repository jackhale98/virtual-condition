import type { Control, CylinderPattern, Part, SizeLimits } from '../engine'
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

/** A round spacer. It stands on its bottom face, datum A. Frames on `top` point at the face opposite, or at the thickness. */
export function roundSpacer({ id, size, controls }: { id: string; size: SizeLimits; controls: Control[] }): Part {
  return {
    id,
    features: [{ kind: 'plane', id: 'bottom', normal: 'z' }, { kind: 'slab', id: 'top', size, from: 'bottom' }, outside(40, size, 'bottom')],
    datumFeatures: [{ letter: 'A', feature: 'bottom', attach: 'surface' }],
    seating: ['A'],
    thickness: size,
    controls: [flatness('bottom', 0.01), upright(0.1), ...controls],
  }
}
