import { z } from 'zod'

const range = z.tuple([z.number(), z.number()]).transform(([min, max]) => ({ min, max }))
const modifier = z.enum(['M', 'L'])
const datum = z.union([
  z.string().regex(/^[A-Z]{1,2}$/).transform((letter) => ({ letter })),
  z.strictObject({ letter: z.string(), boundary: modifier }),
])

const frame = z.strictObject({
  value: z.number(),
  modifier: modifier.optional(),
  datums: z.array(datum),
  /** Round zone unless the puzzle says otherwise. */
  diameter: z.boolean().default(true),
  attach: z.enum(['size', 'surface']).default('size'),
})

const characteristic = z.enum(['position', 'perpendicularity'])

/** Controls written as `position: { ... }`, at most one of each kind. */
export const controls = z.partialRecord(characteristic, frame)

const pattern = z.strictObject({ size: range, controls: controls.optional() })
const layout = z.strictObject({ rect: z.tuple([z.number().positive(), z.number().positive()]) })
const part = z.discriminatedUnion('use', [
  z.strictObject({ use: z.literal('plate-with-pins'), layout, pins: pattern }),
  z.strictObject({ use: z.literal('plate-with-holes'), layout, holes: pattern }),
])

export const puzzleFile = z.strictObject({
  id: z.string().regex(/^p\d{2}-[a-z0-9-]+$/),
  title: z.string().min(1),
  standard: z.literal('ASME-Y14.5-2018'),
  teaches: z.array(z.string()).min(1),
  brief: z.string().min(1).max(200),
  parts: z.record(z.string(), part),
  player: z.strictObject({ part: z.string(), feature: z.string(), tools: z.array(characteristic).min(1) }),
  must_hold: z.array(z.strictObject({ assembles: z.tuple([z.string(), z.string()]) })).min(1),
  batch: z.strictObject({
    seed: z.number().int(),
    count: z.number().int().positive().default(2000),
    size: range,
    location_spread: z.number().positive(),
    tilt_spread: z.number().nonnegative(),
  }),
  solved_at: z.number().min(0).max(1).default(0.95),
  reference: controls,
  expect: z.array(z.strictObject({
    answer: controls,
    outcome: z.enum(['sent-back', 'jams', 'wasteful', 'solved']),
    margin: z.number().optional(),
    rule: z.string().optional(),
  })).min(1),
  hints: z.array(z.string()).default([]),
})

export type PuzzleFile = z.output<typeof puzzleFile>
export type Answer = z.output<typeof controls>
