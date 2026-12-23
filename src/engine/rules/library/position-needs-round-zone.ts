import { findFeature } from '../../model/lookup'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const positionNeedsRoundZone: Rule = {
  id: 'position-needs-round-zone',
  kind: 'incomplete',
  message: 'Without the diameter symbol the zone is two parallel planes, which holds the axis in one direction only. These axes need holding in every direction.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => c.characteristic === 'position' && c.segments.some((s) => !s.diameter))
      .filter((c) => findFeature(part, c.target.feature)?.kind === 'cylinders')
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([frame('position', { diameter: false })])],
  },
}
