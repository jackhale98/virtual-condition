import type { SizeLimits, Vec2 } from '../engine'

/*
 * What a part works in, when that is more than one other part. A machine has a sheet of its own, which
 * says what it needs, and it runs on the bench once the shop has made the part.
 */

/** Two gears on shafts that run in two bores. `teeth` is for the one in the first bore, then for the other. */
export type GearPair = {
  use: 'gear-pair'
  module: number
  teeth: readonly [number, number]
  /** Between the two shafts, and how far that may be off either way. */
  distance: number
  limit: number
  /** The bearings on the shafts, which go into the bores. */
  bearing: SizeLimits
  /** The two bores, and what the second shaft carries. */
  bores: readonly [string, string]
  carries?: 'gripper' | undefined
}
export type Machine = GearPair

export const pitchRadii = ({ module, teeth: [a, b] }: Pick<GearPair, 'module' | 'teeth'>): Vec2 => [(module * a) / 2, (module * b) / 2]
