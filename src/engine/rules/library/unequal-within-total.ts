import { curvedPlate, frame } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const unequalWithinTotal: Rule = {
  id: 'unequal-within-total',
  kind: 'input',
  message: 'The value after U is the share of the zone outside the true profile, so it runs from zero to the full tolerance.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => c.segments.some((s) => s.unequal !== undefined && (s.unequal < 0 || s.unequal > s.value)))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [curvedPlate([frame('profile-of-a-surface', { unequal: 0.2 })])],
    invalid: [curvedPlate([frame('profile-of-a-surface', { unequal: 0.3 })]), curvedPlate([frame('profile-of-a-surface', { unequal: -0.1 })])],
  },
}
