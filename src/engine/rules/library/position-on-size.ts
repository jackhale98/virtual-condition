import { findFeature } from '../../model/lookup'
import type { Part } from '../../model/types'
import { curvedPlate, frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

const hasSize = (part: Part, id: string) => {
  const kind = findFeature(part, id)?.kind
  return kind === 'cylinders' || kind === 'turned'
}

export const positionOnSize: Rule = {
  id: 'position-on-size',
  kind: 'standard',
  message: 'Position locates the axis or center plane of a feature of size, so attach it to the size dimension, not to a surface.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => c.characteristic === 'position' && (c.target.attach !== 'size' || !hasSize(part, c.target.feature))).map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [curvedPlate([frame('position')]), plate([frame('position', { attach: 'surface' })])],
  },
}
