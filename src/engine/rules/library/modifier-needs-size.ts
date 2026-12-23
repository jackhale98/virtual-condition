import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const modifierNeedsSize: Rule = {
  id: 'modifier-needs-size',
  kind: 'standard',
  message: 'MMC and LMC refer to size limits, so they only work on a control attached to a size dimension.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => c.target.attach === 'surface' && c.segments.some((s) => s.modifier))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([located, frame('flatness', { feature: 'face', attach: 'surface', diameter: false, modifier: 'M', datums: [] })])],
  },
}
