import { controlsOn, findFeature, isRunout } from '../../model/lookup'
import { measuredFrom } from '../../model/measured'
import { axesOf, behindOf, sidesOf } from '../../model/sides'
import type { Control, Part } from '../../model/types'
import { bossPlate, curvedPlate, flange, footed, frame, gearHousing, housing, located, locatedFrom, plate, rod, seal, shaft, spacer, spigot, tappedPlate } from '../examples'
import { type Able, type Rule, unconfirmed } from '../types'

const threaded = (options: Parameters<typeof frame>[1] = {}) => frame('position', { datums: ['A', 'B', 'C'].map((letter) => ({ letter })), ...options })

const isFlat = (part: Part, letter: string | undefined) => {
  const datum = part.datumFeatures.find((d) => d.letter === letter)
  const kind = datum?.attach === 'surface' ? findFeature(part, datum.feature)?.kind : undefined
  return kind === 'plane' || kind === 'slab'
}

function canJudge(part: Part, control: Control, { anyOrder = false, anySide = false }: Able): boolean {
  const { characteristic, segments, composite, target } = control
  const [segment] = segments
  const feature = findFeature(part, target.feature)
  if (!segment || !feature || segments.length > 1 || composite) return false
  const tapped = feature.kind === 'cylinders' && feature.thread !== undefined
  if (segment.projected !== undefined && !tapped) return false
  if (controlsOn(part, feature.id).filter((c) => c.characteristic === characteristic).length > 1) return false

  const letters = segment.datums.map((d) => d.letter)
  const plain = segment.datums.every((d) => !d.boundary)
  const seated = letters.join() === part.seating.join()
  switch (feature.kind) {
    // Faces are only used as datums so far. Their own controls are shown but not scored.
    case 'plane':
      if (target.attach !== 'surface') return false
      // One that is placed is placed from the datums that the part seats on before it.
      if (characteristic === 'profile-of-a-surface') return plain && letters.length > 0 && letters.join() === part.seating.slice(0, letters.length).join()
      return characteristic === 'flatness' || characteristic === 'perpendicularity'
    case 'cylinders':
      // On a thread, a modifier would be about its pitch diameter.
      if (tapped) return characteristic === 'position' && target.attach === 'size' && !segment.modifier && plain && (seated || measuredFrom(part, feature.id, segment)?.how === 'square')
      if (characteristic === 'straightness') {
        // On its own a rod or a pin. With a frame that also holds it square, the two would have to be taken together.
        return feature.centers.length === 1 && feature.material === 'external' && letters.length === 0
          && (target.attach === 'surface' || controlsOn(part, feature.id).every((c) => c === control || c.target.attach === 'surface'))
      }
      if (target.attach !== 'size' || !plain || letters.length === 0) return false
      // Datums that the part seats on later may be left out here. The audit has already asked for those that matter.
      return (characteristic === 'position' ? measuredFrom(part, feature.id, segment) !== undefined || (anyOrder && sidesOf(part) !== undefined && axesOf(part, letters) !== undefined) || (anySide && behindOf(part, letters) !== undefined) : letters.join() === part.seating.slice(0, letters.length).join())
        && (characteristic === 'position' || (characteristic === 'perpendicularity' && segment.diameter && letters.length === 1 && isFlat(part, letters[0])))
    case 'slab':
      if (characteristic === 'flatness') return target.attach === 'surface' || segment.modifier !== 'L'
      return characteristic === 'parallelism' && target.attach === 'surface' && feature.from !== undefined && letters.join() === part.seating[0]
    case 'edge':
      // Datums that the part seats on later may be left out here too, for an edge that is the same all along what those stop.
      return target.attach === 'surface' && characteristic === 'profile-of-a-surface' && plain && letters.join() === part.seating.slice(0, letters.length).join()
    case 'cradle':
      return target.attach === 'surface' && characteristic === 'profile-of-a-surface' && seated && plain
    case 'turned':
      return characteristic === 'cylindricity' ? !segment.modifier && letters.length === 0 : isRunout(control) && seated
  }
}

export const judgedYet: Rule = {
  id: 'judged-yet',
  kind: 'unsupported',
  message: 'The game cannot judge this callout yet.',
  clause: unconfirmed,
  find: (part, able) => part.controls.filter((c) => !canJudge(part, c, able)).map((c) => ({ control: c.id })),
  examples: {
    valid: [plate([located, frame('perpendicularity', { value: 0.05 })]), housing([locatedFrom('A', 'B', 'C')]), gearHousing([locatedFrom('A', 'D', 'B')]), gearHousing([locatedFrom('D', 'A', 'B')]), spigot([locatedFrom('A')]), footed([locatedFrom('A')]), rod([frame('straightness', { datums: [] })]), spacer([frame('parallelism')]), shaft([frame('total-runout'), frame('cylindricity', { attach: 'surface', diameter: false, datums: [] })]), tappedPlate([threaded()]), tappedPlate([threaded({ projected: 12 })]), flange([threaded({ projected: 40 })]), flange([frame('position', { datums: ['A', 'D', 'C'].map((letter) => ({ letter })) })])],
    invalid: [
      seal([frame('flatness', { attach: 'size', modifier: 'L', datums: [] })]),
      bossPlate([frame('perpendicularity'), frame('straightness', { attach: 'size', diameter: true, datums: [] })]),
      curvedPlate([frame('profile-of-a-surface', { datums: ['A', 'C', 'B'].map((letter) => ({ letter })) })]),
      shaft([frame('total-runout', { datums: [{ letter: 'A' }] })]),
      shaft([frame('total-runout'), frame('cylindricity', { attach: 'size', diameter: false, modifier: 'M', datums: [] })]),
      housing([locatedFrom('A', 'C', 'B')]),
      gearHousing([locatedFrom('A', 'B', 'D')]),
      tappedPlate([threaded({ modifier: 'M' })]),
      tappedPlate([threaded(), frame('perpendicularity')]),
      flange([frame('position', { datums: ['D', 'A', 'C'].map((letter) => ({ letter })) })]),
      spigot([frame('position', { datums: [{ letter: 'A', boundary: 'L' }] })]),
      footed([locatedFrom('A')], [frame('profile-of-a-surface', { feature: 'foot', datums: [{ letter: 'A', boundary: 'M' }] })]),
      footed([locatedFrom('A')], [frame('profile-of-a-surface', { feature: 'foot', datums: [{ letter: 'B' }] })]),
      plate([located, frame('cylindricity', { attach: 'surface', diameter: false, datums: [] })]), plate([frame('position', { modifier: 'M', projected: 12 })]), plate([located, located])],
  },
}
