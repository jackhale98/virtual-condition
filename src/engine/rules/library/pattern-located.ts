import { controlsOn } from '../../model/lookup'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const patternLocated: Rule = {
  id: 'pattern-located',
  kind: 'incomplete',
  message: 'Nothing on this drawing says how far these axes may be from their true positions.',
  clause: unconfirmed,
  find: (part) =>
    part.features
      .filter((f) => f.kind === 'cylinders' && !controlsOn(part, f.id).some((c) => c.characteristic === 'position'))
      .map((f) => ({ feature: f.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([]), plate([frame('perpendicularity', { modifier: 'M' })])],
  },
}
