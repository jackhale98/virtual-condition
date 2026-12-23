import { curvedPlate, frame, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const unequalOnlyOnProfile: Rule = {
  id: 'unequal-only-on-profile',
  kind: 'standard',
  message: 'The unequally disposed symbol belongs to profile only.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => !c.characteristic.startsWith('profile') && c.segments.some((s) => s.unequal !== undefined))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [curvedPlate([frame('profile-of-a-surface', { unequal: 0 })])],
    invalid: [plate([frame('position', { modifier: 'M', unequal: 0.1 })])],
  },
}
