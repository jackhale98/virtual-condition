import type { Part, SizeLimits } from '../engine'

/** A pin by itself, with a size and nothing else. For showing what size limits do on their own. */
export const loosePin = (size: SizeLimits): Part => ({
  id: 'pin', datumFeatures: [], seating: [], controls: [],
  features: [{ kind: 'cylinders', id: 'pin', material: 'external', centers: [[0, 0]], size, statedCount: 1, squareTo: '' }],
})
