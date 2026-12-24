import type { Control } from '../engine'
import { profile } from '../parts/callouts'
import { frameShape } from './cells'
import { textWidth } from './glyphs'
import type { Box, PlacedFrame } from './layout'

/** For every surface without a callout of its own: a general profile, and where its basic shape comes from. */
export const NOTE = ['ALL OVER, UNLESS SHOWN', 'BASIC SHAPE FROM THE MODEL'] as const
/** The same words on more lines, where there is less room beside them. */
const NARROW = [['ALL OVER,', 'UNLESS SHOWN'], ['BASIC SHAPE', 'FROM THE MODEL']] as const
export type NoteForm = 'wide' | 'narrow'
const [SMALL, ROW] = [13, 17]

/** `rows` has the words above the frame, and the words below it. Each has the place of its first line. */
export type GeneralNote = { size: number; row: number; frame: PlacedFrame | undefined; lines: readonly { x: number; y: number; rows: readonly string[] }[] }
export type NoteSize = { width: number; height: number; at: (x: number, y: number) => { note: GeneralNote; box: Box } }

/** How much room the note takes, and the note once there is a place for it. */
export function generalNote(control: Control | undefined, text: number, form: NoteForm = 'wide'): NoteSize {
  const shape = control && frameShape(control, text)
  const [over, under]: readonly (readonly string[])[] = form === 'narrow' ? NARROW : NOTE.map((n) => [n])
  const [above, below] = [over ?? [], under ?? []]
  const width = Math.max(shape?.width ?? 0, ...[...above, ...below].map((n) => textWidth(n, SMALL) + 6))
  const frameAt = (above.length - 1) * ROW + SMALL + 8
  const height = frameAt + (shape?.height ?? 0) + below.length * ROW + 3
  return {
    width, height,
    at: (x, y) => ({
      note: {
        size: SMALL, row: ROW, frame: control && shape && { control, shape, x, y: y + frameAt },
        lines: [{ x, y: y + SMALL, rows: above }, { x, y: y + frameAt + (shape?.height ?? 0) + SMALL + 3, rows: below }],
      },
      box: { x, y, width, height },
    }),
  }
}

/** The general profile of a part whose own features do not say what the rest of it looks like. */
export const generalProfile = (value: number, ...datums: string[]): Control => profile('shape', value, ...datums)
