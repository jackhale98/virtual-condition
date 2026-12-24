import type { Control, CylinderPattern, Part, Rail, SizeLimits } from '../engine'
import { profile, squareTo } from './callouts'

/*
 * A thick tube with one long bore through it, that lies on feet and has outlets along its top. Its axis runs along z,
 * the feet are toward -y and the outlets toward +y. Everything is measured from its own axis, then from one end, and
 * then from the feet, which only stop it turning.
 */

export type RailRecipe = {
  id: string
  outside: SizeLimits
  length: SizeLimits
  bore: SizeLimits
  /** For every surface that no other frame is on. */
  profile: number
  feet: Rail['feet']
  outlets: Rail['outlets']
  /** On the bore. */
  controls: Control[]
}

export const [OUTSIDE, END, FEET, BORE] = ['outside', 'end', 'feet', 'bore'] as const

export function pressureRail({ id, outside, length, bore, profile: general, feet, outlets, controls }: RailRecipe): Part {
  const [radius, inside] = [outside.max / 2, bore.max / 2]
  if (inside >= outside.min / 2) throw new Error(`The bore in ${id} leaves no wall`)
  if (feet.down - feet.thick < 0 || feet.down <= radius) throw new Error(`The feet of ${id} have to reach further down than its outside, which is ${radius} from the axis`)
  if (feet.at.some((at) => at - feet.long / 2 < 0 || at + feet.long / 2 > length.min)) throw new Error(`A foot of ${id} is past its end`)
  if (outlets.up <= radius || outlets.at.some((at) => at - outlets.size / 2 < 0 || at + outlets.size / 2 > length.min)) throw new Error(`An outlet of ${id} is not on its outside`)
  const round = (feature: string, material: CylinderPattern['material'], size: SizeLimits, height?: SizeLimits): CylinderPattern =>
    ({ kind: 'cylinders', id: feature, material, centers: [[0, 0]], size, statedCount: 1, squareTo: END, ...(height && { height }) })
  return {
    id,
    features: [round(OUTSIDE, 'external', outside, length), { kind: 'plane', id: END, normal: 'z' }, { kind: 'plane', id: FEET, normal: 'y' }, round(BORE, 'internal', bore)],
    datumFeatures: [
      { letter: 'A', feature: OUTSIDE, attach: 'size' },
      { letter: 'B', feature: END, attach: 'surface' },
      { letter: 'C', feature: FEET, attach: 'surface' },
    ],
    seating: ['A', 'B', 'C'],
    thickness: length,
    looks: { general, rail: { feet, outlets } },
    controls: [squareTo(END, 0.1, 'A'), profile(FEET, 0.2, 'A'), ...controls],
  }
}

export type RailBody = Rail & { general: number; outside: CylinderPattern; bore: CylinderPattern; /** Halfway between its limits. */ long: number }

/** The rail that a part is, or nothing if it is not one. */
export function railOf({ looks, features, thickness }: Part): RailBody | undefined {
  const round = (id: string) => features.find((f): f is CylinderPattern => f.kind === 'cylinders' && f.id === id)
  const [outside, bore] = [round(OUTSIDE), round(BORE)]
  if (!looks || !('rail' in looks) || !outside || !bore || !thickness) return undefined
  return { ...looks.rail, general: looks.general, outside, bore, long: (thickness.min + thickness.max) / 2 }
}
