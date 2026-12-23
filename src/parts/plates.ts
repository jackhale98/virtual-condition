import type { Control, CylinderPattern, Part, SizeLimits, Vec2 } from '../engine'

export type PlateOptions = {
  id: string
  /** Width and height between hole or pin centers. */
  rect: Vec2
  size: SizeLimits
  controls: Control[]
}

function plate({ id, rect: [w, h], size, controls }: PlateOptions, pattern: Pick<CylinderPattern, 'id' | 'material'>): Part {
  const centers: Vec2[] = [[w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2]]
  return {
    id,
    features: [
      { kind: 'plane', id: 'face' },
      { kind: 'cylinders', ...pattern, centers, size, squareTo: 'face' },
    ],
    datumFeatures: [{ letter: 'A', feature: 'face', attach: 'surface' }],
    controls,
  }
}

export const plateWithPins = (options: PlateOptions) => plate(options, { id: 'pins', material: 'external' })
export const plateWithHoles = (options: PlateOptions) => plate(options, { id: 'holes', material: 'internal' })
