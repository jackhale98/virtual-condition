import type { Control, CylinderPattern, Part, SizeLimits, Vec2 } from '../engine'
import { flatness, onAxis, profile, squareTo } from './callouts'

const about = (size: number, by: number): SizeLimits => ({ min: size - by, max: size + by })
const alone = (id: string, material: CylinderPattern['material'], center: Vec2, size: SizeLimits, height?: SizeLimits): CylinderPattern =>
  ({ kind: 'cylinders', id, material, centers: [center], size, statedCount: 1, squareTo: 'face', ...(height && { height }) })

/** `size` is the width and height of the housing, and `at` is where the bore is from its two datum edges. */
export type Housing = { id: string; size: Vec2; at: Vec2; bore: SizeLimits; thickness?: SizeLimits | undefined; controls: Control[] }

/** A housing that sits against two stops, with one bore measured from them. */
export function housingWithBore({ id, size: [w, h], at, bore, thickness = about(14, 0.2), controls }: Housing): Part {
  return {
    id,
    features: [
      { kind: 'plane', id: 'face', normal: 'z' },
      { kind: 'plane', id: 'long-stop', normal: 'y' },
      { kind: 'plane', id: 'end-stop', normal: 'x' },
      alone('bore', 'internal', at, bore),
      { kind: 'edge', id: 'edge', stations: [[w, 0], [w, h], [0, h]], squareTo: 'face', between: ['D', 'E'] },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: 'long-stop', attach: 'surface' },
      { letter: 'C', feature: 'end-stop', attach: 'surface' },
    ],
    seating: ['A', 'B', 'C'],
    thickness,
    controls: [flatness('face', 0.05), squareTo('long-stop', 0.05, 'A'), squareTo('end-stop', 0.05, 'A', 'B'), profile('edge', 1, 'A', 'B', 'C'), ...controls],
  }
}

/** A round flange with a boss on it, and a bore through both. Everything is measured from the axis of the boss. */
export function bossWithBore({ id, boss, bore, controls }: { id: string; boss: SizeLimits; bore: SizeLimits; controls: Control[] }): Part {
  return {
    id,
    features: [
      alone('boss', 'external', [0, 0], boss, about(26, 0.5)),
      { kind: 'plane', id: 'face', normal: 'z' },
      alone('flange', 'external', [0, 0], about(50, 0.5), about(8, 0.2)),
      alone('bore', 'internal', [0, 0], bore),
    ],
    datumFeatures: [
      { letter: 'A', feature: 'boss', attach: 'size' },
      { letter: 'B', feature: 'face', attach: 'surface' },
    ],
    seating: ['A', 'B'],
    thickness: about(8, 0.2),
    controls: [squareTo('face', 0.1, 'A'), onAxis('flange', 0.5, 'A'), ...controls],
  }
}
