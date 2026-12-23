import { datumLetters } from '../../model/lookup'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const datumListedOnce: Rule = {
  id: 'datum-listed-once',
  kind: 'standard',
  message: 'Each datum letter goes in the frame once. Repeating it adds nothing.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => c.segments.some((s) => new Set(datumLetters(s)).size < datumLetters(s).length)).map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([frame('position', { datums: [{ letter: 'A' }, { letter: 'A' }] })])],
  },
}
