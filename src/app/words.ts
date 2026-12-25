import type { ReleaseStep, Verdict } from '../engine'
import { formatMm } from '../drawing/format'
import type { Names } from '../puzzle/load'

/** What is said the same way about every kind of part. Each act has its own words beside it, in `acts`. */

export type Note = { head: string; body: string; about: 'zone' | 'journals' | 'lengths' | 'boundary' | 'loose' | 'lean' | 'outline' | 'face' | 'sides' | 'held' | 'room' | 'shares' | 'print' }

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export type ShopNote = { title: string; tone: 'good' | 'fair' | 'bad'; lines: string[] }

/** The most places a small number needs, so that a miss of 0.001 is not rounded away. */
export const mm = (value: number) => formatMm(Math.abs(value) < 5e-4 ? 0 : value)

/** Names one after the other: "a", "a and b", "a, b and c". */
export const listed = (names: readonly string[]) => [names.slice(0, -1).join(', '), ...names.slice(-1)].filter(Boolean).join(' and ')

/** What the shop writes on a drawing it cannot use. `whose` says which feature something is about, where the player controls several. */
export function sentBack({ rules }: Pick<Verdict, 'rules'>, whose?: (hit: Verdict['rules'][number]) => string | undefined): ShopNote {
  const [first] = rules
  if (!first) throw new Error('A drawing was sent back without a reason')
  const lines = [...new Map(rules.map((r) => {
    const names = [...new Set(rules.filter((other) => other.rule === r.rule).flatMap((other) => whose?.(other) ?? []))].map((name) => `the ${name}`)
    const said = [r.message, r.detail].filter(Boolean).join(' ')
    const on = listed(names)
    return [r.rule, !on ? said : said.startsWith('This feature is') ? said.replace('This feature is', `${capital(on)} ${names.length > 1 ? 'are' : 'is'}`) : `On ${on}: ${said}`]
  })).values()]
  return first.kind === 'unsupported'
    ? { title: 'The game can’t judge this yet', tone: 'fair', lines: [...lines, 'It may well be good practice. Try another way for now.'] }
    : { title: 'Sent back', tone: 'bad', lines: lines.slice(0, 2) }
}

export const scrapShare = (score: number) => Math.max(1, Math.round((1 - score) * 100))

export const seatWords = (step: Extract<ReleaseStep, { kind: 'seat' }>, { part }: Names) =>
  `The ${part} settles on datum ${step.datum}. That stops ${6 - step.left} of its 6 movements.`
