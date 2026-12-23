import type { Part } from '../../engine'
import { formatMm } from '../../drawing/format'
import { exampleThickness } from '../../stage/thickness'
import type { Slider } from './types'

/** The as-made rule for how thick a plate is, for any act whose part has a thickness. */
export function thicknessSlider(part: Part, share: number, bowed: number, label: string, small: boolean): Slider[] {
  const made = exampleThickness(part, share, bowed)
  if (!made) return []
  return [{
    key: 'thick', label, value: share, min: 0, max: 1, step: 0.02, ends: small ? ['thin', 'thick'] : ['thinnest', 'thickest'],
    spoken: `${formatMm(made.size)} millimetres`, readout: made.size.toFixed(2),
  }]
}

/** Said after what holds the face flat, since both belong to the same two faces. */
export const thicknessWords = ({ thickness }: Part): string => (thickness ? ` The part is ${formatMm(thickness.min)} to ${formatMm(thickness.max)} thick.` : '')
