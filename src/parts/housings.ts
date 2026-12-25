import type { Control, CylinderPattern, Feature, HousingStep, Part, RoundCasing, SizeLimits } from '../engine'
import { flatness, squareTo } from './callouts'

/*
 * A round housing, with everything on it turned about one axis: a list of lengths for its outside and one for its inside,
 * just as for a stepped shaft. It seats on a flat shoulder, datum A, and something round on it centers it, datum B. Other
 * round surfaces can be datums too, though it does not seat on those. The other end can have a shoulder that the next
 * part seats on.
 */

/** With an `id` it is a feature with its own size limits. `to` is how far along the axis it goes, from datum A. */
export type CasingStep = { to: number } & ({ across: number | readonly [number, number] } | { id: string; size: SizeLimits; letter?: string | undefined })
export type HousingRecipe = {
  id: string
  /** For every surface that no other frame is on. */
  profile: number
  /** Where it starts. That is before datum A if something stands out of that. */
  from: number
  /** From datum A to the shoulder at the other end. */
  length: SizeLimits
  /** How square that shoulder is, and to which datum. */
  seat?: { value: number; to: string } | undefined
  outside: readonly CasingStep[]
  inside: readonly CasingStep[]
  scroll?: RoundCasing['scroll']
  controls: Control[]
}

const about = (long: number): SizeLimits => ({ min: long - 0.1, max: long + 0.1 })

export function roundHousing({ id, profile, from, length, seat, outside, inside, scroll, controls }: HousingRecipe): Part {
  const [ends, letters]: [number[], { letter: string; feature: string }[]] = [[], []]
  const round = (steps: readonly CasingStep[], material: CylinderPattern['material']): { drawn: HousingStep[]; features: Feature[] } => {
    let start = from
    const all = steps.map((step) => {
      if (step.to <= start) throw new Error(`On ${id}, a length that ends at ${step.to} starts at ${start}`)
      const long = step.to - start
      start = step.to
      if (!('id' in step)) return { drawn: { to: step.to, across: typeof step.across === 'number' ? [step.across, step.across] as const : step.across } }
      if (step.letter !== undefined) letters.push({ letter: step.letter, feature: step.id })
      const across = material === 'external' ? step.size.max : step.size.min
      return {
        drawn: { to: step.to, across: [across, across] as const, feature: step.id },
        feature: { kind: 'cylinders', id: step.id, material, centers: [[0, 0]], size: step.size, statedCount: 1, squareTo: 'face', ...(material === 'external' && { height: about(long) }) } satisfies CylinderPattern,
      }
    })
    ends.push(start)
    return { drawn: all.map((s) => s.drawn), features: all.flatMap((s) => ('feature' in s ? [s.feature] : [])) }
  }
  const [out, bored] = [round(outside, 'external'), round(inside, 'internal')]
  if (ends[0] !== ends[1]) throw new Error(`The outside of ${id} ends at ${ends[0] ?? 0} and its inside at ${ends[1] ?? 0}`)
  const names = [...out.features, ...bored.features].map((f) => f.id)
  const twice = names.find((name, i) => names.indexOf(name) !== i || name === 'face' || name === 'seat')
  if (twice) throw new Error(`Two surfaces of ${id} are called ${twice}`)
  if (!letters.some((d) => d.letter === 'B')) throw new Error(`Something round on ${id} has to be datum B, which centers it`)
  return {
    id, thickness: length,
    features: [{ kind: 'plane', id: 'face', normal: 'z' }, ...(seat ? [{ kind: 'plane' as const, id: 'seat', normal: 'z' as const }] : []), ...out.features, ...bored.features],
    datumFeatures: [{ letter: 'A', feature: 'face', attach: 'surface' }, ...letters.sort((a, b) => (a.letter < b.letter ? -1 : 1)).map((d) => ({ ...d, attach: 'size' as const }))],
    seating: ['A', 'B'],
    looks: { general: profile, casing: { from, outside: out.drawn, inside: bored.drawn, ...(scroll && { scroll }) } },
    controls: [flatness('face', 0.02), ...(seat ? [squareTo('seat', seat.value, seat.to)] : []), ...controls],
  }
}

export type HousingBody = RoundCasing & { general: number; rounds: readonly CylinderPattern[]; /** From datum A to the shoulder at the other end. */ long: number }

/** The housing that a part is, or nothing if it is not one. */
export function housingOf({ looks, features, thickness }: Part): HousingBody | undefined {
  if (!looks || !('casing' in looks) || !thickness) return undefined
  return { ...looks.casing, general: looks.general, rounds: features.filter((f): f is CylinderPattern => f.kind === 'cylinders'), long: (thickness.min + thickness.max) / 2 }
}
