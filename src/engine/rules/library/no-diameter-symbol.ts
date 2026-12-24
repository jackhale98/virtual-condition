import type { Characteristic } from '../../model/types'
import { curvedPlate, frame, rod, shaft, spacer } from '../examples'
import { type Rule, unconfirmed } from '../types'

const NOT_ROUND = new Set<Characteristic>([
  'flatness', 'circularity', 'cylindricity', 'profile-of-a-line', 'profile-of-a-surface', 'circular-runout', 'total-runout',
])

export const noDiameterSymbol: Rule = {
  id: 'no-diameter-symbol',
  kind: 'standard',
  message: 'This zone is not round or cylindrical, so its value takes no diameter symbol.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      // On a surface, straightness looks at one line at a time and parallelism at a whole face. Only an axis can have a round zone.
      .filter((c) => (NOT_ROUND.has(c.characteristic) || ((c.characteristic === 'straightness' || c.characteristic === 'parallelism') && c.target.attach === 'surface')) && c.segments.some((s) => s.diameter))
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [curvedPlate([frame('profile-of-a-surface')]), shaft([frame('circular-runout')])],
    invalid: [curvedPlate([frame('profile-of-a-surface', { diameter: true })]), shaft([frame('circular-runout', { diameter: true })]), rod([frame('straightness', { diameter: true, datums: [] })]), spacer([frame('parallelism', { diameter: true })])],
  },
}
