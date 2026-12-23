import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const positionNeedsDatum: Rule = {
  id: 'position-needs-datum',
  kind: 'incomplete',
  message: 'Without a datum reference, the holes are only held to each other. Nothing keeps them square to the seating face.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => c.characteristic === 'position' && c.segments.some((s) => s.datums.length === 0))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([frame('position', { datums: [] })])],
  },
}
