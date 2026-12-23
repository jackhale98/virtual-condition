import { z } from 'zod'

export const range = z.tuple([z.number(), z.number()]).transform(([min, max]) => ({ min, max }))
const modifier = z.enum(['M', 'L'])
const letters = z.string().regex(/^[A-Z]{1,2}(-[A-Z]{1,2})*$/, 'A datum is a letter such as A, or a common datum such as A-B')
type Datum = { letter: string; boundary?: 'M' | 'L' }
const datum = z.union([
  letters.transform((letter): Datum => ({ letter })),
  z.strictObject({ letter: letters, boundary: modifier.exactOptional() }),
])

const frame = z.strictObject({
  value: z.number(),
  modifier: modifier.optional(),
  /** Profile only: the part of the zone outside the true profile. */
  unequal: z.number().optional(),
  datums: z.array(datum),
  /** Defaults to the usual form for the characteristic: see `usualForm` in load.ts. */
  diameter: z.boolean().optional(),
  attach: z.enum(['size', 'surface']).optional(),
})

const characteristic = z.enum([
  'straightness', 'flatness', 'circularity', 'cylindricity', 'perpendicularity', 'parallelism', 'angularity',
  'position', 'profile-of-a-line', 'profile-of-a-surface', 'circular-runout', 'total-runout', 'concentricity', 'symmetry',
])
const count = z.number().int().positive()

/** Controls written as `position: { ... }`, at most one of each kind. */
const frames = Object.fromEntries(characteristic.options.map((name) => [name, frame.optional()])) as
  Record<z.infer<typeof characteristic>, z.ZodOptional<typeof frame>>
export const controls = z.strictObject(frames)
/** What the player has put on the drawing. `count` is the 4 in 4X. */
export const answer = z.strictObject({ count: count.optional(), ...frames })

const pattern = z.strictObject({ size: range, count: count.optional(), controls: controls.optional() })
/** Thickness has a usual value in `src/parts/plates.ts`, so most puzzles leave it out. */
const layout = z.strictObject({ rect: z.tuple([z.number().positive(), z.number().positive()]), thickness: range.optional() })
/** Width, height, and the radius of the rounded corner, which must leave some straight edge on both sides. */
export const curved = z.strictObject({ size: z.tuple([z.number().positive(), z.number().positive()]), radius: z.number().positive(), thickness: range.optional() })
  .refine(({ size, radius }) => radius < Math.min(...size), 'The radius must be smaller than both sides of the plate')
const part = z.discriminatedUnion('use', [
  z.strictObject({ use: z.literal('plate-with-pins'), layout, pins: pattern.extend({ called: z.string().regex(/^[a-z]+$/, 'One word, for one of them, such as stud').default('pin') }) }),
  z.strictObject({ use: z.literal('plate-with-holes'), layout, holes: pattern }),
  z.strictObject({ use: z.literal('plate-with-curved-edge'), layout: curved.default({ size: [100, 80], radius: 50 }), edge: z.strictObject({ controls: controls.optional() }) }),
  z.strictObject({ use: z.literal('shaft-in-bearings'), roller: z.strictObject({ size: range, controls: controls.optional() }) }),
])

const requirement = z.union([
  z.strictObject({ assembles: z.tuple([z.string(), z.string()]) }),
  z.strictObject({
    max_step: z.strictObject({
      part: z.string(), against: z.string(), feature: z.string(),
      proud: z.number().nonnegative(), recessed: z.number().nonnegative(),
    }),
  }),
  z.strictObject({
    max_fim: z.strictObject({
      part: z.string(), feature: z.string(),
      over: z.enum(['any-one-section', 'whole-surface']), limit: z.number().positive(),
    }),
  }),
])

const sampling = { seed: z.number().int(), count: count.default(2000) }
const spread = z.number().nonnegative()
const batch = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cylinders'), ...sampling, size: range, location_spread: spread, tilt_spread: spread }),
  z.strictObject({ kind: z.literal('edge'), ...sampling, offset_mean: z.number().default(0), offset_spread: spread, waviness: spread }),
  z.strictObject({ kind: z.literal('turned'), ...sampling, size: range, eccentric_spread: spread, taper_spread: spread }),
])

export const puzzleFile = z.strictObject({
  id: z.string().regex(/^p\d{2}-[a-z0-9-]+$/),
  title: z.string().min(1),
  standard: z.literal('ASME-Y14.5-2018'),
  teaches: z.array(z.string()).min(1),
  brief: z.string().min(1).max(200),
  parts: z.record(z.string(), part),
  player: z.strictObject({ part: z.string(), feature: z.string(), tools: z.array(characteristic).min(1) }),
  must_hold: z.array(requirement).min(1),
  batch,
  solved_at: z.number().min(0).max(1).default(0.95),
  reference: answer,
  expect: z.array(z.strictObject({
    answer,
    outcome: z.enum(['sent-back', 'jams', 'wasteful', 'solved']),
    margin: z.number().optional(),
    rule: z.string().optional(),
  })).min(1),
  hints: z.array(z.string()).default([]),
})

export type PuzzleFile = z.output<typeof puzzleFile>
export type Answer = z.output<typeof answer>
