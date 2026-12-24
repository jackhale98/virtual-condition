import { findFeature } from './lookup'
import type { CylinderPattern, CylinderState, Part, Segment, Vec2 } from './types'

/**
 * How the frame of one hole finds it. `apart` is from the faces and sides the part seats on. The other two
 * measure it from another hole: `square` when that comes after the face, so that its middle is what counts,
 * and `along` when it comes first, so that the hole leans with it.
 */
export type Measured = 'apart' | 'square' | 'along'

const single = (part: Part, id: string): CylinderPattern | undefined => {
  const feature = findFeature(part, id)
  return feature?.kind === 'cylinders' && feature.centers.length === 1 ? feature : undefined
}

/** Another hole that is a datum of this one, somewhere else on the part. */
function otherHole(part: Part, featureId: string, letter: string): CylinderPattern | undefined {
  const datum = part.datumFeatures.find((d) => d.letter === letter && d.attach === 'size')
  const [own, other] = [single(part, featureId), datum && !part.seating.includes(letter) ? single(part, datum.feature) : undefined]
  if (!own || !other || own === other) return undefined
  return own.centers.join() === other.centers.join() ? undefined : other
}

/** Nothing if the game does not know yet what the datums in this order would do. `by` is the hole it is measured from. */
export function measuredFrom(part: Part, featureId: string, segment: Segment): { how: Measured; by?: string } | undefined {
  const letters = segment.datums.map((d) => d.letter)
  if (letters.join() === part.seating.slice(0, letters.length).join()) return { how: 'apart' }
  const [first = '', second = '', ...rest] = letters
  const seats = (...some: string[]) => some.every((l) => part.seating.includes(l)) && new Set(some).size === some.length
  const leading = otherHole(part, featureId, first)
  if (leading) return seats(...(second ? [second, ...rest] : [])) ? { how: 'along', by: leading.id } : undefined
  const following = otherHole(part, featureId, second)
  return first === part.seating[0] && following && rest.length < 2 && seats(...rest) && !rest.includes(first) ? { how: 'square', by: following.id } : undefined
}

/**
 * Where the zone of the second hole goes because of where the first one was made, at either face. Square to the
 * face, the largest pin that still goes into a leaning hole stands at its middle.
 */
export function zoneShift(how: Measured, { ends: [a, b] }: CylinderState): readonly [Vec2, Vec2] {
  if (how === 'along') return [a, b]
  const middle: Vec2 = how === 'apart' ? [0, 0] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return [middle, middle]
}
