import { datumLetters, findFeature, isRunout } from '../../model/lookup'
import { frame, shaft } from '../examples'
import { type Rule, unconfirmed } from '../types'

export const runoutNeedsAxis: Rule = {
  id: 'runout-needs-axis',
  kind: 'standard',
  message: 'Runout is measured as the part turns about a datum axis, so it needs a datum that gives an axis.',
  clause: unconfirmed,
  find: (part) => {
    const givesAxis = (letter: string) => {
      const datum = part.datumFeatures.find((d) => d.letter === letter)
      const kind = datum && findFeature(part, datum.feature)?.kind
      return kind === 'turned' || kind === 'cylinders'
    }
    return part.controls
      .filter((c) => isRunout(c) && c.segments.some((s) => !datumLetters(s).some(givesAxis)))
      .map((c) => ({ control: c.id }))
  },
  examples: {
    valid: [shaft([frame('total-runout')])],
    invalid: [shaft([frame('total-runout', { datums: [] })])],
  },
}
