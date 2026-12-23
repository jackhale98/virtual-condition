import type { Control, CylinderPattern, Feature, Part, Segment } from './types'

export function findFeature(part: Part, id: string): Feature | undefined {
  return part.features.find((f) => f.id === id)
}

export function requireCylinders(part: Part, id: string): CylinderPattern {
  const feature = findFeature(part, id)
  if (feature?.kind !== 'cylinders') throw new Error(`${part.id} has no cylinders called "${id}"`)
  return feature
}

export function controlsOn(part: Part, featureId: string): Control[] {
  return part.controls.filter((c) => c.target.feature === featureId)
}

export function firstSegment(control: Control): Segment {
  const segment = control.segments[0]
  if (!segment) throw new Error(`Control ${control.id} has no segments`)
  return segment
}

/** The position frame that locates a pattern. The drawing checker guarantees there is exactly one. */
export function positionSegment(part: Part, featureId: string): Segment {
  const found = controlsOn(part, featureId).filter((c) => c.characteristic === 'position')
  if (found.length !== 1 || !found[0]) throw new Error(`Expected one position control on ${part.id}/${featureId}`)
  return firstSegment(found[0])
}
