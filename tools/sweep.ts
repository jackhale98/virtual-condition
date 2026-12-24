import { formatMm } from '../src/drawing/format'
import { createJudge, requireFeature, type Verdict } from '../src/engine'
import { answerToParts, ofThickness, type Puzzle, usualForm } from '../src/puzzle/load'
import { featuresOf } from '../src/puzzle/answers'
import { type Answer, type FrameName as Name, framesOf, type FrameSpec as Frame } from '../src/puzzle/schema'
import { about, describeAnswer } from './describe'

type Frames = Partial<Record<Name, Frame>>
type Range = { min: number; max: number }

/** One way of writing the callout, tried with many values. */
export type Form = {
  /** With `v` where the value goes. */
  words: string
  example: Answer
  /** Whether the ranges are exact to 0.001. If not, only a few values were tried. */
  exact: boolean
  /** Values that solve the puzzle. */
  solved?: Range | undefined
  /** Values that always work but scrap too many good parts. */
  wasteful?: Range | undefined
  /** The smallest value tried that lets a bad part through. */
  jamsFrom?: number | undefined
  bestScore: number
}
export type Sweep = {
  tried: number
  /** Forms in which at least one value works, best first. */
  forms: Form[]
  sentBack: { rule: string; count: number; example: string }[]
  /** Answers that accept more good parts than the reference does. There should be none. */
  better: { words: string; score: number }[]
}

const MODIFIERS = [undefined, 'M', 'L'] as const
const round = (n: number) => Math.round(n * 1000) / 1000

/** Every ordered choice of up to three of the letters, and none. */
function datumLists(letters: readonly string[]): string[][] {
  const lists: string[][] = [[]]
  for (const list of lists) if (list.length < 3) lists.push(...letters.filter((l) => !list.includes(l)).map((l) => [...list, l]))
  return lists
}

/** Tries these values, and then follows every change of outcome between two of them to 0.001. */
export function followed<T extends { value: number; outcome: string }>(values: readonly number[], at: (value: number) => T): T[] {
  const found = values.map(at)
  const between = (low: T, high: T): void => {
    if (low.outcome === high.outcome || round(high.value - low.value) <= 0.001) return
    const next = at(round((low.value + high.value) / 2))
    found.push(next)
    between(low, next)
    between(next, high)
  }
  for (const [i, low] of [...found].entries()) {
    const high = found[i + 1]
    if (high && i + 1 < values.length) between(low, high)
  }
  return found
}

/** Best first, and with the shortest words first among equals. */
const inOrder = (forms: readonly Form[]): Form[] => forms.toSorted((a, b) => Number(Boolean(b.solved)) - Number(Boolean(a.solved)) || b.bestScore - a.bestScore || a.words.length - b.words.length)

/** Tries a wide grid of answers, sensible and not, and sorts them by what happens. With several features, each has its own grid, with the reference on the others. */
export function sweep(puzzle: Puzzle): Sweep {
  const judge = createJudge(puzzle.problem)
  const all = featuresOf(puzzle.problem).map((feature) => sweepOne(puzzle, feature, judge))
  const rules = new Map<string, Sweep['sentBack'][number]>()
  for (const { sentBack } of all) for (const found of sentBack) rules.set(found.rule, { ...found, ...rules.get(found.rule), count: found.count + (rules.get(found.rule)?.count ?? 0) })
  return {
    tried: all.reduce((sum, s) => sum + s.tried, 0),
    forms: inOrder(all.flatMap((s) => s.forms)),
    sentBack: [...rules.values()].sort((a, b) => b.count - a.count),
    better: all.flatMap((s) => s.better),
  }
}

function sweepOne(puzzle: Puzzle, featureId: string, judge: ReturnType<typeof createJudge>): Sweep {
  const player = { only: puzzle.player.only, tools: puzzle.own.find((o) => o.feature === featureId)?.tools ?? [] }
  const reference = puzzle.reference[featureId] ?? {}
  const blank = answerToParts(puzzle, {})
  const part = blank.find((p) => p.features.some((f) => f.id === featureId)) ?? blank[0]
  const feature = part.features.find((f) => f.id === featureId)
  const { count, size } = reference
  // A reference of zero says nothing about which values to try, so those are taken from the bonus it can earn.
  const main = Math.max(0, ...framesOf(reference).map(([, f]) => f.value)) || (size ? round((size.max - size.min) / (player.tools.length ? 2 : 1)) : 0.2)

  const letters = [...new Set([...part.datumFeatures.map((d) => d.letter), ...part.seating])]
  const plain = datumLists(letters).map((list): Frame['datums'] => list.map((letter) => ({ letter })))
  const lists = [...plain, ...letters.map((letter): Frame['datums'] => [{ letter, boundary: 'M' }])]
  const members = feature?.kind === 'cylinders' ? requireFeature(part, feature.id, 'cylinders').centers.length : undefined
  const counts = members === undefined ? [undefined] : [members, undefined, members - 1, members + 1]

  // Zero, a trace, and steps up to two and a half times the reference. Single frames are then followed
  // to the exact value, to 0.001, at which the outcome changes.
  const values = [0, 0.001, ...Array.from({ length: 10 }, (_, i) => round((main * (i + 1)) / 4))]
  const unequals = (name: Name) => (name === 'profile-of-a-surface' ? [undefined, 0, 0.25, 0.5, 1] : [undefined])
  // A projected zone only means something on a thread: too low, as the reference, and too high.
  const { projected } = reference.position ?? {}
  const heights = (name: Name) => (name === 'position' && projected !== undefined ? [undefined, round(projected / 2), projected, round(projected * 1.5)] : [undefined])
  const shareWords: Partial<Record<number, string>> = { 0.25: 'v/4', 0.5: 'v/2', 1: 'v' }

  const thick = ofThickness(puzzle, featureId)
  const say = (answer: Answer, as?: { value: string; unequal?: string | undefined }) => about(puzzle, featureId, describeAnswer(answer, thick, as))
  const sign = thick ? '' : '⌀'
  let tried = 0
  const better: Sweep['better'] = []
  const verdicts = new Map<string, Verdict>()
  const sentBack = new Map<string, Sweep['sentBack'][number]>()
  const attempt = (answer: Answer): Verdict => {
    const key = JSON.stringify(answer)
    const known = verdicts.get(key)
    if (known) return known
    tried++
    const verdict = judge(...answerToParts(puzzle, { ...puzzle.reference, [featureId]: answer }))
    const rule = verdict.rules[0]?.rule
    if (rule) {
      const seen = sentBack.get(rule)
      sentBack.set(rule, seen ? { ...seen, count: seen.count + 1 } : { rule, count: 1, example: say(answer) })
    } else if (verdict.outcome !== 'jams' && (verdict.score ?? 0) > 1 + 1e-9) {
      better.push({ words: say(answer), score: verdict.score ?? 0 })
    }
    verdicts.set(key, verdict)
    return verdict
  }

  /** `write` puts a value into the form. A form is only followed through the values if some value is allowed. */
  const forms: Form[] = []
  const follow = (write: (value: number) => Answer, exact: boolean, { unequal, words }: { unequal?: string | undefined; words?: string } = {}) => {
    const at = (value: number) => ({ value, ...attempt(write(value)) })
    if ([main, 0, values.at(-1) ?? main].every((v) => at(v).outcome === 'sent-back')) return
    const seen = exact ? followed(values, at) : values.map(at)
    const range = (outcome: Verdict['outcome']): Range | undefined => {
      const having = seen.filter((f) => f.outcome === outcome).map((f) => f.value)
      return having.length ? { min: Math.min(...having), max: Math.max(...having) } : undefined
    }
    const works = seen.filter((f) => f.outcome === 'solved' || f.outcome === 'wasteful')
    if (!works.length) return
    const example = write(main)
    forms.push({
      words: words === undefined ? say(example, { value: 'v', unequal }) : about(puzzle, featureId, words), example, exact,
      solved: range('solved'), wasteful: range('wasteful'), jamsFrom: range('jams')?.min,
      bestScore: Math.max(...works.map((f) => f.score ?? 0)),
    })
  }

  const found = (): Sweep => ({ tried, forms: inOrder(forms), sentBack: [...sentBack.values()].sort((a, b) => b.count - a.count), better })
  const { tools, only } = player
  /** One answer as it stands, with no value in it to follow. */
  const alone = (answer: Answer, value = main) => {
    const { outcome, score = 0 } = attempt(answer)
    if (outcome === 'solved' || outcome === 'wasteful') forms.push({ words: say(answer), example: answer, exact: true, [outcome]: { min: value, max: value }, bestScore: score })
  }
  const withCount = (n: number | undefined, frames: Frames): Answer => ({ ...(n !== undefined && { count: n }), ...(size && { size }), ...frames })
  // Where only the datums can be changed, there is nothing else to try.
  if (only) {
    for (const [name, frame] of framesOf(reference)) for (const datums of plain) alone(withCount(count, { [name]: { ...frame, datums } }), frame.value)
    return found()
  }
  // Where everything is drawn already, there is only the choice.
  if (puzzle.quotes) {
    for (const { answer } of puzzle.quotes) { const own = answer[featureId] ?? {}; alone(own, framesOf(own)[0]?.[1].value) }
    return found()
  }
  attempt({})
  // Where the size is all there is to set, each limit is followed by itself, and then both are moved together.
  if (size && !tools.length) {
    follow((v) => ({ size: { min: round(size.max - v), max: size.max } }), true, { words: `${sign}(${formatMm(size.max)} − v) to ${sign}${formatMm(size.max)}` })
    follow((v) => ({ size: { min: size.min, max: round(size.min + v) } }), true, { words: `${sign}${formatMm(size.min)} to ${sign}(${formatMm(size.min)} + v)` })
    const steps = Array.from({ length: 13 }, (_, i) => round((main * (i - 6)) / 4))
    for (const low of steps) for (const high of steps) attempt({ size: { min: round(size.min + low), max: round(size.max + high) } })
  }
  // Other size limits, each with the usual frame of every tool: as the drawing starts, and with either limit moved.
  if (size) {
    const step = round((size.max - size.min) / 4)
    const others = [undefined, { ...size, min: round(size.min - step) }, { ...size, min: round(size.min + step) }, { ...size, max: round(size.max - step) }, { ...size, max: round(size.max + step) }]
    for (const other of others) for (const name of tools) for (const datums of plain) for (const modifier of MODIFIERS) {
      follow((value) => ({ ...(count !== undefined && { count }), ...(other && { size: other }), [name]: { value, datums, ...(modifier && { modifier }) } }), true)
    }
  }
  for (const name of tools) {
    const usual = usualForm(name)
    for (const n of counts) for (const datums of lists) for (const modifier of MODIFIERS) {
      for (const diameter of [usual.diameter, !usual.diameter]) for (const attach of ['size', 'surface'] as const) for (const share of unequals(name)) for (const height of heights(name)) {
        follow((value) => withCount(n, { [name]: {
          value, datums, diameter, attach, ...(modifier && { modifier }), ...(share !== undefined && { unequal: round(value * share) }), ...(height !== undefined && { projected: height }),
        } }), true, { unequal: share === undefined ? undefined : shareWords[share] })
      }
    }
  }
  // Two frames together, each written the usual way. The second is tried tighter and looser than the first.
  for (const [i, first] of tools.entries()) for (const second of tools.slice(i + 1)) {
    for (const a of plain) for (const b of plain) for (const ma of MODIFIERS) for (const mb of MODIFIERS) for (const other of [main / 2, main * 2]) {
      follow((value) => withCount(count, {
        [first]: { value, datums: a, ...(ma && { modifier: ma }) },
        [second]: { value: round(other), datums: b, ...(mb && { modifier: mb }) },
      }), false)
    }
  }

  return found()
}
