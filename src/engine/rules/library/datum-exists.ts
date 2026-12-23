import { datumLetters } from '../../model/lookup'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const datumExists: Rule = {
  id: 'datum-exists',
  kind: 'standard',
  message: 'The frame refers to a datum letter that is not on this drawing.',
  clause: unconfirmed,
  find: (part) => {
    const known = new Set(part.datumFeatures.map((d) => d.letter))
    return part.controls.flatMap((c) =>
      c.segments.flatMap(datumLetters).filter((letter) => !known.has(letter)).map((datum) => ({ control: c.id, datum })))
  },
  examples: {
    valid: [plate([located])],
    invalid: [plate([frame('position', { datums: [{ letter: 'A' }, { letter: 'D' }] })])],
  },
}
