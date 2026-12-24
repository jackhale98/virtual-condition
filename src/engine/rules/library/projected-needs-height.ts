import { frame, locatedFrom, tappedPlate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const projectedNeedsHeight: Rule = {
  id: 'projected-needs-height',
  kind: 'input',
  message: 'A projected zone needs a height. It says how far the zone stands above the face.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => c.segments.some((s) => s.projected === 0)).map((c) => ({ control: c.id })),
  examples: {
    valid: [tappedPlate([locatedFrom('A', 'B', 'C')]), tappedPlate([frame('position', { projected: 12, datums: ['A', 'B', 'C'].map((letter) => ({ letter })) })])],
    invalid: [tappedPlate([frame('position', { projected: 0 })])],
  },
}
