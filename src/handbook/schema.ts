import { z } from 'zod'
import { answer, range } from '../puzzle/schema'

const sentence = z.string().min(1).max(260)
const point = z.tuple([z.number(), z.number()])

/** A live plate with holes and one rule to slide. */
const example = z.strictObject({
  /** Width and height of the plate. */
  plate: z.tuple([z.number().positive().max(130), z.number().positive().max(100)]),
  holes: z.strictObject({ at: z.array(point).min(1), size: range }),
  /** The callout, written as a puzzle's answer is. */
  callout: answer,
  /** What the rule changes on the part, or how many holes the callout covers. */
  slide: z.enum(['place', 'lean', 'size', 'count']),
  /** Lets the reader change the material condition modifier. */
  modifiers: z.boolean().default(false),
  /** What to try, and what to notice. */
  try: sentence,
})

/** One page of the handbook. Ⓜ, Ⓛ and ⌀ can be typed in any sentence. */
export const page = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(40),
  order: z.number().int().positive(),
  symbol: z.union([
    z.strictObject({ characteristic: z.enum(['position', 'perpendicularity']) }),
    z.strictObject({ modifier: z.enum(['M', 'L']) }),
    z.strictObject({ text: z.string().max(4) }),
  ]),
  /** One line for the list of pages. */
  short: z.string().min(1).max(70),
  says: z.string().min(1).max(420),
  example,
  use: z.array(sentence).min(1).max(4),
  mixed_up: z.array(z.strictObject({ with: z.string().min(1).max(40), but: sentence })).min(1).max(3),
  see: z.array(z.string()).default([]),
})
export type Page = z.output<typeof page>
