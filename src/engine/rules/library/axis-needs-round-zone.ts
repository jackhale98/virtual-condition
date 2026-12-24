import { findFeature } from '../../model/lookup'
import { bossPlate, frame, rod } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const axisNeedsRoundZone: Rule = {
  id: 'axis-needs-round-zone',
  kind: 'incomplete',
  message: 'Without the diameter symbol the zone is two parallel planes, so the axis is only held one way. It has to be held all the way round.',
  clause: unconfirmed,
  // Only for a feature that is a datum itself. Any other one that is held one way is loose, or has a frame that places it.
  find: (part) =>
    part.controls
      .filter((c) => part.datumFeatures.some((d) => d.feature === c.target.feature))
      .filter((c) => (c.characteristic === 'straightness' || c.characteristic === 'perpendicularity') && c.target.attach === 'size' && c.segments.some((s) => !s.diameter))
      .filter((c) => {
        const feature = findFeature(part, c.target.feature)
        return feature?.kind === 'cylinders' && feature.centers.length === 1
      })
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [rod([frame('straightness', { attach: 'size', diameter: true, datums: [] })]), bossPlate([frame('perpendicularity')])],
    invalid: [rod([frame('straightness', { attach: 'size', diameter: false, datums: [] })]), bossPlate([frame('perpendicularity', { diameter: false })])],
  },
}
