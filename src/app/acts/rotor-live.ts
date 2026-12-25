import { controlsOn, firstSegment, type Part, requireFeature, type Section, type TurnedHold, turnedHold, type Vec2 } from '../../engine'
import { LEFT } from '../../parts/shafts'
import { needleAt } from '../../stage/needle'
import { STAND } from '../../stage/rotor-film'
import type { PageNow } from '../../stage/page'
import type { RotorLook } from '../../stage/rotor-scenery'
import { rotorFactor, type RotorPlan, type RotorShape, rotorShape, type RotorSurface } from '../../stage/rotor-shape'
import { type ExampleShaft, exampleShaft, lengthOf, LOOSE, shaftDrift, spacesOf } from '../../stage/shaft-example'
import { extremes, type Piece, type Ring, sectionAt, topOf, turned } from '../../stage/shaft-shape'
import { partFactor } from './shaft-live'
import type { Chosen } from './types'

/** What the as-made rules are varying: one of the player's surfaces by its name, the two journals, or everything that only the general note is about. */
export const [JOURNALS, REST] = ['journals', 'rest'] as const
/** Each surface has rules of its own, so each has its own keys. */
export const keyOf = (of: 'size' | 'off' | 'taper', feature: string) => `${of} ${feature}`

/** Where the indicator stands, as a share of the way along a surface, and how far below the size of a surface its point hangs. On a drum that takes the whole width it stands in the middle, clear of the tags. */
const [PROBE, HANG] = [0.25, 7] as const
const STATIONS = [0, 0.25, 0.5, 0.75, 1]
/** How far an end wanders when nothing ties the surface to an axis, in mm on the stage. */
const WANDER = 2.6

export function usualRotor(part: Part, { surfaces }: Pick<RotorPlan, 'surfaces'>): Record<string, number> {
  const each = surfaces.flatMap(({ feature }) => {
    const { size } = requireFeature(part, feature, 'turned')
    return [[keyOf('size', feature), (size.min + size.max) / 2], [keyOf('off', feature), 0.6], [keyOf('taper', feature), 0.6]] as const
  })
  return { ...Object.fromEntries(each), journal: 0.5, wobble: 0.6, hub: 0.6, long: 0.6 }
}
const read = (made: Chosen, key: string): number => { const v = made[key]; if (v === undefined) throw new Error(`Nobody said how "${key}" was made`); return v }

/** One surface of the example shaft, from where its rules are. */
export const exampleOf = (part: Part, feature: string, made: Chosen): ExampleShaft =>
  exampleShaft(part, feature, { size: read(made, keyOf('size', feature)), off: read(made, keyOf('off', feature)), taper: read(made, keyOf('taper', feature)) })

/** What the drawing says about the two journals. */
export function journalsOf(part: Part) {
  const { size } = requireFeature(part, LEFT, 'turned')
  const runout = controlsOn(part, LEFT).find((c) => c.characteristic === 'total-runout')
  return { size, runout: runout ? firstSegment(runout).value : 0 }
}

/** How much larger errors are drawn in one view, chosen for the most that the drawing allows there. */
export function viewFactor(part: Part, plan: RotorPlan, view: string): number {
  if (view === JOURNALS) { const { size, runout } = journalsOf(part); return partFactor(runout + (size.max - size.min) / 2) }
  if (view === REST) return partFactor(plan.general)
  const { size } = requireFeature(part, view, 'turned')
  const { ring, whole } = turnedHold(part, view)
  return rotorFactor((whole ?? ring ?? LOOSE) + (size.max - size.min) / 2)
}

/** Where the dial stands and where its point is, as drawn. `raised` lifts it clear of the whole shaft, 1, so that it can go from one surface to another. */
export function probeOn(shape: RotorShape, surface: RotorSurface, u: number, top: number | undefined, { raised, aside, zero, allowed }: { raised: number; aside: number; zero: number; allowed: number | undefined }): NonNullable<RotorLook['probe']> {
  const { plan, factor } = shape
  const body = (plan.scale * surface.largest) / 2
  const clear = Math.max(...plan.steps.map((s) => s.radius)) + 8
  // Off the surface the point hangs a little below where it would touch. On it, the surface pushes it up.
  const tip = Math.max(top ?? 0, body - HANG + (clear - body + HANG) * raised)
  const lift = (clear - body + HANG) * raised
  return { at: { u, tip, lift, aside, needle: needleAt((tip - lift - shape.reach(surface, zero)) / factor, allowed ?? LOOSE), allowed: allowed !== undefined }, body }
}

export type RotorLive = {
  /** What the lens shows at the places it can look at. */
  rings: readonly { u: number; body: { radius: number; center: Vec2 }; zone?: Ring | undefined; moves: number; free: boolean }[]
  look: RotorLook
}

/** Where the page of a printer lies while the player edits, in front of the shaft: how far away its back edge is, and how much of it there is room for. */
const PAGE = { back: -30, long: 118, high: 0.7 } as const

/** What a drum like this prints. Where nothing ties it to an axis, it is wherever it wandered to at the start. */
function pageOf(surface: RotorSurface, sections: readonly Section[], hold: TurnedHold, factor: number): PageNow {
  const off = shaftDrift(hold, WANDER, 0)
  const own = sections.map(({ size, offset }, i): Section => ({ size, offset: [offset[0] + (off[i ? 1 : 0][0]) / factor, offset[1] + (off[i ? 1 : 0][1]) / factor] }))
  return { path: [[PAGE.back, PAGE.high], [PAGE.back - PAGE.long, PAGE.high]], fed: PAGE.long, aside: 0, print: { sections: own, limit: surface.limit, u: surface.u } }
}

const STILL: Omit<RotorLook, 'pieces' | 'height'> = { turn: 0, aside: 0, tip: 0, stand: { aside: 0 }, crate: { aside: -1 }, mark: 0, zones: [], bands: [], short: [], ends: [], cut: false, wide: 0, view: 0 }

/** The example shaft where the stage should draw it. Errors are only drawn in the view that says what they are. */
export function readRotorLive(part: Part, made: Chosen, view: string, plan: RotorPlan, phase: number): RotorLive {
  const shape = rotorShape(plan, viewFactor(part, plan, view))
  const { factor } = shape
  const surface = plan.surfaces.find((s) => s.feature === view)
  if (surface) {
    const example = exampleOf(part, view, made)
    const { hold, sections, movement } = example
    const stand = surface.touch === 'roller' ? 0.5 : PROBE
    const off = shaftDrift(hold, WANDER, phase)
    const rings = STATIONS.map((share) => shape.ring(surface, sections, share, phase, off))
    const allowed = hold.whole ?? hold.ring
    const { high, low } = extremes(sections)
    const { runout, form } = spacesOf(example, { factor, reach: (actual) => shape.reach(surface, actual), along: (share) => shape.along(surface, share) }, off, phase, STATIONS)
    const zeroed = hold.whole !== undefined ? (high + low) / 2 - hold.whole / 2 : sectionAt(sections, stand).size / 2 - (hold.ring ?? LOOSE) / 2
    return {
      rings: [0, 2, 4].map((i) => ({ u: shape.along(surface, STATIONS[i] ?? 0), body: rings[i] as { radius: number; center: Vec2 }, zone: (runout ?? form)?.rings[i], moves: movement, free: allowed === undefined || hold.free.length > 0 })),
      look: {
        ...STILL, pieces: shape.pieces({ [view]: sections }, { [view]: off }), turn: phase, height: STAND, page: plan.machine.prints && pageOf(surface, sections, hold, factor),
        probe: probeOn(shape, surface, shape.along(surface, stand), topOf(shape.ring(surface, sections, stand, phase, off)), { raised: 0, aside: 0, zero: zeroed, allowed }),
        zones: [runout, form].filter((s) => s !== undefined),
      },
    }
  }

  const height = STAND + 24
  const true_ = shape.pieces({})
  const [first, last] = [plan.steps[0], plan.steps.at(-1)]
  if (!first || !last) throw new Error('This shaft has no ends')
  if (view === JOURNALS) {
    const { size, runout } = journalsOf(part)
    const radius = (actual: number) => first.radius + (factor * (actual - size.max)) / 2
    const [journal, wobble] = [radius(lengthOf(size, read(made, 'journal'))), read(made, 'wobble') * runout]
    const inner = journal - (factor * runout) / 2
    const off = (factor * wobble) / 2
    const zone = (u: number): Ring => ({ u, inner, outer: inner + factor * runout, center: [0, 0] })
    const pieces = true_.map((p, i): Piece => { const way = i === 0 ? 1 : i === true_.length - 1 ? -1 : 0; const center: Vec2 = [way * off, 0]; return way ? { u: p.u, radius: [journal, journal], center: [center, center] } : p })
    return {
      rings: [first, last].map(({ u: [a, b] }, i) => ({ u: (a + b) / 2, body: { radius: journal, center: turned([i ? -off : off, 0], phase) }, zone: zone(0), moves: wobble, free: false })),
      look: { ...STILL, pieces, turn: phase, height, zones: [first, last].map(({ u: [a, b] }) => ({ joined: true, rings: [a, (a + b) / 2, b].map(zone) })) },
    }
  }

  // The general note keeps every surface within half of its value of where the model has it. A length without a frame gets thicker, and the largest of the player's surfaces longer.
  const room = (factor * plan.general) / 2
  const [thicker, further] = [read(made, 'hub') * room, read(made, 'long') * room]
  const { bare, long } = restOf(plan)
  const pieces = true_.map((p, i): Piece => {
    const u = [p.u[0] + (i === long ? -further : i === long + 1 ? further : 0), p.u[1] + (i === long ? further : i === long - 1 ? -further : 0)] as const
    return i === bare ? { ...p, u, radius: [p.radius[0] + thicker, p.radius[1] + thicker] } : { ...p, u }
  })
  const [thick, wide] = [plan.steps[bare], plan.steps[long]]
  if (!thick || !wide) throw new Error('Everything on this shaft has a frame of its own')
  return {
    // Nothing in this view is about the player's surfaces, so the bench enlarges what the rules change instead.
    rings: [],
    look: {
      ...STILL, pieces, height,
      ends: [
        ...[-1, 1].map((way) => ({ u: (thick.u[0] + thick.u[1]) / 2, radius: thick.radius + way * room })),
        ...wide.u.flatMap((u) => [-1, 1].map((way) => ({ u: u + way * room, radius: wide.radius + 1.4 }))),
      ],
    },
  }
}

/** Which length has no frame of its own, and which is the thickest of those that do. The rules in the last view are about these two. */
export function restOf({ steps }: Pick<RotorPlan, 'steps'>): { bare: number; long: number } {
  const thickest = (list: readonly number[]) => list.reduce((best, i) => ((steps[i]?.radius ?? 0) > (steps[best]?.radius ?? 0) ? i : best), list[0] ?? -1)
  const all = steps.map((_, i) => i).slice(1, -1)
  return { bare: thickest(all.filter((i) => !steps[i]?.feature)), long: thickest(all.filter((i) => steps[i]?.feature)) }
}
