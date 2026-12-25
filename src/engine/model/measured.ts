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

/**
 * Another hole or round outside that is a datum of this one. It is somewhere else on the part, or on the same axis, and a
 * pattern can be all around it. What the part seats on only counts here where the two share an axis: it is
 * then the same whether the face comes first or not.
 */
function otherHole(part: Part, featureId: string, letter: string): CylinderPattern | undefined {
  const datum = part.datumFeatures.find((d) => d.letter === letter && d.attach === 'size')
  const own = findFeature(part, featureId)
  const other = datum && single(part, datum.feature)
  if (own?.kind !== 'cylinders' || !other || own === other) return undefined
  const coaxial = own.centers.length === 1 && own.centers.join() === other.centers.join()
  return coaxial || !part.seating.includes(letter) ? other : undefined
}

/** `clock` is where the hole is that says which way round a pattern goes, seen from the middle of what it is measured from. */
export type From = { how: Measured; by?: string; clock?: Vec2 }

/** Nothing if the game does not know yet what the datums in this order would do. `by` is the hole it is measured from. */
export function measuredFrom(part: Part, featureId: string, segment: Segment): From | undefined {
  const letters = segment.datums.map((d) => d.letter)
  if (letters.join() === part.seating.slice(0, letters.length).join()) return { how: 'apart' }
  const [first = '', second = '', ...rest] = letters
  const seats = (...some: string[]) => some.every((l) => part.seating.includes(l)) && new Set(some).size === some.length
  const leading = otherHole(part, featureId, first)
  const pattern = single(part, featureId) === undefined
  if (leading) return pattern ? undefined : seats(...(second ? [second, ...rest] : [])) ? { how: 'along', by: leading.id } : undefined
  const following = otherHole(part, featureId, second)
  if (first !== part.seating[0] || !following || rest.length >= 2 || !seats(...rest) || rest.includes(first)) return undefined
  if (!pattern) return { how: 'square', by: following.id }
  // Around one axis, a pattern still needs something to say which way round it goes.
  const other = part.datumFeatures.find((d) => d.letter === rest[0] && d.attach === 'size')
  const [clock, middle] = [other && single(part, other.feature)?.centers[0], following.centers[0]]
  return clock && middle && (clock[0] !== middle[0] || clock[1] !== middle[1]) ? { how: 'square', by: following.id, clock: [clock[0] - middle[0], clock[1] - middle[1]] } : undefined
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

/**
 * The same for one member of a pattern. The line from the middle of the datum to the hole that says which way round it goes
 * turns as the datum moves off to the side, and the pattern turns with it.
 */
export function patternShift({ clock }: From, [a, b]: readonly [Vec2, Vec2], [x, y]: Vec2): readonly [Vec2, Vec2] {
  if (!clock) return [a, b]
  const turned = ([dx, dy]: Vec2): Vec2 => { const turn = (dx * clock[1] - dy * clock[0]) / (clock[0] ** 2 + clock[1] ** 2); return [dx - turn * y, dy + turn * x] }
  return [turned(a), turned(b)]
}
