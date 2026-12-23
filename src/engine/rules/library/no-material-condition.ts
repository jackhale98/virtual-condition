import type { Characteristic } from '../../model/types'
import { curvedPlate, frame, shaft } from '../examples'
import { type Rule, unconfirmed } from '../types'

const NO_BONUS = new Set<Characteristic>(['profile-of-a-line', 'profile-of-a-surface', 'circular-runout', 'total-runout'])

export const noMaterialCondition: Rule = {
  id: 'no-material-condition',
  kind: 'standard',
  message: 'Profile and runout tolerances never take MMC or LMC. Their zones do not change with size.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => NO_BONUS.has(c.characteristic) && c.segments.some((s) => s.modifier))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [curvedPlate([frame('profile-of-a-surface')]), shaft([frame('total-runout')])],
    invalid: [curvedPlate([frame('profile-of-a-surface', { modifier: 'M' })]), shaft([frame('total-runout', { modifier: 'M' })])],
  },
}
