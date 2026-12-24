import { findFeature } from '../../model/lookup'
import type { Part } from '../../model/types'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

const isFlat = (part: Part, letter: string) => {
  const datum = part.datumFeatures.find((d) => d.letter === letter)
  const kind = datum?.attach === 'surface' ? findFeature(part, datum.feature)?.kind : undefined
  return kind === 'plane' || kind === 'slab'
}

export const flatPrimaryHasNoSize: Rule = {
  id: 'flat-primary-has-no-size',
  kind: 'standard',
  message: 'This primary datum is a flat face. It has no size, so MMB and LMB have nothing to act on.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => c.segments.some(({ datums: [primary] }) => primary?.boundary && isFlat(part, primary.letter)))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([frame('position', { datums: [{ letter: 'A', boundary: 'M' }] })])],
  },
}
