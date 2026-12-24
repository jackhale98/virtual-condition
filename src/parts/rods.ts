import type { Control, CylinderPattern, Part, SizeLimits, Turned } from '../engine'
import { flatness, onAxis, squareTo } from './callouts'

const about = (size: number, by: number): SizeLimits => ({ min: size - by, max: size + by })
const round = (id: string, size: SizeLimits, height: SizeLimits, squareToFace: string): CylinderPattern =>
  ({ kind: 'cylinders', id, material: 'external', centers: [[0, 0]], size, height, statedCount: 1, squareTo: squareToFace })

type Rod = { id: string; size: SizeLimits; length?: SizeLimits | undefined; ends?: { top?: Turned | undefined; foot?: Turned | undefined } | undefined; controls: Control[] }

/** A rod or a pin by itself. It is measured from its own axis, and its ends are square to that. `ends` gives it a head, a neck or a nose, within its length. */
export function roundRod({ id, size, length = about(40, 0.5), ends, controls }: Rod): Part {
  return {
    id,
    features: [round('outside', size, length, 'end'), { kind: 'plane', id: 'end', normal: 'z' }],
    datumFeatures: [{ letter: 'A', feature: 'outside', attach: 'size' }],
    seating: ['A'],
    thickness: length,
    ...(ends && { looks: { general: 0.5, ends: { top: ends.top ?? [], foot: ends.foot ?? [] } } }),
    controls: [squareTo('end', 0.1, 'A'), ...controls],
  }
}

/** A round plate with one boss standing on it. Datum A is the face around the boss, where the next part sits. The plate is measured from the boss. */
export function plateWithBoss({ id, boss, controls }: { id: string; boss: SizeLimits; controls: Control[] }): Part {
  const thickness = about(12, 0.2)
  return {
    id,
    features: [{ kind: 'plane', id: 'face', normal: 'z' }, round('boss', boss, about(20, 0.5), 'face'), round('plate', about(60, 0.5), thickness, 'face')],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: 'boss', attach: 'size' },
    ],
    seating: ['A', 'B'],
    thickness,
    controls: [flatness('face', 0.05), onAxis('plate', 0.5, 'A', 'B'), ...controls],
  }
}
