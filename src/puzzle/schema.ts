import { z } from 'zod'
import { THREAD } from '../parts/bores'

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
  /** Tapped holes only: how far the zone stands above the face, as written after Ⓟ. */
  projected: z.number().optional(),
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
/** What the player has put on one feature. `count` is the 4 in 4X, and `size` the limits, where the player may set them. */
export const answer = z.strictObject({ count: count.optional(), size: range.optional(), ...frames })

const pattern = z.strictObject({ size: range, count: count.optional(), controls: controls.optional() })
/** Thickness has a usual value in `src/parts/plates.ts`, so most puzzles leave it out. */
const rect = z.tuple([z.number().positive(), z.number().positive()])
const layout = z.strictObject({ rect, thickness: range.optional() })
/** Measured from two sides instead of from the holes, so its thickness is given and its datums are A, B and C. */
const stopped = z.strictObject({ rect, thickness: range })
/** Width, height, and the radius of the rounded corner, which must leave some straight edge on both sides. */
export const curved = z.strictObject({ size: z.tuple([z.number().positive(), z.number().positive()]), radius: z.number().positive(), thickness: range.optional() })
  .refine(({ size, radius }) => radius < Math.min(...size), 'The radius must be smaller than both sides of the plate')
/** Width and height, and where the bore is, measured from the two edges that are datums. */
const housing = z.strictObject({ size: z.tuple([z.number().positive(), z.number().positive()]), at: z.tuple([z.number().positive(), z.number().positive()]), thickness: range.optional() })
const place = z.tuple([z.number(), z.number()])
const turned = z.array(z.tuple([z.number().nonnegative(), z.number().positive()])).min(1)
/** A slab of a part made from pieces: its corners with their radii, counterclockwise from where sides B and C meet, or a round one. */
const corner = z.tuple([z.number(), z.number(), z.number().nonnegative()])
const heights = { from: z.number().nonnegative().default(0), to: z.number().positive().optional() }
const layer = z.union([
  z.strictObject({ corners: z.array(corner).min(3), ...heights }),
  z.strictObject({ round: place, radius: z.number().positive(), ...heights }),
])
const single = z.string().regex(/^[A-H]$/, 'One letter, such as A')
/** What a surface is called, in small letters. */
const called = z.string().regex(/^[a-z]+(-[a-z]+)*$/, 'A name in small letters, such as seal-seat')
/** A diameter, or two for a cone, from its left end to its right. */
const tapered = z.union([z.number().positive(), z.tuple([z.number().positive(), z.number().positive()])])
/** One length of a shaft. With `blades` it is a wheel and not solid. */
const shaftStep = z.union([
  z.strictObject({ called, size: range, long: z.number().positive(), blades: z.literal(true).optional(), controls: controls.optional() }),
  z.strictObject({ across: tapered, long: z.number().positive(), blades: z.literal(true).optional() }),
])
/** One length of a housing, up to `to` along its axis. One that is `called` something is a surface with size limits. */
const casingStep = z.union([
  z.strictObject({ to: z.number(), called, size: range, datum: z.string().regex(/^[B-H]$/, 'A letter after A').optional(), controls: controls.optional() }),
  z.strictObject({ to: z.number(), across: tapered }),
])
const part = z.discriminatedUnion('use', [
  /**
   * A flat part of any shape, on face A with sides B and C against stops. See `src/parts/built.ts`. `letters` gives them
   * other names, for a part that does not seat in the order of the alphabet. `profile` is for
   * every surface without a frame of its own, and a bore can be a datum for the others. With `face`, the frames on the
   * seating face or on the thickness are the player's. `openings` are only drawn: each is a diameter, from one height
   * above the seating face to another.
   */
  z.strictObject({
    use: z.literal('built'), thickness: range, layers: z.array(layer).min(1), profile: z.number().positive(),
    letters: z.strictObject({ face: single, long: single, end: single }).optional(),
    bores: z.record(z.string(), z.strictObject({ at: place, size: range, datum: z.string().regex(/^[D-H]$/, 'A letter after C').optional(), controls: controls.optional() })).default({}),
    openings: z.array(z.strictObject({ at: place, size: z.number().positive(), ...heights })).optional(),
    face: z.strictObject({ controls: controls.optional() }).optional(),
    /** The side across from B, or from whatever its long side is called, where that is a datum too. `profile` places it. */
    behind: z.strictObject({ letter: single, profile: z.number().positive() }).optional(),
  }),
  z.strictObject({ use: z.literal('plate-with-pins'), layout, pins: pattern.extend({ called: z.string().regex(/^[a-z]+$/, 'One word, for one of them, such as stud').default('pin') }) }),
  z.strictObject({ use: z.literal('plate-with-holes'), layout, holes: pattern }),
  /** The same holes, in a plate that is measured from two of its sides. */
  z.strictObject({ use: z.literal('plate-against-stops'), layout: stopped, holes: pattern }),
  /** Four holes tapped right through such a plate, called `threads`. Screws go into them. */
  z.strictObject({ use: z.literal('plate-with-threads'), layout: stopped, threads: z.strictObject({ thread: z.string().regex(THREAD, 'A thread and its class, such as M8×1.25-6H'), count: count.optional(), controls: controls.optional() }) }),
  /**
   * A round flange on its face, datum A, with holes on a circle. A bore or a lip in the middle is datum B, and a small hole
   * in line with the first of them, which says which way round it goes, is C. See `src/parts/flanges.ts`. Its pattern is
   * `threads`, which do not go through, or `holes`, which do. `behind` is only drawn, and `profile` is for every surface without a frame of its own.
   */
  z.strictObject({
    use: z.literal('round-flange'), thickness: range, profile: z.number().positive(),
    outside: z.strictObject({ size: range, position: z.number().positive(), datum: z.string().regex(/^[D-H]$/, 'A letter after C').optional() }),
    middle: z.union([z.strictObject({ bore: range, square: z.number().positive() }), z.strictObject({ lip: range, high: range, square: z.number().positive() })]),
    index: z.strictObject({ on: z.number().positive(), size: range, deep: range, position: z.number().positive() }),
    circle: z.strictObject({ on: z.number().positive(), places: z.number().int().min(3).max(24) }),
    threads: z.strictObject({ thread: z.string().regex(THREAD, 'A thread and its class, such as M8×1.25-6H'), deep: range, count: count.optional(), controls: controls.optional() }).optional(),
    holes: pattern.optional(),
    behind: z.strictObject({ kind: z.enum(['shell', 'dome']), across: z.number().positive(), inside: z.number().positive().optional() }),
  }).refine((f) => Boolean(f.threads) !== Boolean(f.holes), 'A flange has either threads or holes'),
  z.strictObject({ use: z.literal('housing-with-bore'), layout: housing.default({ size: [90, 70], at: [50, 40] }), bore: pattern.omit({ count: true }) }),
  /** The layout has usual values in `src/parts/bores.ts`: how far the boss stands out, how wide the flange is, and its thickness. */
  z.strictObject({ use: z.literal('boss-with-bore'), layout: z.strictObject({ height: range, flange: range, thickness: range }).optional(), boss: z.strictObject({ size: range }), bore: pattern.omit({ count: true }) }),
  /**
   * A pin or a rod. The length has a usual value in `src/parts/rods.ts`. Its round outside is called `outside`.
   * `ends` gives it a head, a neck or a nose: how far in from the end, and the radius there.
   */
  z.strictObject({ use: z.literal('round-rod'), length: range.optional(), ends: z.strictObject({ top: turned.optional(), foot: turned.optional() }).optional(), rod: pattern.omit({ count: true }) }),
  z.strictObject({ use: z.literal('plate-with-boss'), boss: pattern.omit({ count: true }) }),
  /** Here `size` is the thickness. The frames are on the sealing face, called `face`, or on the thickness itself. */
  z.strictObject({ use: z.literal('round-cover'), face: pattern.omit({ count: true }) }),
  /** The same for the top of a spacer or a disc, called `top`. It stands on its bottom, datum A. Holes come in circles, and one on a circle of no size is in the middle. */
  z.strictObject({
    use: z.literal('round-spacer'), across: z.number().positive().optional(), top: pattern.omit({ count: true }),
    holes: z.array(z.strictObject({ count: count.default(1), on: z.number().nonnegative().default(0), size: z.number().positive(), turned: z.number().optional() })).optional(),
  }),
  z.strictObject({ use: z.literal('plate-with-curved-edge'), layout: curved.default({ size: [100, 80], radius: 50 }), edge: z.strictObject({ controls: controls.optional() }) }),
  /**
   * A panel that comes off a wing, in two stretches of skin called `front` and `rear`, or with `opening` the skin around
   * where it goes. See `src/parts/skins.ts`. Both are given by the same section along the wing, with the air from the left:
   * an arc of this `radius` that is highest at `crest`, measured from the front edge of the panel and from the flat landing
   * it lies on. `wide` is across the wing, of the panel or of the opening, and `profile` is for every surface without a frame of its own.
   */
  z.strictObject({
    use: z.literal('wing-skin'), long: z.number().positive(), wide: range, radius: z.number().positive(), crest: place, meets: z.number().positive(), profile: z.number().positive(),
    holes: z.strictObject({ size: z.number().positive(), at: z.array(place) }),
    /** How much longer the opening is than the panel, and how much skin there is ahead of it and behind it. */
    opening: z.strictObject({ gap: z.number().positive(), around: z.number().positive() }).optional(),
    front: z.strictObject({ controls: controls.optional() }).default({}), rear: z.strictObject({ controls: controls.optional() }).default({}),
  }),
  /**
   * One half of a housing that closes around something round, called after its groove: `cradle`. See `src/parts/halves.ts`.
   * It is drawn looking at its open face, datum A. The two holes in that are B and C, in this order. `grip` runs from the
   * underside of the barrel, counterclockwise, and back to it. `profile` is for every surface without a frame of its own.
   */
  z.strictObject({
    use: z.literal('molded-half'), thickness: range, profile: z.number().positive(),
    barrel: z.strictObject({ from: z.number(), to: z.number(), wide: z.number().positive(), round: z.number().nonnegative().default(0) }).refine((b) => b.from < b.to, 'The barrel starts before it ends'),
    grip: z.array(corner).min(4),
    holes: z.strictObject({ at: z.tuple([place, place]), size: range, square: z.number().positive(), apart: z.number().positive() }),
    cradle: z.strictObject({ from: z.number(), to: z.number(), at: z.number(), radius: z.number().positive(), controls: controls.optional() }),
  }),
  /**
   * A thick tube with a long bore, called `bore`, that lies on feet with outlets along its top. See `src/parts/rails.ts`.
   * Its round outside is datum A, its first end B and its feet C. Each `at` is how far from that end the middle of one is.
   * The feet reach `down` from the axis and the outlets stand `up` from it. `profile` is for every surface without a frame of its own.
   */
  z.strictObject({
    use: z.literal('pressure-rail'), outside: range, length: range, profile: z.number().positive(), bore: pattern.omit({ count: true }),
    feet: z.strictObject({ at: z.array(z.number()).min(1), long: z.number().positive(), wide: z.number().positive(), down: z.number().positive(), thick: z.number().positive(), hole: z.number().positive() }),
    outlets: z.strictObject({ at: z.array(z.number()).min(1), size: z.number().positive(), up: z.number().positive(), hole: z.number().positive() }),
  }),
  /**
   * A shaft that turns in two bearings, with any number of lengths between its two journals. See `src/parts/shafts.ts`. The
   * axis of both journals is A-B, and `runout` holds each of them to it. A length that is `called` something is a surface with
   * size limits. The others are only drawn. `beyond` is what hangs over past the journals, such as the wheels of a
   * turbocharger, from left to right on each side. `profile` is for every surface without a frame of its own.
   */
  z.strictObject({
    use: z.literal('stepped-shaft'), profile: z.number().positive(),
    journals: z.strictObject({ size: range, long: z.number().positive(), runout: z.number().positive() }),
    steps: z.array(shaftStep).min(1),
    beyond: z.strictObject({ left: z.array(shaftStep).min(1).optional(), right: z.array(shaftStep).min(1).optional() }).optional(),
  }),
  /**
   * A housing that is turned about one axis, drawn cut in half along it. See `src/parts/housings.ts`. It lies on its side:
   * datum A is a flat face at 0 that looks to the left, B is something round that centers it there, and `length` is from A to the
   * flat face at the other end, which the next part can seat on. `outside` and `inside` each start at `from` and run to the
   * right. `scroll` is a channel that winds around the axis and grows. `profile` is for every surface without a frame of its own.
   */
  z.strictObject({
    use: z.literal('round-housing'), profile: z.number().positive(), from: z.number().nonpositive().optional(), length: range,
    seat: z.strictObject({ square: z.number().positive(), to: single }).optional(),
    outside: z.array(casingStep).min(1), inside: z.array(casingStep).min(1),
    scroll: z.strictObject({ inside: z.number().positive(), low: z.number(), size: z.tuple([z.number().positive(), z.number().positive()]), wall: z.number().positive() }).optional(),
  }),
  z.strictObject({ use: z.literal('shaft-in-bearings'), roller: z.strictObject({ size: range, controls: controls.optional() }) }),
])

const pair = z.tuple([z.string(), z.string()])
const limit = z.number().positive()
const over = z.strictObject({ parts: pair, studs: z.strictObject({ size: limit, stands: range }) })
const carries = z.strictObject({ part: z.string(), from: z.string(), to: z.string() })
const reaches = z.strictObject({ part: z.string(), from: z.string(), to: z.string(), times: count.default(1) })
/** What the part works in, with a sheet of its own. What it needs is in `must_hold`. */
const machine = z.discriminatedUnion('use', [
  /** The gear in the bore that `center_distance` is `from` comes first. */
  z.strictObject({ use: z.literal('gear-pair'), module: z.number().positive(), teeth: z.tuple([count.min(8), count.min(8)]), carries: z.enum(['gripper']).optional() }),
  /** For a pin in a flanged bushing, with `max_clearance` for its play. The bucket digs with it. */
  z.strictObject({ use: z.literal('excavator-bucket') }),
  /** For a rod with `passes_through`. It drops into a tube between the fuel rods. */
  z.strictObject({ use: z.literal('reactor') }),
  /** For a disc with `max_variation` and `thickness_within`. Two pads grip it while it turns. */
  z.strictObject({ use: z.literal('disc-brake') }),
  /** Its head is a `built` part with a pocket over each cylinder. It needs `max_gap`. */
  z.strictObject({ use: z.literal('piston-engine') }),
  /** For a `built` bracket with `lines_up`. Three of them sit on the ribs of a wing, and an aileron hangs on the pin through them. */
  z.strictObject({ use: z.literal('aileron') }),
  /** For a `built` mount with `aims_at`. It stands at the foot of a shaft, and an elevator runs on rails that follow the beam. */
  z.strictObject({ use: z.literal('elevator-shaft') }),
  /** For a `pressure-rail` with `min_wall`. It feeds the injectors, and `pressure` is in bar. */
  z.strictObject({ use: z.literal('diesel-engine'), pressure: z.number().positive() }),
  /** For a `stepped-shaft` with a journal, a seat for a seal, one for the impellers, a drum and the other journal, and `max_fim` for the seal and for the drum. */
  z.strictObject({ use: z.literal('feed-pump') }),
  /** For a `stepped-shaft` with a journal, a flange, the drum, another flange and the other journal, and `max_fim` for all of the drum. `roller` is how far the developer roller moves by itself. */
  z.strictObject({ use: z.literal('laser-printer'), roller: z.number().positive() }),
  /** For two `wing-skin` parts, the panel and its opening, with `max_step` for both edges of the panel. The air comes from the left. */
  z.strictObject({ use: z.literal('wing-in-air') }),
  /** For a `molded-half` with `closes_on`. Two of them close around the motor of a drill, and it drives a screw. */
  z.strictObject({ use: z.literal('cordless-drill') }),
  /** For `leaves_room` with a `built` base that has two bores, two `built` end plates and any number of `built` cells. `cells_vary` is how much their thickness differs as they come off the line. */
  z.strictObject({ use: z.literal('battery-module'), cells_vary: z.number().positive() }),
  /** For `lowers_over` and `seats_in` with two `round-flange` parts: a vessel and its head, which hangs from a crane. */
  z.strictObject({ use: z.literal('reactor-vessel') }),
  /** For `keeps_gap` with a `stepped-shaft` that has a wheel beyond each journal, in two `round-housing` parts. `holds` is what the shops hold now on each of the player's features, as it would stand in a frame. */
  z.strictObject({ use: z.literal('turbocharger'), holds: z.record(z.string(), z.number().positive()) }),
])
const requirement = z.union([
  /** Between the axes of two bores of one part, at either face. What it should be is on the drawing, and `limit` is how far off it may be. */
  z.strictObject({ center_distance: z.strictObject({ part: z.string(), from: z.string(), to: z.string(), limit }) }),
  /** Three of the same part stand in a row, each seated on its own datums, and one straight pin of this size goes through this hole in all of them. */
  z.strictObject({ lines_up: z.strictObject({ part: z.string(), feature: z.string(), pin: limit }) }),
  /** A beam along the axis of this bore. `distance` is how high its mark is above the face the part stands on, and `within` how far from the middle of that it may land. */
  z.strictObject({ aims_at: z.strictObject({ part: z.string(), feature: z.string(), distance: limit, within: limit }) }),
  /** Two halves close around something round of this `size`, one of them made as a mirror image. `play` is how much room it may have there, straight across. */
  z.strictObject({ closes_on: z.strictObject({ part: z.string(), feature: z.string(), size: range, play: limit }) }),
  z.strictObject({ assembles: pair }),
  /** The same part twice means that both plates are made to its drawing. */
  z.strictObject({ bolts_through: z.strictObject({ parts: pair, bolt: limit }) }),
  /** The part with the tapped holes comes first, then the one that the screws go through. */
  z.strictObject({ screws_through: pair }),
  /**
   * Studs in the tapped holes of the first part, and the second comes down over them. `size` is the thickest a stud can be,
   * and `stands` how far it can stand out. `seats_in` is the last of the way for the same two, once the lip of the
   * second is in the bore of the first. The two go together, with `in_order`.
   */
  z.strictObject({ lowers_over: over }),
  z.strictObject({ seats_in: over }),
  /** `opening` is the hole in another part, or a size it always has. That one has no drawing, so `called` says what it is. */
  z.strictObject({ passes_through: z.strictObject({ part: z.string(), feature: z.string(), opening: z.union([limit, z.string()]), called: z.string().regex(/^[a-z]+$/, 'One word, such as guide').optional() }) }),
  z.strictObject({ max_clearance: z.strictObject({ parts: pair, limit }) }),
  z.strictObject({ max_offset: z.strictObject({ part: z.string(), feature: z.string(), limit }) }),
  z.strictObject({ min_wall: z.strictObject({ part: z.string(), outer: z.string(), feature: z.string(), limit }) }),
  /** `called` is the flat part that the face closes against. */
  z.strictObject({ max_gap: z.strictObject({ part: z.string(), feature: z.string(), limit, called: z.string().regex(/^[a-z]+$/, 'One word, such as housing').default('housing') }) }),
  z.strictObject({ max_variation: z.strictObject({ part: z.string(), feature: z.string(), limit }) }),
  /** How thick a part that stands on its other face may be anywhere, for what it goes into. */
  z.strictObject({ thickness_within: z.strictObject({ part: z.string(), feature: z.string(), from: limit, to: limit }).refine((r) => r.from < r.to, 'The thinnest comes first') }),
  /**
   * Parts in a row between two others. `between` is the room there is, from one hole to another, and each entry of `less`
   * takes up some of it, so many times: either its thickness, or from a hole to a side, by its datum letter, or to another
   * hole. What is left in the end has to be at least `from` and at most `to`.
   */
  z.strictObject({ leaves_room: z.strictObject({ between: reaches, less: z.array(z.union([reaches, z.strictObject({ part: z.string(), across: z.string(), times: count.default(1) })])).min(1), from: z.number().nonnegative(), to: limit }).refine((r) => r.from < r.to, 'The least room comes first') }),
  /**
   * A wheel turns inside the last of several parts that center each other, and the gap around it has to stay between `from` and
   * `to`, all the way round. `play` is how much room its shaft has in the bearings, straight across, at the wheel. Each part of
   * `through` is centered by its feature `from` and carries `to`. The first of them has the bearings, and the last one is around the wheel.
   */
  z.strictObject({ keeps_gap: z.strictObject({ turns: z.strictObject({ part: z.string(), feature: z.string(), play: z.number().nonnegative() }), through: z.array(carries).min(1), from: z.number().nonnegative(), to: limit }).refine((r) => r.from < r.to, 'The least gap comes first') }),
  z.strictObject({
    max_step: z.strictObject({
      part: z.string(), against: z.string(), feature: z.string(),
      proud: z.number().nonnegative(), recessed: z.number().nonnegative(),
      /** Which end of the part's own edge the other one meets, if there is only a step there. */
      at: z.enum(['start', 'end']).optional(),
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
  /** With `after`, another bore of the part is made first and this one from there. With `side`, so is a side that it could be measured from. `beside` is another round feature that it could be measured from, which is made by itself. */
  z.strictObject({ kind: z.literal('cylinders'), ...sampling, size: range, location_spread: spread, tilt_spread: spread, after: z.strictObject({ feature: z.string(), size: range, location_spread: spread, tilt_spread: spread }).optional(), beside: z.strictObject({ feature: z.string(), size: range, location_spread: spread }).optional(), side: z.strictObject({ feature: z.string(), spread }).optional() }),
  z.strictObject({ kind: z.literal('pin'), ...sampling, size: range, bend_spread: spread.default(0), lean_spread: spread.default(0) }),
  z.strictObject({ kind: z.literal('slab'), ...sampling, size: range, bend_spread: spread.default(0), tilt_spread: spread.default(0) }),
  z.strictObject({ kind: z.literal('edge'), ...sampling, offset_mean: z.number().default(0), offset_spread: spread, waviness: spread }),
  z.strictObject({ kind: z.literal('turned'), ...sampling, size: range, eccentric_spread: spread, taper_spread: spread }),
])

const featureName = z.string().min(1)

/**
 * What is the player's: one feature of a part, or several of them, and what there is to put on it.
 */
const owned = <Feature extends z.ZodType>(feature: Feature) => z.strictObject({
  part: z.string(), feature,
  /** The symbols they may use. None, where the size limits are all there is to set. */
  tools: z.array(characteristic),
  /** Whether the player also sets the size limits. The part's own limits are then only where they start. */
  sets_size: z.boolean().optional(),
})
/** For one part there can also be one thing alone that the player can change, where the rest of the frame is agreed already. It then needs `starts_from`. */
const onePart = <Feature extends z.ZodType>(feature: Feature) => owned(feature).extend({ only: z.literal('datums').optional() })
  .refine((p) => !p.only || (p.tools.length === 1 && !p.sets_size), 'Where only the datums can be changed, there is one tool and no size to set')
const severalParts = z.array(owned(featureName)).min(2)

/**
 * A puzzle file. Most puzzles give the player one feature of a part, and then every answer and the batch are about that
 * one. With several features in `player`, or a list of several parts, each answer and the batch say which feature they are
 * about: `neck: { ... }`.
 */
const fileOf = <Player extends z.ZodType, Drawn extends z.ZodType, Batch extends z.ZodType>(player: Player, drawn: Drawn, batches: Batch) => z.strictObject({
  id: z.string().regex(/^p\d{2}-[a-z0-9-]+$/),
  title: z.string().min(1),
  standard: z.literal('ASME-Y14.5-2018'),
  teaches: z.array(z.string()).min(1),
  brief: z.string().min(1).max(200),
  parts: z.record(z.string(), part),
  player,
  must_hold: z.array(requirement).min(1),
  /** Whether those are the steps of an assembly, one after the other. It then stops at the first one that fails, and the shop only reports that. */
  in_order: z.boolean().optional(),
  machine: machine.optional(),
  batch: batches,
  solved_at: z.number().min(0).max(1).default(0.95),
  /** A drawing that a colleague has already made, with a mistake in it for the player to find. Without one the player starts from a blank callout. */
  starts_from: drawn.optional(),
  /**
   * Parts that the shop has already made and that `starts_from` turned down, for the player to get back: how far the
   * groove of each half is outside its true profile, or inside it when negative. Some of them really are no good.
   */
  rejects: z.array(z.number()).min(3).max(12).optional(),
  /**
   * Finished drawings to choose from, each from a shop with a name of its own. The player draws nothing. One of them is
   * the reference. One of the others lets through parts that fail, and one turns down parts that would have worked.
   */
  quotes: z.array(z.strictObject({ from: z.string().regex(/^[A-Z][a-z]{2,9}$/, 'One word that is a name, such as Harbor'), answer: drawn })).length(3, 'There are three quotes: the best one, one that is unsafe, and one that is wasteful').optional(),
  reference: drawn,
  expect: z.array(z.strictObject({
    answer: drawn,
    outcome: z.enum(['sent-back', 'jams', 'wasteful', 'solved']),
    margin: z.number().optional(),
    rule: z.string().optional(),
  })).min(1),
  hints: z.array(z.string()).default([]),
})

const [byFeature, batches] = [z.record(featureName, answer), z.record(featureName, batch)]
const oneFeature = fileOf(onePart(featureName), answer, batch)
const severalFeatures = fileOf(onePart(z.array(featureName).min(2)), byFeature, batches)
const parts = fileOf(severalParts, byFeature, batches)

/** Reads the values in a puzzle file. Throws a `ZodError` if anything in it is missing or misspelled. */
export const readFile = (values: unknown): PuzzleFile => (has(values, z.array(z.unknown())) ? parts : has(values, z.object({ feature: z.array(z.unknown()) })) ? severalFeatures : oneFeature).parse(values)
const has = (values: unknown, player: z.ZodType): boolean => z.object({ player }).safeParse(values).success

export type PuzzleFile = z.output<typeof oneFeature> | z.output<typeof severalFeatures> | z.output<typeof parts>
/** What the player may put on one of their features, and the part that it is on. */
export type Own = { part: string; feature: string; tools: readonly z.output<typeof characteristic>[]; sets_size?: boolean | undefined }
/** What the player has put on one feature. */
export type Answer = z.output<typeof answer>
/** The same for every feature that is theirs, by its name. */
export type Drawn = Readonly<Record<string, Answer>>
export type FrameName = Exclude<keyof Answer, 'count' | 'size'>
export type FrameSpec = NonNullable<Answer[FrameName]>

/** The frames in an answer, without the count or the size. */
export const framesOf = ({ count: _count, size: _size, ...frames }: Answer): [FrameName, FrameSpec][] =>
  Object.entries(frames).flatMap(([name, frame]) => (frame ? [[name as FrameName, frame]] : []))
