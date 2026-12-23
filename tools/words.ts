import { formatMm } from '../src/drawing/format'
import type { Form } from './sweep'

export const values = (range: Form['solved']): string =>
  !range ? '–' : range.min === range.max ? formatMm(range.min) : `${formatMm(range.min)} to ${formatMm(range.max)}`

/** Rounded down, so that nothing short of every good part reads as 100%. */
export const percent = (score: number): string => `${Math.floor(score * 100 + 1e-6)}%`
