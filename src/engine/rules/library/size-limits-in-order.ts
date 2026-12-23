import { located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const sizeLimitsInOrder: Rule = {
  id: 'size-limits-in-order',
  kind: 'input',
  message: 'The lower size limit must be smaller than the upper one.',
  clause: unconfirmed,
  find: (part) =>
    part.features.filter((f) => (f.kind === 'cylinders' || f.kind === 'turned') && !(f.size.min > 0 && f.size.min < f.size.max)).map((f) => ({ feature: f.id })),
  examples: {
    valid: [plate([located], { size: { min: 10, max: 10.1 } })],
    invalid: [plate([located], { size: { min: 10.5, max: 10.3 } }), plate([located], { size: { min: 10.3, max: 10.3 } })],
  },
}
