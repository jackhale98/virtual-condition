import type { Verdict } from '../../engine'
import type { RotorPlan, RotorSurface } from '../../stage/rotor-shape'
import { extremes, sectionAt } from '../../stage/shaft-shape'
import type { Spot } from './director'

/** A place on one of the player's surfaces that the lens can look at, as a share of the way along it. */
export type RotorSpot = Spot & { surface: RotorSurface; share: number }

const words = (feature: string) => feature.replaceAll('-', ' ')
const first = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** One ring where a lip runs, and both ends of what runs in a sleeve. */
export const spotsOf = ({ surfaces }: Pick<RotorPlan, 'surfaces'>): RotorSpot[] => surfaces.flatMap((surface): RotorSpot[] => {
  const name = words(surface.feature)
  const spot = (share: number, title: string, where: string): RotorSpot => ({ surface, share, name: title, where, next: 'place' })
  return surface.touch === 'lip' ? [spot(0.5, first(name), `the ${name}, under the ${surface.called}`)]
    : [spot(0, `${first(name)}, left end`, `the left end of the ${name}`), spot(1, `${first(name)}, right end`, `the right end of the ${name}`)]
})

/** Which of them shows best why the drawing did what it did: the surface that fails by the most, or the one that was scrapped, where it is lowest. */
export function worstSpot(spots: readonly RotorSpot[], { needs = [], rejectedPart }: Verdict): number {
  const need = needs.find((n) => n.feature === rejectedPart?.feature) ?? needs.toSorted((a, b) => a.margin - b.margin)[0]
  if (need?.worst.type !== 'max-fim') return 0
  const { sections } = need.worst
  const lows = spots.map((s) => (s.surface.feature === need.feature ? extremes([sectionAt(sections, s.share)]).low : Infinity))
  return Math.max(0, lows.indexOf(Math.min(...lows)))
}
