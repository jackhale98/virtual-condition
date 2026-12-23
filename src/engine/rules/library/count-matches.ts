import { located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const countMatches: Rule = {
  id: 'count-matches',
  kind: 'incomplete',
  message: 'Without a count such as 4X, a callout covers only the one feature it points to. The count must match the number of features.',
  clause: unconfirmed,
  find: (part) =>
    part.features.flatMap((f) =>
      f.kind === 'cylinders' && f.statedCount !== f.centers.length
        ? [{ feature: f.id, detail: `This one covers ${f.statedCount} of ${f.centers.length}.` }]
        : []),
  examples: {
    valid: [plate([located])],
    invalid: [plate([located], { count: 1 }), plate([located], { count: 3 }), plate([located], { count: 6 })],
  },
}
