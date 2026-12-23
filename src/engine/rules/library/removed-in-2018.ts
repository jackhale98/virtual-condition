import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const removedIn2018: Rule = {
  id: 'removed-in-2018',
  kind: 'standard',
  message: 'Concentricity and symmetry were removed in the 2018 edition. Use position, profile or runout, depending on what the part has to do.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => c.characteristic === 'concentricity' || c.characteristic === 'symmetry').map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located])],
    invalid: [plate([located, frame('concentricity')]), plate([located, frame('symmetry', { diameter: false })])],
  },
}
