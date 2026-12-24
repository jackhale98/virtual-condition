import { findFeature, firstSegment } from '../../model/lookup'
import { placedBy } from '../audit'
import { bossPlate, frame, housing, locatedFrom, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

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
        return feature?.kind === 'cylinders' && feature.centers.length === 1 && !placedBy(part, feature.id, firstSegment(c))
      })
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [bossPlate([frame('perpendicularity')]), housing([locatedFrom('A', 'B', 'C')]), plate([frame('position')])],
    invalid: [bossPlate([frame('position')])],
  },
}
