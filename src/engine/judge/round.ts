import { featureBounds } from '../bounds/bounds'
import type { CylinderPattern, CylinderState } from '../model/types'
import { type CheckedControl, conforms } from './conform'

/**
 * One round outside feature that has to go into a round opening. `square` when its part comes to rest
 * on a flat face, so that the feature cannot turn into line with the opening.
 */
export type Entering = { feature: CylinderPattern; frames: readonly CheckedControl[]; square: boolean }
/** `needs` is the smallest perfect opening that this one goes into. */
export type WorstEntry = { margin: number; state: CylinderState; needs: number; opening: number }

export const leanOf = ({ ends: [a, b] }: CylinderState): number => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The smallest perfect round opening that takes this one, bent and leaning as it is. */
export const roomNeeded = (state: CylinderState, square: boolean): number => state.size + (state.bow ?? 0) + (square ? leanOf(state) : 0)

function requireSingle({ feature }: Entering): void {
  if (feature.centers.length !== 1 || feature.material !== 'external') throw new Error('This needs one pin, rod or boss')
}

/** The outer boundary of the feature. With no frame on the size dimension, Rule #1 makes that its largest size. */
export function entryClosedForm(entering: Entering, opening: number): number {
  requireSingle(entering)
  const { feature, frames } = entering
  const onSize = frames.find((f) => !f.surface)
  return opening - (onSize ? featureBounds(feature, onSize.segment).outer.diameter : feature.size.max)
}

const [SIZES, SHARES] = [5, 5]

/** The largest value, from zero up, that inspection still accepts. */
function furthest(accepted: (value: number) => boolean): number {
  let [low, high] = [0, 1]
  while (accepted(high)) high *= 2
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (accepted(middle)) low = middle
    else high = middle
  }
  return low
}

/** For several sizes, tries bends and leans up to where inspection stops them. It knows nothing of the formula above. */
export function searchEntry(entering: Entering, opening: number): WorstEntry {
  requireSingle(entering)
  const { feature, frames, square } = entering
  const { min, max } = feature.size
  const at = (size: number, bow: number, lean: number): CylinderState => ({ size, bow, ends: [[lean / 2, 0], [-lean / 2, 0]] })
  const accepted = (state: CylinderState) => conforms(feature, frames, [state])
  // The largest first, and straight before bent, so that of equally bad ones the plainest is shown.
  const found = Array.from({ length: SIZES }, (_, i) => (i === 0 ? max : max - ((max - min) * i) / (SIZES - 1))).flatMap((size) => {
    const most = furthest((bow) => accepted(at(size, bow, 0)))
    return Array.from({ length: SHARES }, (_, i) => (most * i) / (SHARES - 1)).map((bow): WorstEntry => {
      const state = at(size, bow, square ? furthest((lean) => accepted(at(size, bow, lean))) : 0)
      const needs = roomNeeded(state, square)
      return { margin: opening - needs, state, needs, opening }
    })
  })
  return found.reduce((a, b) => (b.margin < a.margin - 1e-9 ? b : a))
}
