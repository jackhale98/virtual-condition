import { createHash } from 'node:crypto'
import { parse } from 'yaml'
import { z } from 'zod'
import { checkDrawing, createJudge, createTrial, type FeatureState, findLoose, rules, shows, type Verdict } from '../src/engine'
import { formatLimits, formatMm } from '../src/drawing/format'
import { answerToPart, answerToParts, loadPuzzle, ofThickness, type Puzzle } from '../src/puzzle/load'
import { featuresOf } from '../src/puzzle/answers'
import { type Answer, type Drawn, framesOf, type PuzzleFile, readFile } from '../src/puzzle/schema'
import { describeDrawn } from './describe'
import { type Sweep, sweep } from './sweep'

export type Checked = {
  /** Anything here must be put right. */
  problems: string[]
  /** Things still to come, which are not mistakes. */
  notes: string[]
  puzzle?: Puzzle
  sweep?: Sweep
  /** The mark that ties an approval to what was approved. Only given when nothing is wrong. */
  content?: string
}

type Input = {
  folder: string
  text: string
  review: string
  /** Pages that exist in the handbook. */
  topics: readonly string[]
  /** Whether the puzzle can be played, so that its handbook pages must be ready. */
  needed?: boolean
}

export const reviewFile = z.strictObject({
  status: z.enum(['draft', 'changes-requested', 'approved'], 'The status must be draft, changes-requested or approved.'),
  reviewer: z.string().optional(),
  date: z.string().optional(),
  content: z.string('Put the content mark in quotes.').optional(),
  notes: z.string().optional(),
  /** What the author would like the reviewer to decide. */
  questions: z.array(z.string()).default([]),
})

/** What is wrong with a review record, given the mark of the thing as it is now. */
export function reviewProblems(text: string, content: string | undefined): string[] {
  const read = reviewFile.safeParse(parse(text))
  if (!read.success) return [`review.yaml: ${z.prettifyError(read.error)}`]
  const review = read.data
  if (review.status !== 'approved') return []
  const missing = (['reviewer', 'date', 'content'] as const).filter((key) => !review[key])
  if (missing.length) return [`It is marked approved, but review.yaml has no ${missing.join(' or ')}.`]
  // With other problems there is no mark to compare, and those are reported by themselves.
  if (content !== undefined && review.content !== content) {
    return [`It was approved on ${review.date}, but it has changed since. Review it again, or set the status back to draft.`]
  }
  return []
}

/** The same text for the same content, whatever order its keys were written in. */
const canonical = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)

/**
 * A short mark for something that was reviewed. For a puzzle it covers what the reviewer saw: the
 * file without its comments, how each answer was judged, and the words of the rules. Other changes to
 * the code leave it alone, so an approval lasts until something the reviewer approved is different.
 */
export const fingerprint = (facts: object): string => createHash('sha256').update(canonical(facts)).digest('hex').slice(0, 12)

/** The player's part that fails, for those kinds of work that a single one can be tried for. */
const madeAs = ({ worst }: Verdict): FeatureState | undefined => (worst?.type === 'min-wall' ? { kind: 'cylinders', cylinders: [worst.state] } : undefined)

const works = (v: Verdict) => v.outcome === 'solved' || v.outcome === 'wasteful'
const said = (v: Verdict) => (v.outcome === 'sent-back' ? `is sent back for ${v.rules.map((r) => r.rule).join(', ')}` : { jams: 'jams', wasteful: 'is wasteful', solved: 'solves the puzzle' }[v.outcome])

const FORM: ReadonlySet<string> = new Set(['straightness', 'flatness', 'cylindricity'])

/** The answer with one thing missing at a time: a frame, a datum reference or the count. `bySize` is for a face that its thickness holds already. */
export function weakened(answer: Answer, bySize = false): Answer[] {
  const { count, ...rest } = answer
  const found: Answer[] = count === undefined ? [] : [{ ...rest }]
  for (const [name, frame] of framesOf(answer)) {
    // Without a form control the size limits still hold the shape, by Rule #1, so nothing is left loose.
    if (!bySize && !FORM.has(name)) found.push({ ...answer, [name]: undefined })
    frame.datums.forEach((_, i) => found.push({ ...answer, [name]: { ...frame, datums: frame.datums.filter((_d, j) => j !== i) } }))
  }
  return found
}

/** Everything that can be checked about a puzzle without a person. */
export function checkPuzzle({ folder, text, review, topics, needed = true }: Input): Checked {
  const problems: string[] = []
  const notes: string[] = []
  const done = (): Checked => ({ problems: [...problems, ...reviewProblems(review, undefined)], notes })

  let puzzle: Puzzle
  let file: PuzzleFile
  try {
    file = readFile(parse(text))
    puzzle = loadPuzzle(text)
  } catch (error) {
    problems.push(error instanceof z.ZodError ? z.prettifyError(error) : String(error))
    return done()
  }

  if (puzzle.id !== folder) problems.push(`The id is ${puzzle.id}, but the folder is called ${folder}.`)
  for (const [key, value] of Object.entries(file)) if (JSON.stringify(value).includes('TODO')) problems.push(`"${key}" still says TODO.`)
  for (const topic of puzzle.teaches) {
    if (topics.includes(topic) || topic === 'TODO') continue
    const says = `"${topic}" is taught here but has no page in the handbook.`
    if (needed) problems.push(says)
    else notes.push(says)
  }
  for (const { rule } of puzzle.expect) if (rule && !rules.some((r) => r.id === rule)) problems.push(`${rule}: no such rule.`)

  // The drawings the player is given must be complete, apart from what is the player's own.
  const { problem, reference } = puzzle
  const owned = [{ ...problem.player, reference: problem.reference }, ...problem.also ?? []]
  for (const part of problem.parts) {
    const player = owned.find((o) => o.part === part.id)
    if (!player) {
      const broken = checkDrawing(part)
      if (broken.length) problems.push(`The ${part.id} breaks ${broken.map((h) => h.rule).join(', ')}, and the player cannot change it.`)
    } else {
      const loose = findLoose(part).map((l) => l.feature).filter((f) => !player.features.includes(f))
      if (loose.length) problems.push(`On the ${part.id}, ${loose.join(', ')} is not fully controlled, and the player cannot change it.`)
    }
  }
  const broken = owned.flatMap((o) => checkDrawing(o.reference))
  if (broken.length) problems.push(`The reference answer is sent back for ${broken.map((h) => h.rule).join(', ')}.`)
  if (problems.some((p) => p.includes('breaks') || p.includes('sent back'))) return done()

  let judge: ReturnType<typeof createJudge>
  try {
    judge = createJudge(problem)
  } catch (error) {
    problems.push(String(error))
    return done()
  }
  const judged = (drawn: Drawn) => judge(...answerToParts(puzzle, drawn))
  const says = (drawn: Drawn) => describeDrawn(puzzle, drawn)
  /** The best drawing with something else on one feature, for everything that `change` makes of what is there. */
  const instead = (change: (answer: Answer, feature: string) => Answer[]): Drawn[] => Object.entries(reference).flatMap(([feature, answer]) => change(answer, feature).map((other) => ({ ...reference, [feature]: other })))

  const best = judged(reference)
  if (best.outcome !== 'solved') problems.push(`The reference answer ${said(best)}.`)
  const known = new Set(puzzle.expect.filter((e) => e.outcome !== 'sent-back').map((e) => says(e.answer)))
  for (const drawn of instead((answer, feature) => weakened(answer, ofThickness(puzzle, feature)))) {
    if (known.has(says(drawn))) continue
    const verdict = judged(drawn)
    if (verdict.outcome !== 'sent-back') problems.push(`${says(drawn)}: something is missing, yet it ${said(verdict)}.`)
  }
  for (const [feature, answer] of Object.entries(reference)) for (const [name, frame] of framesOf(answer)) {
    const value = Math.round((frame.value + 0.01) * 1000) / 1000
    if (works(judged({ ...reference, [feature]: { ...answer, [name]: { ...frame, value } } }))) {
      problems.push(`With ${formatMm(value)} in place of ${formatMm(frame.value)}${featuresOf(problem).length > 1 ? ` on the ${feature.replaceAll('-', ' ')}` : ''} the part still works, so the reference is tighter than it needs to be.`)
    }
  }
  if (puzzle.startsFrom) {
    const drawn = says(puzzle.startsFrom)
    const verdict = judged(puzzle.startsFrom)
    // With a pallet of rejects to get back, the drawing works and only wastes good parts.
    if (verdict.outcome === 'solved' || (works(verdict) && !puzzle.rejects)) problems.push(`The drawing it starts from, ${drawn}, already ${verdict.outcome === 'solved' ? 'solves the puzzle' : 'works'}, so there is nothing to find.`)
    else if (!puzzle.expect.some((e) => says(e.answer) === drawn)) problems.push(`The drawing it starts from, ${drawn}, should be under expect, with what happens to it.`)
  }
  if (puzzle.quotes) {
    const [trial, all] = [createTrial(problem), puzzle.quotes.map((q) => ({ ...q, drawn: says(q.answer), verdict: judged(q.answer) }))]
    const some = (outcome: Verdict['outcome'], problem: string) => { if (!all.some((q) => q.verdict.outcome === outcome)) problems.push(problem) }
    some('jams', 'No quote lets through a part that fails, so there is nothing to prove about it.')
    some('wasteful', 'No quote turns down parts that work, so there is nothing to prove about it.')
    for (const { from, answer, drawn, verdict } of all) {
      if (verdict.outcome === 'sent-back') problems.push(`The quote from ${from}, ${drawn}, ${said(verdict)}.`)
      if (!puzzle.expect.some((e) => says(e.answer) === drawn)) problems.push(`The quote from ${from}, ${drawn}, should be under expect, with what happens to it.`)
      // The part that the judge gives as its reason has to be one that the player can be shown, and that proves it.
      const proof = verdict.outcome === 'wasteful' ? verdict.rejected : verdict.outcome === 'jams' ? madeAs(verdict) : undefined
      if (verdict.outcome === 'solved' || verdict.outcome === 'sent-back') continue
      const fault = verdict.outcome === 'jams' ? 'unsafe' : 'wasteful'
      if (!proof || !shows(trial(answerToPart(puzzle, answer), proof), fault)) problems.push(`Nothing proves that the quote from ${from} is ${fault}.`)
    }
  }
  for (const [feature, { size, ...rest }] of Object.entries(reference)) for (const wider of size ? [{ ...size, min: size.min - 0.01 }, { ...size, max: size.max + 0.01 }] : []) {
    if (works(judged({ ...reference, [feature]: { ...rest, size: wider } }))) problems.push(`With ${ofThickness(puzzle, feature) ? '' : '⌀'}${formatLimits(wider)} the part still works, so the size in the reference is tighter than it needs to be.`)
  }
  const expected = puzzle.expect.map(({ answer, outcome, margin, rule }) => {
    const verdict = judged(answer)
    const name = says(answer)
    if (verdict.outcome !== outcome) problems.push(`${name}: expected ${outcome}, but it ${said(verdict)}.`)
    else if (rule && !verdict.rules.some((r) => r.rule === rule)) problems.push(`${name}: expected the rule ${rule}, but it ${said(verdict)}.`)
    if (margin !== undefined && !(Math.abs((verdict.margin ?? NaN) - margin) < 1e-6)) {
      problems.push(`${name}: expected a margin of ${formatMm(margin)}, but it is ${verdict.margin === undefined ? 'never judged' : formatMm(verdict.margin)}.`)
    }
    return [name, verdict.outcome, Math.round((verdict.margin ?? 0) * 1e4), Math.round((verdict.score ?? 0) * 1e3)]
  })
  // The sweep is the slow part, and means little until the rest is right.
  if (problems.length) return { ...done(), puzzle }

  const swept = sweep(puzzle)
  for (const { words, score } of swept.better.slice(0, 3)) {
    problems.push(`${words} scores higher than the reference (${Math.round(score * 100)}%), so the reference is not the best answer.`)
  }
  if (problems.length) return { ...done(), puzzle, sweep: swept }

  const solving = swept.forms.flatMap((f) => (f.solved ? [[f.words, Math.round(f.solved.max * 1e3)]] : []))
  const used = new Set([...swept.sentBack.map((s) => s.rule), ...puzzle.expect.flatMap((e) => e.rule ?? [])])
  const messages = Object.fromEntries(rules.filter((r) => used.has(r.id)).map((r) => [r.id, r.message]))
  const content = fingerprint({ file, outcomes: [...expected, ...solving], messages })
  return { problems: reviewProblems(review, content), notes, puzzle, sweep: swept, content }
}
