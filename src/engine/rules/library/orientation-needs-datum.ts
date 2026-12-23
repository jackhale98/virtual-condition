import type { Characteristic } from '../../model/types'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

const ORIENTATION = new Set<Characteristic>(['perpendicularity', 'parallelism', 'angularity'])

export const orientationNeedsDatum: Rule = {
  id: 'orientation-needs-datum',
  kind: 'standard',
  message: 'Perpendicularity, parallelism and angularity describe a direction relative to something, so they need a datum reference.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => ORIENTATION.has(c.characteristic) && c.segments.some((s) => s.datums.length === 0))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located, frame('perpendicularity', { value: 0.05 })])],
    invalid: [plate([located, frame('perpendicularity', { datums: [] })])],
  },
}
