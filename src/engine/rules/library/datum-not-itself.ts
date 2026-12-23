import { frame, located, plate, shaft } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const datumNotItself: Rule = {
  id: 'datum-not-itself',
  kind: 'standard',
  message: 'This feature is the datum it refers to. A feature cannot be located from itself.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => c.segments.some((s) => s.datums.some((d) =>
        part.datumFeatures.some((own) => own.letter === d.letter && own.feature === c.target.feature))))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located]), shaft([frame('total-runout')])],
    invalid: [plate([frame('position', { datums: [{ letter: 'A' }, { letter: 'B' }] })])],
  },
}
