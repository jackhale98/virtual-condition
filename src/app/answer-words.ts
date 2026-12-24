import { controlsOn } from '../engine'
import { frameWords } from '../drawing/cells'
import { formatLimits } from '../drawing/format'
import { answerToPart, ofThickness, type Puzzle } from '../puzzle/load'
import type { Answer } from '../puzzle/schema'

/** What the player has put on the drawing, on one line. `counted` says so when the callout should have a count and has none. */
export function answerWords(puzzle: Puzzle, answer: Answer, counted = false): string {
  const frames = controlsOn(answerToPart(puzzle, answer), puzzle.problem.player.feature).map(frameWords)
  const words = [...(answer.count ? [`${answer.count}X`] : counted ? ['no count'] : []), ...(answer.size ? [ofThickness(puzzle) ? `${formatLimits(answer.size)} thick` : `⌀${formatLimits(answer.size)}`] : []), ...(frames.length || !puzzle.player.tools.length ? frames : ['no frame'])].join(', ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
