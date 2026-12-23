import type { CylinderPattern, Segment } from '../model/types'

/** Size limit with the most material: the smallest hole or the largest pin. */
export function mmcSize(feature: CylinderPattern): number {
  return feature.material === 'internal' ? feature.size.min : feature.size.max
}

/** Size limit with the least material: the largest hole or the smallest pin. */
export function lmcSize(feature: CylinderPattern): number {
  return feature.material === 'internal' ? feature.size.max : feature.size.min
}

/** Extra tolerance gained as the actual size departs from the material condition in the frame. */
export function bonus(feature: CylinderPattern, segment: Segment, actualSize: number): number {
  if (!segment.modifier) return 0
  const from = segment.modifier === 'M' ? mmcSize(feature) : lmcSize(feature)
  return Math.abs(actualSize - from)
}

/** Diameter of the zone the axis must stay in, for a feature of this actual size. */
export function zoneDiameter(feature: CylinderPattern, segment: Segment, actualSize: number): number {
  return segment.value + bonus(feature, segment, actualSize)
}

export type BoundaryName = 'virtual condition' | 'resultant condition' | 'inner boundary' | 'outer boundary'
export type Boundary = { diameter: number; name: BoundaryName }
export type FeatureBounds = { inner: Boundary; outer: Boundary }

/**
 * The two cylinders, fixed at true position, that the surface of a legal feature stays between.
 *
 * The extremes always occur at a size limit, because the boundary changes in proportion to size.
 */
export function featureBounds(feature: CylinderPattern, segment: Segment): FeatureBounds {
  const { min, max } = feature.size
  const at = (size: number, side: 1 | -1) => size + side * zoneDiameter(feature, segment, size)
  const inner = Math.min(at(min, -1), at(max, -1))
  const outer = Math.max(at(min, 1), at(max, 1))

  if (!segment.modifier) {
    return { inner: { diameter: inner, name: 'inner boundary' }, outer: { diameter: outer, name: 'outer boundary' } }
  }
  // Virtual condition is the constant boundary: inside a hole and outside a pin at MMC, reversed at LMC.
  const virtualIsInner = (feature.material === 'internal') === (segment.modifier === 'M')
  return {
    inner: { diameter: inner, name: virtualIsInner ? 'virtual condition' : 'resultant condition' },
    outer: { diameter: outer, name: virtualIsInner ? 'resultant condition' : 'virtual condition' },
  }
}
