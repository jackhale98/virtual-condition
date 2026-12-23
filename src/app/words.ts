import type { ReleaseStep, Verdict } from '../engine'
import { formatMm } from '../drawing/format'
import type { Names } from '../puzzle/load'

/** What is said the same way about every kind of part. Each act has its own words beside it, in `acts`. */

export type Note = { head: string; body: string; about: 'zone' | 'journals' | 'lengths' | 'boundary' | 'loose' | 'lean' | 'outline' | 'face' | 'sides' | 'held' }

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export type ShopNote = { title: string; tone: 'good' | 'fair' | 'bad'; lines: string[] }

/** The most places a small number needs, so that a miss of 0.001 is not rounded away. */
export const mm = (value: number) => formatMm(Math.abs(value) < 5e-4 ? 0 : value)

/** What the shop writes on a drawing it cannot use. */
export function sentBack({ rules }: Pick<Verdict, 'rules'>): ShopNote {
  const [first] = rules
  if (!first) throw new Error('A drawing was sent back without a reason')
  const lines = [...new Map(rules.map((r) => [r.rule, [r.message, r.detail].filter(Boolean).join(' ')])).values()]
  return first.kind === 'unsupported'
    ? { title: 'The game can’t judge this yet', tone: 'fair', lines: [...lines, 'It may well be good practice. Try another way for now.'] }
    : { title: 'Sent back', tone: 'bad', lines: lines.slice(0, 2) }
}

export const scrapShare = (score: number) => Math.max(1, Math.round((1 - score) * 100))

export const seatWords = (step: Extract<ReleaseStep, { kind: 'seat' }>, { part }: Names) =>
  `The ${part} settles on datum ${step.datum}. That stops ${6 - step.left} of its 6 movements.`
