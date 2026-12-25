import type { Control, Part, ShaftStep, SizeLimits, TurnedSurface } from '../engine'
import { totalRunout } from './callouts'

const about = (length: number, by: number): SizeLimits => ({ min: length - by, max: length + by })

/** A shaft that turns in two bearings, with one wider roller between them. */
export function shaftInBearings({ id, size, controls }: { id: string; size: SizeLimits; controls: Control[] }): Part {
  const journal = { size: { min: 19.98, max: 20 }, length: about(15, 0.1) }
  return {
    id,
    features: [
      { kind: 'turned', id: 'left-journal', ...journal },
      { kind: 'turned', id: 'roller', size, length: about(80, 0.2) },
      { kind: 'turned', id: 'right-journal', ...journal },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'left-journal', attach: 'size' },
      { letter: 'B', feature: 'right-journal', attach: 'size' },
    ],
    seating: ['A-B'],
    controls: [totalRunout('left-journal', 0.01, 'A-B'), totalRunout('right-journal', 0.01, 'A-B'), ...controls],
  }
}

/** One length of a shaft. With an `id` it is a surface with its own size limits, and without one it is only there to be drawn. It can be wider at one end, and have blades. */
export type StepRecipe = { long: number; blades?: true | undefined } & ({ id: string; size: SizeLimits } | { across: number | readonly [number, number] })
export type SteppedRecipe = {
  id: string
  /** For every surface that no other frame is on. It also says how long each length is. */
  profile: number
  /** These turn in bearings. `runout` is what holds them to the axis they make together. They are the two ends, unless something is `beyond` them. */
  journals: { size: SizeLimits; long: number; runout: number }
  /** From left to right, between the journals. */
  steps: readonly StepRecipe[]
  /** What is past the left journal and past the right one, each from left to right. */
  beyond?: { left?: readonly StepRecipe[] | undefined; right?: readonly StepRecipe[] | undefined } | undefined
  controls: Control[]
}
export const [LEFT, RIGHT] = ['left-journal', 'right-journal'] as const

/** A shaft that turns in two bearings, with any number of lengths between and beyond them. Both journals together are its datum axis, A-B. */
export function steppedShaft({ id, profile, journals: { size, long, runout }, steps, beyond: { left = [], right = [] } = {}, controls }: SteppedRecipe): Part {
  const names = [...left, ...steps, ...right].flatMap((s) => ('id' in s ? [s.id] : []))
  const twice = names.find((name, i) => names.indexOf(name) !== i || name === LEFT || name === RIGHT)
  if (twice) throw new Error(`Two surfaces of ${id} are called ${twice}`)
  const end = (feature: string): ShaftStep => ({ across: size.max, long, feature })
  const surface = (feature: string, limits: SizeLimits): TurnedSurface => ({ kind: 'turned', id: feature, size: limits })
  const surfaces = (list: readonly StepRecipe[]) => list.flatMap((s) => ('id' in s ? [surface(s.id, s.size)] : []))
  const drawn = (list: readonly StepRecipe[]) => list.map((s): ShaftStep => {
    const own = { long: s.long, ...(s.blades && { blades: s.blades }) }
    if ('id' in s) return { ...own, across: s.size.max, feature: s.id }
    return typeof s.across === 'number' ? { ...own, across: s.across } : { ...own, across: Math.max(...s.across), taper: s.across }
  })
  return {
    id,
    features: [...surfaces(left), surface(LEFT, size), ...surfaces(steps), surface(RIGHT, size), ...surfaces(right)],
    datumFeatures: [
      { letter: 'A', feature: LEFT, attach: 'size' },
      { letter: 'B', feature: RIGHT, attach: 'size' },
    ],
    seating: ['A-B'],
    looks: { general: profile, steps: [...drawn(left), end(LEFT), ...drawn(steps), end(RIGHT), ...drawn(right)] },
    controls: [totalRunout(LEFT, runout, 'A-B'), totalRunout(RIGHT, runout, 'A-B'), ...controls],
  }
}

export type SteppedBody = { general: number; steps: readonly ShaftStep[] }

/** The lengths of a stepped shaft, or nothing if a part is not one. */
export const steppedOf = ({ looks }: Part): SteppedBody | undefined => (looks && 'steps' in looks ? looks : undefined)
