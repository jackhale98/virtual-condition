/**
 * Where the indicator stands and what it reads. `u` runs along the part. `tip` is how high its point is above
 * its base, and `lift` how far the dial is above where it stands to measure. The needle is an angle, 0 where
 * it points straight up.
 */
export type Probe = { u: number; tip: number; lift: number; aside: number; needle: number; allowed: boolean }

/** The needle's angle for a movement, when all that is allowed runs from 60 degrees left to 60 degrees right. */
export const needleAt = (moved: number, allowed: number): number => ((Math.max(-0.75, Math.min(1.75, allowed > 0 ? moved / allowed : 0.5)) - 0.5) * 2 * Math.PI) / 3
