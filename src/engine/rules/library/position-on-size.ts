import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const positionOnSize: Rule = {
  id: 'position-on-size',
  kind: 'standard',
  message: 'Position locates the axis or center plane of a feature of size, so attach it to the size dimension, not to a surface.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => c.characteristic === 'position' && c.target.attach !== 'size').map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([frame('position', { attach: 'surface' })])],
  },
}
