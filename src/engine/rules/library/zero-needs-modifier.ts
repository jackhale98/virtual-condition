import { frame, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const zeroNeedsModifier: Rule = {
  id: 'zero-needs-modifier',
  kind: 'standard',
  message: 'A zero tolerance needs MMC or LMC. Without one there is never any bonus, and no real part could pass.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => c.segments.some((s) => s.value === 0 && !s.modifier)).map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([frame('position', { value: 0, modifier: 'M' })])],
    invalid: [plate([frame('position', { value: 0 })])],
  },
}
