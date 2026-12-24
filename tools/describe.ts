import { formatLimits, formatMm } from '../src/drawing/format'
import { ofThickness, type Puzzle, usualForm } from '../src/puzzle/load'
import { featuresOf } from '../src/puzzle/answers'
import { type Answer, type Drawn, framesOf } from '../src/puzzle/schema'

const CIRCLED = { M: 'Ⓜ', L: 'Ⓛ' } as const

/** An answer on one line, such as `4X position ⌀0.2 Ⓜ A`. `as` gives text to show in place of the first frame's numbers, and `thick` says that its size is a thickness. */
export function describeAnswer(answer: Answer, thick: boolean, as?: { value: string; unequal?: string | undefined }): string {
  const { count, size } = answer
  const words = framesOf(answer).map(([name, f], i) => {
    const usual = usualForm(name)
    const { diameter = usual.diameter, attach = usual.attach } = f
    return [
      name.replaceAll('-', ' '),
      `${diameter ? '⌀' : ''}${i === 0 && as ? as.value : formatMm(f.value)}`,
      f.modifier && CIRCLED[f.modifier],
      f.projected !== undefined && `Ⓟ ${formatMm(f.projected)}`,
      f.unequal !== undefined && `U ${(i === 0 && as?.unequal) || formatMm(f.unequal)}`,
      f.datums.map((d) => d.letter + (d.boundary ? ` ${CIRCLED[d.boundary]}` : '')).join(' | ') || 'with no datum',
      attach !== usual.attach && `on the ${attach === 'size' ? 'size dimension' : 'surface'}`,
    ].filter(Boolean).join(' ')
  })
  return [count !== undefined && `${count}X`, size && (thick ? `${formatLimits(size)} thick` : `⌀${formatLimits(size)}`), words.join(' + ') || 'no frame'].filter(Boolean).join(' ')
}

/** What an answer on one feature is called: by itself where the player has only that one, and otherwise after its name, or after its part's name where there are several of those. */
export const about = ({ problem, own }: Puzzle, feature: string, words: string): string =>
  (featuresOf(problem).length > 1 ? `${((problem.also && own.find((o) => o.feature === feature)?.part) ?? feature).replaceAll('-', ' ')}: ${words}` : words)

/** Everything on a drawing, on one line. */
export const describeDrawn = (puzzle: Puzzle, drawn: Drawn): string =>
  featuresOf(puzzle.problem).map((f) => {
    const words = describeAnswer(drawn[f] ?? {}, ofThickness(puzzle, f))
    // Where only the size can be set, there is no frame to leave out.
    return about(puzzle, f, puzzle.own.some((o) => o.feature === f && !o.tools.length) ? words.replace(/ no frame$/, '') : words)
  }).join(', ')
