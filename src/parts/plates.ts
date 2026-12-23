import type { Control, CylinderPattern, Part, SizeLimits, Vec2 } from '../engine'
import { flatness, profile, squareTo } from './callouts'

type Callout = { id: string; size: SizeLimits; statedCount: number; controls: Control[] }
export type PatternPlate = Callout & {
  /** Width and height between hole or pin centers. */
  rect: Vec2
}

const MARGIN = 20

/**
 * A square-cornered plate with four holes or pins. The pattern is datum B and the outline is
 * measured from it, because in the assembly the dowels are what locate the plate.
 */
function patternPlate(options: PatternPlate, pattern: Pick<CylinderPattern, 'id' | 'material'>): Part {
  const [w, h] = options.rect
  return plateAround(options, { ...pattern, centers: corners(w / 2, h / 2) }, [w / 2 + MARGIN, h / 2 + MARGIN])
}

const corners = (x: number, y: number): Vec2[] => [[x, y], [-x, y], [-x, -y], [x, -y]]

/** `half` is half the width and half the height of the plate. */
function plateAround({ id, size, statedCount, controls }: Callout, pattern: Pick<CylinderPattern, 'id' | 'material' | 'centers'>, half: Vec2): Part {
  return {
    id,
    features: [
      { kind: 'plane', id: 'face', normal: 'z' },
      { kind: 'cylinders', ...pattern, size, statedCount, squareTo: 'face' },
      { kind: 'edge', id: 'outline', stations: corners(...half), squareTo: 'face' },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: pattern.id, attach: 'size' },
    ],
    seating: ['A', 'B'],
    controls: [flatness('face', 0.05), profile('outline', 1, 'A', 'B'), ...controls],
  }
}

export const plateWithPins = (options: PatternPlate) => patternPlate(options, { id: 'pins', material: 'external' })
/** A plate with holes wherever they are wanted, for the examples in the handbook. */
export const plateWithHolesAt = ({ at, edge: [w, h], ...callout }: Callout & { at: Vec2[]; edge: Vec2 }) =>
  plateAround(callout, { id: 'holes', material: 'internal', centers: at }, [w / 2, h / 2])

export const plateWithHoles = (options: PatternPlate) => patternPlate(options, { id: 'holes', material: 'internal' })

/** A 100 × 80 plate that sits against two stops, with one corner replaced by a 50 mm radius. */
export function plateWithCurvedEdge({ id, controls }: { id: string; controls: Control[] }): Part {
  const [w, h, r] = [100, 80, 50]
  const arc = Array.from({ length: 13 }, (_, i): Vec2 => {
    const angle = (i / 12) * (Math.PI / 2)
    return [w - r + r * Math.cos(angle), h - r + r * Math.sin(angle)]
  })
  return {
    id,
    features: [
      { kind: 'plane', id: 'face', normal: 'z' },
      { kind: 'plane', id: 'long-stop', normal: 'y' },
      { kind: 'plane', id: 'end-stop', normal: 'x' },
      { kind: 'edge', id: 'edge', stations: [[w, 0], ...arc, [0, h]], squareTo: 'face' },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: 'long-stop', attach: 'surface' },
      { letter: 'C', feature: 'end-stop', attach: 'surface' },
    ],
    seating: ['A', 'B', 'C'],
    controls: [flatness('face', 0.05), squareTo('long-stop', 0.05, 'A'), squareTo('end-stop', 0.05, 'A', 'B'), ...controls],
  }
}
