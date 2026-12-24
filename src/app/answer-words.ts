import { controlsOn, type Part } from '../engine'
import { frameWords } from '../drawing/cells'
import { formatLimits } from '../drawing/format'
import { answerToPart, ofThickness, type Puzzle, usualForm } from '../puzzle/load'
import type { Answer, Drawn } from '../puzzle/schema'
import type { Act } from './acts/types'

/**
 * What the player has put on the drawing, on one line. `counted` says so when the callout should have a count and has
 * none, and `placeName` what the places for a frame are called, for one that is not where its symbol usually goes.
 */
export function answerWords(puzzle: Puzzle, drawn: Drawn, counted = false, placeName?: Act['placeName']): string {
  const { features } = puzzle.problem.player
  const part = answerToPart(puzzle, drawn)
  return features.map((feature) => {
    const words = wordsOn(puzzle, part, feature, drawn[feature] ?? {}, counted, placeName)
    return features.length > 1 ? `${capital(feature.replaceAll('-', ' '))}: ${words}` : capital(words)
  }).join('. ')
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

function wordsOn(puzzle: Puzzle, part: Part, feature: string, answer: Answer, counted: boolean, placeName?: Act['placeName']): string {
  const frames = controlsOn(part, feature).map((control) => {
    const { attach } = control.target
    return `${frameWords(control)}${placeName && attach !== usualForm(control.characteristic).attach ? `, on the ${placeName(attach, feature)}` : ''}`
  })
  return [...(answer.count ? [`${answer.count}X`] : counted ? ['no count'] : []), ...(answer.size ? [ofThickness(puzzle) ? `${formatLimits(answer.size)} thick` : `⌀${formatLimits(answer.size)}`] : []), ...(frames.length || !puzzle.player.tools.length ? frames : ['no frame'])].join(', ')
}
