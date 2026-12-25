import { frame, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

const usable = (v: number, most = 99.999) => v >= 0 && v <= most && Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6
/** A height is not a tolerance. A zone has to stand as high as whatever goes in. */
const HIGHEST = 999.999

export const usableValues: Rule = {
  id: 'usable-values',
  kind: 'input',
  message: 'Tolerance values run from 0 to 99.999 mm, in steps of 0.001 mm.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => c.segments.some((s) => !usable(s.value) || !usable(s.unequal ?? 0) || !usable(s.projected ?? 0, HIGHEST))).map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([frame('position', { value: 0.125, modifier: 'M' })])],
    invalid: [plate([frame('position', { value: -0.1 })]), plate([frame('position', { value: 0.0005 })]), plate([frame('position', { value: NaN })]), plate([frame('position', { value: 100 })])],
  },
}
