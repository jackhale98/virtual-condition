import { controlsOn, findFeature } from '../../model/lookup'
import { frame, located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const judgedYet: Rule = {
  id: 'judged-yet',
  kind: 'unsupported',
  message: 'The game cannot judge this callout yet.',
  clause: unconfirmed,
  find: (part) =>
    part.controls
      .filter((c) => {
        const onHoles = findFeature(part, c.target.feature)?.kind === 'cylinders'
        const positions = controlsOn(part, c.target.feature).filter((o) => o.characteristic === 'position').length
        const known = c.characteristic === 'position' || (c.characteristic === 'perpendicularity' && c.target.attach === 'size' && c.segments.every((s) => s.diameter))
        const plain = c.segments.length === 1 && !c.composite && c.segments.every((s) => s.projected === undefined)
        return !plain || (onHoles && (!known || positions > 1))
      })
      .map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located, frame('perpendicularity', { value: 0.05 })])],
    invalid: [plate([located, frame('cylindricity', { attach: 'surface', diameter: false, datums: [] })]), plate([frame('position', { modifier: 'M', projected: 12 })]), plate([located, located])],
  },
}
