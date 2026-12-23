import { formatMm } from '../src/drawing/format'
import type { Answer } from '../src/puzzle/schema'
import { usualForm } from '../src/puzzle/load'

const CIRCLED = { M: 'Ⓜ', L: 'Ⓛ' } as const

/** An answer on one line, such as `4X position ⌀0.2 Ⓜ A`. `as` gives text to show in place of the first frame's numbers. */
export function describeAnswer({ count, ...frames }: Answer, as?: { value: string; unequal?: string | undefined }): string {
  const list = Object.entries(frames).flatMap(([name, frame]) => (frame ? [[name as keyof typeof frames, frame] as const] : []))
  const words = list.map(([name, f], i) => {
    const usual = usualForm(name)
    const { diameter = usual.diameter, attach = usual.attach } = f
    return [
      name.replaceAll('-', ' '),
      `${diameter ? '⌀' : ''}${i === 0 && as ? as.value : formatMm(f.value)}`,
      f.modifier && CIRCLED[f.modifier],
      f.unequal !== undefined && `U ${(i === 0 && as?.unequal) || formatMm(f.unequal)}`,
      f.datums.map((d) => d.letter + (d.boundary ? ` ${CIRCLED[d.boundary]}` : '')).join(' | ') || 'with no datum',
      attach !== usual.attach && `on the ${attach === 'size' ? 'size dimension' : 'surface'}`,
    ].filter(Boolean).join(' ')
  })
  return [count !== undefined && `${count}X`, words.join(' + ') || 'no frame'].filter(Boolean).join(' ')
}
