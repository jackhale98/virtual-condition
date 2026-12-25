/** All lengths are in mm. Coordinates are in the plane of the seating face. */
export type Vec2 = readonly [number, number]

export type SizeLimits = { min: number; max: number }

export type Characteristic =
  | 'straightness' | 'flatness' | 'circularity' | 'cylindricity'
  | 'perpendicularity' | 'parallelism' | 'angularity'
  | 'position' | 'profile-of-a-line' | 'profile-of-a-surface'
  | 'circular-runout' | 'total-runout'
  | 'concentricity' | 'symmetry'

/** M is MMC on a tolerance and MMB on a datum reference. L is LMC and LMB. Absent is RFS and RMB. */
export type MaterialModifier = 'M' | 'L'

/** `letter` is one letter, or letters joined by a hyphen for a common datum such as A-B. */
export type DatumReference = { letter: string; boundary?: MaterialModifier }

/** One row of a feature control frame. */
export type Segment = {
  value: number
  diameter: boolean
  modifier?: MaterialModifier
  /** How far the zone stands above the face, as written after the P symbol. It then starts at the face, outside the part. */
  projected?: number
  /** Profile only. The part of the zone outside the true profile, as written after the U symbol. */
  unequal?: number
  /** In order of precedence. */
  datums: DatumReference[]
}

export type Control = {
  id: string
  characteristic: Characteristic
  /** The same frame means different things on a surface and on a size dimension. */
  target: { feature: string; attach: 'surface' | 'size' }
  /** One normally. A list so that composite frames fit without a rewrite. */
  segments: Segment[]
  composite: boolean
}

/**
 * `normal` is the axis the face looks along. z is square to the plate, or along the shaft. `length` is for
 * the sides of a plate. It decides how much an error of the side turns a part that is measured from it first. Where the
 * corner at its far end is rounded, only `flat` of it touches anything. `behind` is the side straight across the part from
 * it, for one that is a datum as well but that nothing seats against.
 */
export type PlanarFace = { kind: 'plane'; id: string; normal: 'x' | 'y' | 'z'; length?: number; flat?: number; behind?: string }

/** One or more equal, parallel cylinders at basic locations. A single hole is a pattern of one. */
export type CylinderPattern = {
  kind: 'cylinders'
  id: string
  /** Internal features are holes. External features are pins and bosses. */
  material: 'internal' | 'external'
  centers: Vec2[]
  size: SizeLimits
  /**
   * How many features the size callout says it covers: 4 when it reads 4X, and 1 when no count is given.
   * Frames attached to the callout cover the same number.
   */
  statedCount: number
  /**
   * Tapped holes only: the thread as its callout names it, such as M8×1.25-6H. `size` is then the diameter of the
   * screw that goes in. It goes all the way through the part, unless `deep` says how far.
   */
  thread?: string
  deep?: SizeLimits
  /** External only. How far they stand out of the face. */
  height?: SizeLimits
  /** The face the axes are square to. */
  squareTo: string
}

/** An outside edge of a plate, square to its seating face, whose true profile is given by basic dimensions. */
export type Edge = {
  kind: 'edge'
  id: string
  stations: Vec2[]
  squareTo: string
  /** Letters for the two ends of an edge that does not go all the way round. Frames on it apply between them. */
  between?: readonly [string, string]
}

/** An outside surface of revolution that turns about the part's datum axis. Those of one part are listed from end to end. */
export type TurnedSurface = { kind: 'turned'; id: string; size: SizeLimits; length?: SizeLimits }

/**
 * A thickness between two flat faces, as a feature of size. Frames on its dimension hold the plane halfway
 * between them. Frames on its surface hold one of the faces: the one the part seats on, or the one
 * opposite the face named in `from`.
 */
export type Slab = { kind: 'slab'; id: string; size: SizeLimits; from?: string }

/**
 * A half-round groove in the seating face, for something round that lies in it. Its axis is in that face and runs along
 * x, `at` this y and `from` one place `to` another. Its true radius is basic. It is measured at so many `stations`, evenly
 * from one of its rims to the other.
 */
export type Cradle = { kind: 'cradle'; id: string; at: number; from: number; to: number; radius: number; stations: number }

export type Feature = PlanarFace | CylinderPattern | Edge | TurnedSurface | Slab | Cradle

export type DatumFeature = { letter: string; feature: string; attach: 'surface' | 'size' }

/**
 * A slab of the part between two heights above its seating face, for the drawing and the bench. Its corners run
 * counterclockwise, each with the radius it is rounded to, or it is round.
 */
export type Layer = { from: number; to: number } & ({ corners: readonly (readonly [number, number, number])[] } | { round: Vec2; radius: number })

/** A round hole or pocket between two heights above the seating face, which has no callout of its own. */
export type Opening = { at: Vec2; radius: number; from: number; to: number }

/** A place along a turned part: how far in from its end, and the radius there. */
export type Turned = readonly Vec2[]

/**
 * One length of a stepped shaft. The largest it may be across, how long it is, and the feature on it, if it has one. With
 * `taper` it is not equally wide at its left and right end, and with `blades` it is a wheel that moves a gas.
 */
export type ShaftStep = { across: number; long: number; feature?: string; taper?: readonly [number, number] | undefined; blades?: true | undefined }

/** One length of the inside or the outside of a round housing, from where the one before it ends. It can be wider at one end than at the other. */
export type HousingStep = { across: readonly [number, number]; to: number; feature?: string }

/**
 * A round housing by everything there is along its axis, from one end to the other. Datum A is at 0. A `scroll` is a pipe
 * that goes once around it and gets wider on the way, `inside` this far from the axis and starting at `low`. Its radius goes from the first
 * `size` to the second. Nothing else says which way round the housing goes, so neither does anything for the scroll.
 */
export type RoundCasing = { from: number; outside: readonly HousingStep[]; inside: readonly HousingStep[]; scroll?: { inside: number; low: number; size: readonly [number, number]; wall: number } | undefined }

/**
 * One half of a housing, as it lies on its back with its open face up. The `barrel` has the groove in it, the groove's
 * axis is halfway up it, and the back of it has corners of radius `round`. The `grip` hangs from its underside: corners
 * from there, all the way around and back, each with the radius it is rounded to.
 */
export type Half = { barrel: { from: number; to: number; wide: number; round: number }; grip: readonly (readonly [number, number, number])[] }

/**
 * What stands on a thick tube that lies on its side. `at` is how far along its axis the middle of each is. The feet reach
 * `down` from the axis and are plates that are `thick`, `wide` and `long`, with a hole through each side of them. The
 * outlets are round and stand `up` from the axis, and `hole` goes down each of them into the bore.
 */
export type Rail = {
  feet: { at: readonly number[]; long: number; wide: number; down: number; thick: number; hole: number }
  outlets: { at: readonly number[]; size: number; up: number; hole: number }
}

/** What a round flange is the end of: the wall of a vessel, or a dome. `across` is how wide that is where it starts, and `inside` how wide it is inside, if the flange has no bore. */
export type Behind = { kind: 'shell' | 'dome'; across: number; inside?: number | undefined }

/**
 * A piece of skin with the same section all the way across: an arc of this `radius`, highest at `crest`. Everything is
 * measured from the front edge of a panel that is this `long`, and up from what that lies on. Its two stretches meet at
 * `meets`, and screws go down through its `holes`, which are given along it and across it.
 */
export type SkinShape = { long: number; radius: number; crest: Vec2; meets: number; holes: { size: number; at: readonly Vec2[] } }

/** The panel itself, or the skin around the opening for it: how much longer that is than the panel, and how much there is of it on both sides. */
export type Skin = { shape: SkinShape } & ({ kind: 'panel' } | { kind: 'opening'; gap: number; around: number })

/**
 * What a part looks like where its features do not say, for the drawing and the bench. `ends` are steps at the two
 * ends of a round part, and `holes` go through a flat one. `general` is the profile tolerance on all of that.
 */
export type Looks =
  | { general: number; half: Half }
  | { general: number; skin: Skin }
  | { general: number; rail: Rail }
  | { general: number; behind: Behind }
  | { general: number; casing: RoundCasing }
  | { layers: readonly Layer[]; openings?: readonly Opening[] }
  | { general: number; ends: { top: Turned; foot: Turned } }
  /** From one end to the other. The model also gives how long each of its features is. */
  | { general: number; steps: readonly ShaftStep[] }
  | { general: number; holes: readonly { at: Vec2; radius: number }[] }

export type Part = {
  id: string
  features: Feature[]
  /** From the seating face to the face opposite. Any part that seats on a flat face has one. */
  thickness?: SizeLimits
  datumFeatures: DatumFeature[]
  /** Datum letters in the order the part meets its supports in the assembly. */
  seating: string[]
  controls: Control[]
  /** Nothing is judged by it. */
  looks?: Looks
}

/**
 * One manufactured cylinder: its actual size, and how far its axis is off true position at each end.
 * `bow` is how far the middle of the axis is off the straight line between its ends. Left out, it is straight.
 */
export type CylinderState = { size: number; ends: readonly [Vec2, Vec2]; bow?: number }

/** Distance of a manufactured edge or groove outside (+) or inside (−) its true profile, at each station. Outside is where there should be no material. */
export type EdgeState = readonly number[]

/** One cross-section of a turned surface: its size, and how far its center is from the datum axis. */
export type Section = { size: number; offset: Vec2 }

/**
 * A manufactured thickness, cut through its middle: the heights of the face that frames point at, and of
 * the one behind it, at evenly spaced places from one side to the other. Where the part stands on the
 * face behind, that one is flat and at zero.
 */
export type SlabState = { face: readonly number[]; back: readonly number[] }

/** The manufactured condition of one feature that the player controls. */
export type FeatureState =
  /**
   * `others` are the locked holes of the same part that this one is judged with, by feature. `sides` are its locked sides,
   * and how far each is outside its true profile. Where the holes are is always measured from the sides that the part seats against.
   */
  | { kind: 'cylinders'; cylinders: CylinderState[]; others?: Readonly<Record<string, CylinderState>>; sides?: Readonly<Record<string, number>> }
  | { kind: 'edge'; offsets: EdgeState }
  | { kind: 'turned'; sections: Section[] }
  | ({ kind: 'slab' } & SlabState)

/** One manufactured part: the condition of each feature that the player controls, by its name. */
export type Made = Readonly<Record<string, FeatureState>>

/** The names of the features of one part that are the player's. Most puzzles have one. */
export type Features = readonly [string, ...string[]]

/** How far one edge may stand proud of another, or sit back from it. */
export type StepLimit = { proud: number; recessed: number }
/** One end of an edge, in the order of its stations. */
export type EdgeEnd = 'start' | 'end'

/** Full indicator movement allowed as the part turns: at any one section, or as the indicator travels. */
export type FimLimit = { over: 'any-one-section' | 'whole-surface'; limit: number }

/**
 * One step along a chain of parts, and how many there are of it. One that `gives` makes the room, and the others take
 * some of it up. It is either the thickness of a part that stands upright between the others, or from a hole that a pin
 * centers to another hole or to a side of the same part. A part stands on its seating face, so a hole counts where it
 * meets the pin: at that face when it is measured to a side, and on top of the part when it is measured to another hole.
 */
export type ChainLink = { part: string; times: number; gives: boolean } & ({ across: string } | { from: string; to: string })

/** Studs that stand in tapped holes: the thickest that they can be, and how far they stand out. */
export type Studs = { size: number; stands: SizeLimits }

/** One of the parts between what turns and what it must not touch. It is centered by its feature `from`, and carries the next part, or what must not be touched, on `to`. */
export type Carrier = { part: string; from: string; to: string }

export type Requirement =
  | { type: 'assembles'; parts: readonly [string, string] }
  /** Loose bolts of this diameter go through both plates. Naming one part twice means both plates are made to its drawing. */
  | { type: 'bolts-through'; parts: readonly [string, string]; bolt: number }
  /** Screws in the tapped holes of the first part go through the holes of the second, which lies on it. */
  | { type: 'screws-through'; parts: readonly [string, string] }
  /** Studs stand in the tapped holes of the first part, and the second one comes down over them. While it hangs above the first it can still be moved over. */
  | { type: 'lowers-over'; parts: readonly [string, string]; studs: Studs }
  /** The last of the way down for the same two. A round lip under the second goes into the bore of the first, and from there on it cannot be moved over. */
  | { type: 'seats-in'; parts: readonly [string, string]; studs: Studs }
  /** A pin, rod or boss goes into a round opening: one that is always at least this wide, or the hole in another part. */
  | { type: 'passes-through'; part: string; feature: string; opening: number | string }
  /** The most play, on diameter, between a pin on one part and its hole in the other. */
  | { type: 'max-clearance'; parts: readonly [string, string]; limit: number }
  /** How far the axis of a hole may be from true position, at either end. */
  | { type: 'max-offset'; part: string; feature: string; limit: number }
  /** How far the distance between two holes may be from what the drawing gives, at either face. */
  | { type: 'center-distance'; part: string; from: string; to: string; limit: number }
  /** One straight pin of this size goes through this hole in three of the same part, mounted in a row. */
  | { type: 'lines-up'; part: string; feature: string; pin: number }
  /** A beam along the axis of this hole lands no further than this from its mark, which is this far from the face that the part stands on. */
  | { type: 'aims-at'; part: string; feature: string; distance: number; limit: number }
  /** Two of the same part close around something round of this size, which lies in the groove between them with no more than this much room across. */
  | { type: 'closes-on'; part: string; feature: string; size: SizeLimits; play: number }
  /** The thinnest wall allowed between a hole and the outside surface around it. */
  | { type: 'min-wall'; part: string; outer: string; feature: string; limit: number }
  /** With `at`, the two only meet at one end of the player's edge, and that is the only place where there is a step. */
  | ({ type: 'max-step'; part: string; against: string; feature: string; at?: EdgeEnd | undefined } & StepLimit)
  | ({ type: 'max-fim'; part: string; feature: string } & FimLimit)
  /** The widest gap under a face that sits evenly on a perfectly flat one. */
  | { type: 'max-gap'; part: string; feature: string; limit: number }
  /** How much the height of a face changes, measured from the face that the part stands on. */
  | { type: 'max-variation'; part: string; feature: string; limit: number }
  /** How thick a part may be anywhere, for what it goes into. It stands on its other face. */
  | { type: 'thickness-within'; part: string; feature: string; from: number; to: number }
  /**
   * What turns in one part must never touch the last of the parts around it. `play` is how much room it has across in its
   * bearings, where the feature is. The parts are listed from those bearings outward. The gap around it may nowhere be narrower than `from` or wider than `to`.
   */
  | { type: 'keeps-gap'; turns: { part: string; feature: string; play: number }; through: readonly Carrier[]; from: number; to: number }
  /** Parts in a row, and how much room they may leave. With less than `from` the last one does not go in, and with more than `to` they are loose. */
  | { type: 'leaves-room'; links: readonly ChainLink[]; from: number; to: number }

/**
 * The spread of simulated parts used for the score. A stated assumption, not process data.
 * Spreads are one standard deviation, in mm.
 */
export type BatchSpec = { seed: number; count: number } & (
  /**
   * With `after`, another hole is made first and this one from there, so both are off by what the first one is. `beside` is
   * another round feature that this one could be measured from. It is made by itself.
   */
  | { kind: 'cylinders'; size: SizeLimits; locationSpread: number; tiltSpread: number; after?: { feature: string; size: SizeLimits; locationSpread: number; tiltSpread: number }; beside?: { feature: string; size: SizeLimits; locationSpread: number }; /** A side that the hole could be measured from, and how far off that is made. */ side?: { feature: string; spread: number } }
  /** One pin, rod or boss. It can be bent, and one that stands on a face can lean. */
  | { kind: 'pin'; size: SizeLimits; bendSpread: number; leanSpread: number }
  | { kind: 'edge'; offsetMean: number; offsetSpread: number; waviness: number }
  | { kind: 'turned'; size: SizeLimits; eccentricSpread: number; taperSpread: number }
  /** A plate. It can be bent, and thicker toward one side. */
  | { kind: 'slab'; size: SizeLimits; bendSpread: number; tiltSpread: number }
)

/** A part that is the player's, and which of its features. */
export type Owned = { part: string; features: Features }

export type Problem = {
  parts: Part[]
  /** The part the player controls, or the first of several. */
  player: Owned
  /** The other parts that are the player's too, each completed with the reference answer. No two features of the player's have the same name. */
  also?: readonly (Owned & { reference: Part })[]
  /** With several features, each of these is about one of them, unless it is about all the parts in a row. */
  requirements: Requirement[]
  /** Whether those are the steps of an assembly, one after the other. It then stops at the first one that fails, and nobody finds out about the rest. */
  inOrder?: boolean
  /** What the shop makes of each of those features. The first part has the first state of each, and so on. */
  batch: Readonly<Record<string, BatchSpec>>
  /** The player's part, completed with the reference answer. */
  reference: Part
  /** Score at or above which a working drawing counts as solved. */
  solvedAt: number
}
