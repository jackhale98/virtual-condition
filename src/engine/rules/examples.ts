import type { Characteristic, Control, Part, Segment, SizeLimits } from '../model/types'

type FrameOptions = Partial<Segment> & { attach?: 'surface' | 'size'; feature?: string; more?: Segment[] }

/** A frame on the holes unless told otherwise: round zone, 0.2, datum A. */
export function frame(characteristic: Characteristic, options: FrameOptions = {}): Control {
  const { attach = 'size', feature = 'holes', more = [], ...segment } = options
  return {
    id: `${characteristic}-${feature}`,
    characteristic,
    target: { feature, attach },
    segments: [{ value: 0.2, diameter: true, datums: [{ letter: 'A' }], ...segment }, ...more],
    composite: false,
  }
}

/** A plate with four holes and a flat seating face, datum A. */
export function plate(controls: Control[], size: SizeLimits = { min: 10.3, max: 10.5 }): Part {
  return {
    id: 'plate',
    features: [
      { kind: 'plane', id: 'face' },
      { kind: 'cylinders', id: 'holes', material: 'internal', centers: [[40, 40], [-40, 40], [-40, -40], [40, -40]], size, squareTo: 'face' },
    ],
    datumFeatures: [{ letter: 'A', feature: 'face', attach: 'surface' }],
    controls,
  }
}

export const located = frame('position', { modifier: 'M' })
