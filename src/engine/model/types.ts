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

export type DatumReference = { letter: string; boundary?: MaterialModifier }

/** One row of a feature control frame. */
export type Segment = {
  value: number
  diameter: boolean
  modifier?: MaterialModifier
  projected?: number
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

export type PlanarFace = { kind: 'plane'; id: string }

/** One or more equal, parallel cylinders at basic locations. A single hole is a pattern of one. */
export type CylinderPattern = {
  kind: 'cylinders'
  id: string
  /** Internal features are holes. External features are pins and bosses. */
  material: 'internal' | 'external'
  centers: Vec2[]
  size: SizeLimits
  /** The face the axes are square to. */
  squareTo: string
}

export type Feature = PlanarFace | CylinderPattern

export type DatumFeature = { letter: string; feature: string; attach: 'surface' | 'size' }

export type Part = {
  id: string
  features: Feature[]
  datumFeatures: DatumFeature[]
  controls: Control[]
}

/** One manufactured cylinder: its actual size, and how far its axis is off true position at each end. */
export type CylinderState = { size: number; ends: readonly [Vec2, Vec2] }

export type Requirement = { type: 'assembles'; parts: readonly [string, string] }

/** The spread of simulated parts used for the score. A stated assumption, not process data. */
export type BatchSpec = {
  seed: number
  count: number
  size: SizeLimits
  /** Standard deviations, in mm, of each axis end. */
  locationSpread: number
  tiltSpread: number
}

export type Problem = {
  parts: Part[]
  /** The part and feature the player controls. */
  player: { part: string; feature: string }
  requirements: Requirement[]
  batch: BatchSpec
  /** The player's part, completed with the reference answer. */
  reference: Part
  /** Score at or above which a working drawing counts as solved. */
  solvedAt: number
}
