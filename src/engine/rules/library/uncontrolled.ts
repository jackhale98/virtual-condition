import { findLoose } from '../audit'
import { curvedPlate, frame, housing, located, locatedFrom, plate, shaft, spigot } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const uncontrolled: Rule = {
  id: 'uncontrolled',
  kind: 'incomplete',
  message: 'This feature is not fully controlled, so the shop could make it almost anywhere.',
  clause: unconfirmed,
  find: findLoose,
  examples: {
    valid: [plate([located]), curvedPlate([frame('profile-of-a-surface')]), shaft([frame('total-runout')]), housing([locatedFrom('A', 'B', 'C')]), spigot([locatedFrom('A')])],
    invalid: [plate([]), plate([frame('position', { datums: [] })]), plate([frame('perpendicularity', { modifier: 'M' })]), curvedPlate([]), curvedPlate([frame('profile-of-a-surface', { datums: [] })]), curvedPlate([frame('profile-of-a-surface', { datums: [{ letter: 'A' }, { letter: 'B' }] })]), housing([locatedFrom('A', 'B')]), spigot([locatedFrom('B')]), shaft([]), shaft([frame('cylindricity', { datums: [] })])],
  },
}
