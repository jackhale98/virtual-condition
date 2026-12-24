import type { Characteristic, Control } from '../engine'
import { firstSegment } from '../engine'
import { formatMm } from './format'
import { textWidth } from './glyphs'

/** Text or a circled letter, in the order it is read. */
export type Bit = { text: string } | { circled: 'M' | 'L' | 'U' | 'P' }
/** One compartment of a feature control frame. */
export type Cell = { width: number; symbol?: Characteristic; bits: Bit[] }
export type FrameShape = { cells: Cell[]; width: number; height: number; size: number }

/** Room for a circled letter, as a share of the text size. */
export const CIRCLED = 1.5
export const bitWidth = (bit: Bit, size: number): number => ('text' in bit ? textWidth(bit.text, size) : size * CIRCLED)

export function frameShape(control: Control, size: number): FrameShape {
  const { value, diameter, modifier, unequal, projected, datums } = firstSegment(control)
  const cell = (...bits: (Bit | undefined)[]): Cell => {
    const list = bits.filter((b) => b !== undefined)
    return { bits: list, width: list.reduce((sum, b) => sum + bitWidth(b, size), 15) }
  }
  const cells: Cell[] = [
    { symbol: control.characteristic, width: size * 1.9, bits: [] },
    cell({ text: `${diameter ? '⌀' : ''}${formatMm(value)}` }, modifier && { circled: modifier }, ...(unequal === undefined ? [] : [{ circled: 'U' } as const, { text: ` ${formatMm(unequal)}` }]), ...(projected === undefined ? [] : [{ circled: 'P' } as const, { text: ` ${formatMm(projected)}` }])),
    ...datums.map((d) => cell({ text: d.letter }, d.boundary && { circled: d.boundary })),
  ]
  return { cells, width: cells.reduce((sum, c) => sum + c.width, 0), height: Math.round(size * 1.65), size }
}

/** The frame read aloud, for screen readers. */
export function frameWords(control: Control): string {
  const { value, diameter, modifier, unequal, projected, datums } = firstSegment(control)
  const at = { M: ' at MMC', L: ' at LMC' }
  const boundary = { M: ' at MMB', L: ' at LMB' }
  const to = datums.map((d) => d.letter + (d.boundary ? boundary[d.boundary] : '')).join(', ')
  const share = unequal === undefined ? '' : `, unequally disposed with ${formatMm(unequal)} outside`
  return `${control.characteristic.replaceAll('-', ' ')} ${diameter ? 'diameter ' : ''}${formatMm(value)}${modifier ? at[modifier] : ''}${share}${projected === undefined ? '' : `, projected ${formatMm(projected)}`}${to ? ` to ${to}` : ', no datums'}`
}
