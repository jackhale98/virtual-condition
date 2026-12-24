import type { Verdict } from '../engine'
import { asWritten, featuresOf } from '../puzzle/answers'
import type { Drawn } from '../puzzle/schema'
import { answerWords } from './answer-words'
import type { Entry } from './puzzles'

export const PROJECT = 'https://github.com/jackhale98/virtual-condition'

/*
 * Reports and ideas go to the project's page on GitHub as a new issue. The game only opens the form there, with what
 * it knows filled in. The person sees all of it, and nothing is kept until they send it themselves. The boxes are in
 * `.github/ISSUE_TEMPLATE`, and a test checks that each one filled in here exists.
 */
const issue = (form: string, boxes: Readonly<Record<string, string>> = {}) => `${PROJECT}/issues/new?${new URLSearchParams({ template: form, ...boxes }).toString()}`

export const ideaLink = issue('idea.yml')

/** The commit this copy of the game was built from. Set in `.github/workflows/ci.yml`. */
const BUILD = import.meta.env.VITE_BUILD?.slice(0, 7) ?? 'a copy built by hand'

/** An answer the way puzzle files write it, so that a report can be pasted under `expect` and tried again. */
const inFile = (_key: string, value: unknown): unknown => (value && typeof value === 'object' && 'min' in value && 'max' in value ? [value.min, value.max] : value)

function shopWords({ verdict, broken }: Shop): string {
  if (broken !== undefined) return `The game stopped with: ${broken}`
  if (!verdict) return 'Not sent to the shop yet.'
  const { outcome, margin, score, rules } = verdict
  return [outcome, margin !== undefined && `margin ${Number(margin.toFixed(4))}`, score !== undefined && `score ${Number(score.toFixed(3))}`, ...new Set(rules.map((r) => r.rule))].filter(Boolean).join(', ')
}

type Shop = { verdict?: Verdict | undefined; broken?: string | undefined; /** What the player said of each quote, where there are any. */ order?: string }

/** Where to report a mistake in a puzzle, with the drawing as it is now and what the shop said about it. */
export function reportLink(entry: Entry | undefined, drawn: Drawn, shop: Shop): string {
  if (!entry) return issue('puzzle.yml', { shop: shopWords(shop), build: BUILD })
  const { puzzle, approved } = entry
  return issue('puzzle.yml', {
    title: `${puzzle.title}: `,
    puzzle: `${puzzle.id} (${approved ? 'approved' : 'draft'})`,
    drawing: [answerWords(puzzle, drawn), JSON.stringify(asWritten(featuresOf(puzzle.problem), drawn), inFile), ...(shop.order ? [shop.order] : [])].join('\n'),
    shop: shopWords(shop),
    build: BUILD,
  })
}
