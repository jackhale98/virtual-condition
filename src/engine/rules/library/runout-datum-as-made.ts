import { isRunout } from '../../model/lookup'
import { frame, shaft } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const runoutDatumAsMade: Rule = {
  id: 'runout-datum-as-made',
  kind: 'standard',
  message: 'Runout turns the actual part on its actual axis, so its datum references never take MMB or LMB.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => isRunout(c) && c.segments.some((s) => s.datums.some((d) => d.boundary)))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [shaft([frame('total-runout')])],
    invalid: [shaft([frame('total-runout', { datums: [{ letter: 'A-B', boundary: 'M' }] })])],
  },
}
