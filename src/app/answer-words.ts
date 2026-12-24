import { controlsOn, type Part } from '../engine'
import { frameWords } from '../drawing/cells'
import { formatLimits } from '../drawing/format'
import { answerToParts, ofThickness, type Puzzle, usualForm } from '../puzzle/load'
import { featuresOf } from '../puzzle/answers'
import type { Answer, Drawn } from '../puzzle/schema'
import type { Act } from './acts/types'

/**
 * What the player has put on the drawing, on one line. `counted` says so when the callout should have a count and has
 * none, and `placeName` what the places for a frame are called, for one that is not where its symbol usually goes.
 */
export function answerWords(puzzle: Puzzle, drawn: Drawn, counted = false, placeName?: Act['placeName']): string {
  const parts = answerToParts(puzzle, drawn)
  const features = featuresOf(puzzle.problem)
  return features.map((feature) => {
    const words = wordsOn(puzzle, parts.find((p) => p.features.some((f) => f.id === feature)) ?? parts[0], feature, drawn[feature] ?? {}, counted, placeName)
    return features.length > 1 ? `${capital(calledIn(puzzle, feature))}: ${words}` : capital(words)
  }).join('. ')
}

/**
 * What one of the player's features is called. Where they are on several parts, each part with only one of them goes by its
 * own name, because that is what the player thinks about.
 */
export function calledIn({ own }: Pick<Puzzle, 'own'>, feature: string): string {
  const { part = '' } = own.find((o) => o.feature === feature) ?? {}
  const alone = own.some((o) => o.part !== part) && own.filter((o) => o.part === part).length === 1
  return (alone ? part : feature).replaceAll('-', ' ')
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

function wordsOn(puzzle: Puzzle, part: Part, feature: string, answer: Answer, counted: boolean, placeName?: Act['placeName']): string {
  const frames = controlsOn(part, feature).map((control) => {
    const { attach } = control.target
    return `${frameWords(control)}${placeName && attach !== usualForm(control.characteristic).attach ? `, on the ${placeName(attach, feature)}` : ''}`
  })
  const drawable = puzzle.own.some((o) => o.feature === feature && o.tools.length)
  const words = [...(answer.count ? [`${answer.count}X`] : counted ? ['no count'] : []), ...(answer.size ? [ofThickness(puzzle, feature) ? `${formatLimits(answer.size)} thick` : `⌀${formatLimits(answer.size)}`] : []), ...(frames.length || !drawable ? frames : ['no frame'])].join(', ')
  return words || 'as it was'
}
