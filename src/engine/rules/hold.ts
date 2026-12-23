import { controlsOn, datumLetters, requireFeature } from '../model/lookup'
import type { Part } from '../model/types'
import { stoppedBy } from './audit'

/** What the drawing does for the members of a pattern, for the live view to act out. */
export type PatternHold = {
  /** How many members the callouts reach, counted from the one the leader points to. */
  covered: number
  /** Whether covered axes are held to each other. 'one-way' is a zone of two planes, with no diameter symbol. */
  located: 'round' | 'one-way' | 'no'
  /** Whether covered axes are held square to the face. */
  square: boolean
}

/** Reads the same drawing as the audit, but says what each member may do rather than what is missing. */
export function patternHold(part: Part, featureId: string): PatternHold {
  const { centers, statedCount } = requireFeature(part, featureId, 'cylinders')
  const own = part.datumFeatures.filter((d) => d.feature === featureId).map((d) => d.letter)
  const frames = controlsOn(part, featureId).filter((c) => c.target.attach === 'size').flatMap((c) =>
    c.segments.map((segment) => ({ characteristic: c.characteristic, segment })))

  const positions = frames.filter((f) => f.characteristic === 'position')
  const located = positions.some((f) => f.segment.diameter) ? 'round' : positions.length ? 'one-way' : 'no'
  const square = frames
    .filter((f) => f.characteristic === 'position' || f.characteristic === 'perpendicularity')
    .some((f) => {
      const stopped = stoppedBy(part, datumLetters(f.segment).filter((letter) => !own.includes(letter)))
      return stopped.has('u') && stopped.has('v')
    })
  return { covered: Math.max(0, Math.min(statedCount, centers.length)), located, square }
}
