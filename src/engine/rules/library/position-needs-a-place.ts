import { datumLetters, findFeature, firstSegment } from '../../model/lookup'
import { placedBy, stoppedBy } from '../audit'
import type { Part } from '../../model/types'
import { bossPlate, frame, housing, locatedFrom, moldedHalf, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

/** The second of two holes that a part is held by. It only has to be the right distance from the first, because it is what keeps the part from turning. */
function keepsFromTurning(part: Part, featureId: string, measuredFrom: readonly string[]): boolean {
  const own = part.datumFeatures.find((d) => d.feature === featureId)?.letter
  const before = own === undefined ? [] : part.seating.slice(0, part.seating.indexOf(own))
  const held = stoppedBy(part, before)
  return measuredFrom.join() === before.join() && held.has('x') && held.has('y') && !held.has('w') && stoppedBy(part, [...before, own ?? '']).has('w')
}

export const positionNeedsAPlace: Rule = {
  id: 'position-needs-a-place',
  kind: 'incomplete',
  message: 'Position says where a feature is, so it needs datums to measure from. Everything else is measured from this one, and the face it stands on can only keep it square.',
  clause: unconfirmed,
  // Only for a single feature that is a datum itself. Any other one that has no place is loose, and the audit says so.
  find: (part) =>
    part.controls
      .filter((c) => c.characteristic === 'position' && part.datumFeatures.some((d) => d.feature === c.target.feature))
      .filter((c) => {
        const feature = findFeature(part, c.target.feature)
        return feature?.kind === 'cylinders' && feature.centers.length === 1 && !placedBy(part, feature.id, firstSegment(c)) && !keepsFromTurning(part, feature.id, datumLetters(firstSegment(c)))
      })
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [bossPlate([frame('perpendicularity')]), housing([locatedFrom('A', 'B', 'C')]), plate([frame('position')]), moldedHalf([frame('profile-of-a-surface')])],
    invalid: [bossPlate([frame('position')])],
  },
}
