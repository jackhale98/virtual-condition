import type { Characteristic } from '../../model/types'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

const FORM = new Set<Characteristic>(['straightness', 'flatness', 'circularity', 'cylindricity'])

const flat = (options: { datums?: [] }) =>
  frame('flatness', { feature: 'face', attach: 'surface', diameter: false, value: 0.05, ...options })

export const formNoDatums: Rule = {
  id: 'form-no-datums',
  kind: 'standard',
  message: 'Form controls describe a feature by itself, so they take no datum references.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => FORM.has(c.characteristic) && c.segments.some((s) => s.datums.length > 0))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located, flat({ datums: [] })])],
    invalid: [plate([located, flat({})])],
  },
}
