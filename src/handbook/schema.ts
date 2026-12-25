import { z } from 'zod'
import { THREAD } from '../parts/bores'
import { answer, curved, range } from '../puzzle/schema'

/** Ends with a mark, so that words lost after a # are noticed. YAML takes the rest of such a line for a comment. */
const sentence = z.string().min(1).max(260).regex(/[.?!]$/, 'End it with a full stop. If it has one, put the whole line in quotes, because a # starts a comment.')
const point = z.tuple([z.number(), z.number()])

/** A live plate with holes and one rule to slide. */
const holesExample = z.strictObject({
  /** Width and height of the plate. */
  plate: z.tuple([z.number().positive().max(130), z.number().positive().max(100)]),
  holes: z.strictObject({ at: z.array(point).min(1), size: range }),
  /** The callout, written as a puzzle's answer is. */
  callout: answer,
  /** Puts a second plate like this one below, with bolts of this size through both. */
  bolt: z.number().positive().optional(),
  /** What the rule changes on the part, how many holes the callout covers, or the tolerance in the position frame or in the perpendicularity frame. */
  slide: z.enum(['place', 'lean', 'size', 'count', 'value', 'square']),
  /** Lets the reader change the material condition modifier. */
  modifiers: z.boolean().default(false),
  /** What to try, and what to notice. */
  try: sentence,
})

/** A live plate with one curved edge, held against its stops, and one rule to slide. */
const edgeExample = z.strictObject({
  edge: curved,
  callout: answer,
  /** What the rule changes: the edge on the part, the share outside after Ⓤ, or how many datums the frame names. */
  slide: z.enum(['edge', 'unequal', 'datums']),
  try: sentence,
})
/** A live pin with nothing on it but its size, which is what the rule changes. */
const pinExample = z.strictObject({
  pin: z.strictObject({ size: range }),
  slide: z.literal('size'),
  callout: answer.default({}),
  try: sentence,
})
/** A live shaft that turns in two bearings, and one rule to slide. */
const shaftExample = z.strictObject({
  shaft: z.strictObject({ size: range }),
  callout: answer,
  /** What the rule changes: the surface's wobble or taper, the wobble of the two journals, or which runout the frame asks for. */
  slide: z.enum(['off', 'taper', 'journals', 'control']),
  try: sentence,
})
/** A live part with one bore: a housing measured from its sides, or a boss with a wall to keep. The rule changes the bore's size. */
const boreExample = z.strictObject({
  bore: z.discriminatedUnion('part', [
    z.strictObject({ part: z.literal('housing'), size: range }),
    z.strictObject({ part: z.literal('boss'), size: range, boss: range }),
  ]),
  callout: answer,
  slide: z.literal('size'),
  modifiers: z.boolean().default(false),
  try: sentence,
})
/** A live rod or boss, with one rule for its size. With `into`, it is already in a hole of that size, and the page is about play. */
const plugExample = z.strictObject({
  round: z.strictObject({ part: z.enum(['rod', 'boss']), size: range, into: z.number().positive().optional() }),
  callout: answer.default({}),
  slide: z.literal('size'),
  modifiers: z.boolean().default(false),
  try: sentence,
})
/** A live cover or spacer, with one rule for its thickness, its tilt or its bow. */
const slabExample = z.strictObject({
  /** `size` is the thickness. */
  flat: z.strictObject({ part: z.enum(['cover', 'spacer']), size: range }),
  callout: answer.default({}),
  slide: z.enum(['size', 'tilt', 'bow']),
  try: sentence,
})
/** A live plate with two tapped holes and their screws, and one rule for the tolerance or for how high its zone stands. */
const screwExample = z.strictObject({
  /** `through` is the thickest part that can lie on top, and `opening` the least that any of its holes leaves open. */
  screws: z.strictObject({ thread: z.string().regex(THREAD), through: z.number().positive(), opening: z.number().positive() }),
  callout: answer,
  slide: z.enum(['value', 'projected']),
  try: sentence,
})
/** A live housing with two bores, where the first one is datum D and the callout is on the second. The rule moves the first. */
const boresExample = z.strictObject({
  /** `first` is what the locked frames on datum D allow. */
  bores: z.strictObject({ size: range, at: z.tuple([point, point]), first: z.strictObject({ position: z.number().positive(), perpendicularity: z.number().positive() }) }),
  callout: answer,
  slide: z.literal('first'),
  try: sentence,
})
/** A live plate with one hole and sides that are not quite square, pushed against its stops. The rule swaps the last two letters in the frame. */
const orderExample = z.strictObject({
  pushed: z.strictObject({ plate: z.tuple([z.number().positive().max(130), z.number().positive().max(80)]), hole: point, size: range }),
  callout: answer,
  slide: z.literal('order'),
  try: sentence,
})
/** Two live halves that close around something round. The rule makes the grooves in both of them deeper or shallower. */
const halvesExample = z.strictObject({
  /** `long` is how long the space is, `around` what lies in it, and `play` how much room that may have there. */
  halves: z.strictObject({ long: z.number().min(50).max(90), wide: z.number().min(30).max(56), thickness: range, radius: z.number().positive(), around: range, play: z.number().positive() }),
  callout: answer,
  slide: z.literal('place'),
  try: sentence,
})
/** Live blocks that stand in a row between two stops. The rule makes all of them thicker or thinner. */
const rowExample = z.strictObject({
  /** `size` is how thick one of them is, and `room` how much may be left over. In the middle of its limits, everything leaves the middle of that. */
  row: z.strictObject({ size: range, count: z.number().int().min(2).max(8), room: range }),
  callout: answer.default({}),
  slide: z.literal('size'),
  try: sentence,
})
/** A live flange with studs in it, and the outline of a cover that comes down over them. The rule lowers the cover, until its lip is in the bore. */
const loweredExample = z.strictObject({
  /** The studs stand this far out, and every hole in the cover leaves this much open. `outside` is how well the outside is placed from the bore, and `lip` how high the lip is. */
  lowered: z.strictObject({ thread: z.string().regex(THREAD), stands: z.number().positive(), opening: z.number().positive(), outside: z.number().positive(), lip: z.number().positive() }),
  callout: answer,
  slide: z.literal('head'),
  try: sentence,
})
/** A live wheel in the opening around it, with one rule for the size of that. Both are as far off as the drawings let them be. */
const gapExample = z.strictObject({
  /** `opening` is what the callout is on. `runout` is how much the wheel may move in one turn, and `room` how narrow and how wide the gap may get. */
  gap: z.strictObject({ wheel: z.number().positive(), opening: range, runout: z.number().positive(), room: range }),
  callout: answer,
  slide: z.literal('size'),
  modifiers: z.boolean().default(false),
  try: sentence,
})
/** A live panel with one curved skin, held in two stretches that meet at a letter. The rule moves that letter along the skin. */
const skinExample = z.strictObject({
  /** `long` is along the curve and `wide` across it. `crest` is where the curve is highest, and `meets` where the two stretches do. */
  skin: z.strictObject({ long: z.number().min(100).max(200), wide: range, radius: z.number().positive(), crest: point, meets: z.number().positive() }),
  /** The callout on the first stretch, and the one on the next. */
  callout: answer,
  next: answer,
  slide: z.literal('meets'),
  try: sentence,
})
export type SkinExample = z.output<typeof skinExample>
export type GapExample = z.output<typeof gapExample>
export type LoweredExample = z.output<typeof loweredExample>
export type RowExample = z.output<typeof rowExample>
export type HalvesExample = z.output<typeof halvesExample>
export type OrderExample = z.output<typeof orderExample>
export type BoresExample = z.output<typeof boresExample>
export type ScrewExample = z.output<typeof screwExample>
export type SlabExample = z.output<typeof slabExample>
export type PlugExample = z.output<typeof plugExample>
export type BoreExample = z.output<typeof boreExample>
export type PinExample = z.output<typeof pinExample>
export type HolesExample = z.output<typeof holesExample>
export type EdgeExample = z.output<typeof edgeExample>
export type ShaftExample = z.output<typeof shaftExample>

/** One page of the handbook. Ⓜ, Ⓛ, Ⓤ, Ⓟ and ⌀ can be typed in any sentence. */
export const page = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(40),
  order: z.number().int().positive(),
  symbol: z.union([
    z.strictObject({ characteristic: z.enum(['position', 'perpendicularity', 'parallelism', 'straightness', 'flatness', 'profile-of-a-surface', 'circular-runout', 'total-runout', 'cylindricity', 'concentricity']) }),
    z.strictObject({ modifier: z.enum(['M', 'L', 'U', 'P']) }),
    z.strictObject({ text: z.string().max(4) }),
  ]),
  /** One line for the list of pages. */
  short: z.string().min(1).max(70),
  says: z.string().min(1).max(420),
  example: z.union([holesExample, edgeExample, pinExample, shaftExample, boreExample, plugExample, slabExample, screwExample, boresExample, orderExample, halvesExample, rowExample, loweredExample, gapExample, skinExample]),
  use: z.array(sentence).min(1).max(4),
  mixed_up: z.array(z.strictObject({ with: z.string().min(1).max(40), but: sentence })).min(1).max(3),
  see: z.array(z.string()).default([]),
})
export type Page = z.output<typeof page>
