import type { Characteristic, Control, MaterialModifier } from '../engine'
import { firstSegment } from '../engine'
import { formatMm } from './format'
import { textWidth } from './glyphs'

/** One compartment of a feature control frame. */
export type Cell = { width: number; symbol?: Characteristic; text?: string; modifier?: MaterialModifier }
export type FrameShape = { cells: Cell[]; width: number; height: number; size: number }

export function frameShape(control: Control, size: number): FrameShape {
  const { value, diameter, modifier, unequal, datums } = firstSegment(control)
  const cell = (text: string, m?: MaterialModifier): Cell =>
    ({ text, width: textWidth(text, size) + (m ? size * 1.5 : 0) + 15, ...(m && { modifier: m }) })
  const cells: Cell[] = [
    { symbol: control.characteristic, width: size * 1.9 },
    cell(`${diameter ? '⌀' : ''}${formatMm(value)}${unequal === undefined ? '' : ` U ${formatMm(unequal)}`}`, modifier),
    ...datums.map((d) => cell(d.letter, d.boundary)),
  ]
  return { cells, width: cells.reduce((sum, c) => sum + c.width, 0), height: Math.round(size * 1.65), size }
}

/** The frame read aloud, for screen readers. */
export function frameWords(control: Control): string {
  const { value, diameter, modifier, datums } = firstSegment(control)
  const at = { M: ' at MMC', L: ' at LMC' }
  const boundary = { M: ' at MMB', L: ' at LMB' }
  const to = datums.map((d) => d.letter + (d.boundary ? boundary[d.boundary] : '')).join(', ')
  return `${control.characteristic.replaceAll('-', ' ')} ${diameter ? 'diameter ' : ''}${formatMm(value)}${modifier ? at[modifier] : ''}${to ? ` to ${to}` : ', no datums'}`
}
