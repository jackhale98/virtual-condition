import { controlsOn, findFeature, isRunout } from '../../model/lookup'
import type { Control, Part } from '../../model/types'
import { curvedPlate, frame, located, plate, shaft } from '../examples'
import { type Rule, unconfirmed } from '../types'

function canJudge(part: Part, control: Control): boolean {
  const { characteristic, segments, composite, target } = control
  const [segment] = segments
  const feature = findFeature(part, target.feature)
  if (!segment || !feature || segments.length > 1 || composite || segment.projected !== undefined) return false
  if (controlsOn(part, feature.id).filter((c) => c.characteristic === characteristic).length > 1) return false

  const letters = segment.datums.map((d) => d.letter)
  const plain = segment.datums.every((d) => !d.boundary)
  const seated = letters.join() === part.seating.join()
  switch (feature.kind) {
    // Faces are only used as datums so far. Their own controls are shown but not scored.
    case 'plane':
      return target.attach === 'surface' && (characteristic === 'flatness' || characteristic === 'perpendicularity')
    case 'cylinders':
      return target.attach === 'size' && letters.join() === part.seating[0]
        && (characteristic === 'position' || (characteristic === 'perpendicularity' && segment.diameter))
    case 'edge':
      return target.attach === 'surface' && characteristic === 'profile-of-a-surface' && seated && plain
    case 'turned':
      return isRunout(control) && seated
  }
}

export const judgedYet: Rule = {
  id: 'judged-yet',
  kind: 'unsupported',
  message: 'The game cannot judge this callout yet.',
  clause: unconfirmed,
  find: (part) => part.controls.filter((c) => !canJudge(part, c)).map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located, frame('perpendicularity', { value: 0.05 })])],
    invalid: [
      curvedPlate([frame('profile-of-a-surface', { datums: ['A', 'C', 'B'].map((letter) => ({ letter })) })]),
      shaft([frame('total-runout', { datums: [{ letter: 'A' }] })]),
      plate([located, frame('cylindricity', { attach: 'surface', diameter: false, datums: [] })]), plate([frame('position', { modifier: 'M', projected: 12 })]), plate([located, located])],
  },
}
