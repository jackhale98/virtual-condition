import type { CylinderPattern, Part, Requirement, SizeLimits, Vec2 } from '../engine'
import { type Casing, type Turn, type Winds, windAt } from './casing'
import { type HousingBody, housingOf } from './housings'
import { LEFT, steppedOf } from './shafts'

/*
 * A turbocharger: a rotor with a wheel at each end, the center housing with its bearings, and the cover around the
 * compressor wheel. This says where everything in it is drawn, for the sheet of the machine and for the bench alike. Along
 * the axis and out from it everything is `SCALE` times its size. What is off, and the gap, is drawn larger than that.
 */

type Need = Extract<Requirement, { type: 'keeps-gap' }>
type Feature = { id: string; size: SizeLimits }
export type TurboFit = {
  rotor: NonNullable<ReturnType<typeof steppedOf>>
  housing: HousingBody
  cover: HousingBody
  wheel: Feature
  bore: Feature
  spigot: Feature
  register: Feature
  throat: Feature
  /** The least and the most that the gap may be, on one side, and how much room the shaft has in its bearings, straight across. */
  gap: { from: number; to: number }
  play: number
}

const round = (part: Part, id: string): CylinderPattern | undefined => part.features.find((f): f is CylinderPattern => f.id === id && f.kind === 'cylinders')

/** The turbocharger that these parts make, or nothing if they do not make one. */
export function turboOf({ turns, through, from, to }: Need, part: (id: string) => Part | undefined): TurboFit | undefined {
  const [first, second, ...more] = through
  const [shaft, center, around] = [turns.part, first?.part, second?.part].map((id) => (id === undefined ? undefined : part(id)))
  if (!first || !second || more.length || !shaft || !center || !around) return undefined
  const [rotor, housing, cover] = [steppedOf(shaft), housingOf(center), housingOf(around)]
  const wheel = shaft.features.find((f) => f.id === turns.feature)
  const [bore, spigot, register, throat] = [round(center, first.from), round(center, first.to), round(around, second.from), round(around, second.to)]
  if (!rotor || !housing || !cover?.scroll || wheel?.kind !== 'turned' || !bore || !spigot || !register || !throat) return undefined
  if (rotor.steps.findIndex((s) => s.feature === wheel.id) < rotor.steps.length - 2 || !rotor.steps.some((s) => s.feature === wheel.id && s.blades) || !rotor.steps[0]?.blades) return undefined
  return { rotor, housing, cover, wheel, bore, spigot, register, throat, gap: { from, to }, play: turns.play }
}

export const SCALE = 1.15
/** How high the axis is above the bench. */
export const AXIS = 98
/** Which place along the center housing is in the middle of the picture. */
const MIDDLE = 26

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
/** How much larger than the limits of the wheel something is, on radius. */
const past = ({ wheel }: TurboFit, size: number) => (size - middle(wheel.size)) / 2

/** Where each of the three is along the axis, as drawn. */
export function turboPlaces({ rotor, housing, bore }: Pick<TurboFit, 'rotor' | 'housing' | 'bore'>) {
  const start = (steps: readonly { to: number; feature?: string }[], feature: string, from: number) => { const i = steps.findIndex((s) => s.feature === feature); return i > 0 ? steps[i - 1]?.to ?? from : from }
  const before = rotor.steps.slice(0, rotor.steps.findIndex((s) => s.feature === LEFT)).reduce((sum, s) => sum + s.long, 0)
  const at = (u: number) => SCALE * (u - MIDDLE)
  const turns = start(housing.inside, bore.id, housing.from) - before
  return { housing: at, cover: (u: number) => at(u + housing.long), rotor: (u: number) => at(u + turns) }
}

/** What the shop made of one of the round surfaces: its size, and how far its axis is off the one that centers the part. In real mm. */
export type Shown = Readonly<Record<string, { size?: number; off?: Vec2 }>>

/**
 * Everything about the picture where errors are drawn `by` times as large as they are. Where the parts are `apart`, each
 * by itself, there is no gap to make room for, and every surface is drawn around its own size.
 */
export function turboDrawn(fit: TurboFit, by: number, apart = false) {
  const { housing, cover, spigot, register, throat, wheel, bore } = fit
  const places = turboPlaces(fit)
  const seat = register.size.min
  /** Two surfaces that run close to each other share one reference, so in the picture they touch exactly when they do. */
  const radiusOf = (id: string, across: number, size: number): number => {
    if (!apart && (id === throat.id || id === wheel.id)) return (SCALE * middle(wheel.size)) / 2 + by * past(fit, size)
    const own = id === wheel.id ? middle(wheel.size) : across
    const base = !apart && (id === spigot.id || id === register.id) ? seat : own
    return (SCALE * base) / 2 + (by * (size - base)) / 2
  }
  /** The metal around the gap makes room for it, because the gap is drawn so much larger. */
  const wider = apart ? 0 : radiusOf(throat.id, 0, throat.size.min) - (SCALE * throat.size.min) / 2
  const contour = (() => { const i = cover.inside.findIndex((s) => s.feature === throat.id); const cone = cover.inside[i - 1]; return cone && cone.across[0] !== cone.across[1] ? cover.inside[i - 2]?.to ?? cover.from : cone?.to ?? cover.from })()

  /** A part as the shop made it. `skin` is how much thicker its outside is than the model says, and `long` how much longer it is, both as drawn. */
  const casing = (which: 'housing' | 'cover', made: Shown = {}, skin = 0, long = 0): Casing => {
    const body = which === 'housing' ? housing : cover
    const line = (steps: HousingBody['outside'], out: boolean): Turn[] => steps.flatMap(({ to, across, feature }, i): Turn[] => {
      const from = steps[i - 1]?.to ?? body.from
      const more = which === 'cover' && to > contour + 1e-9 && (out || from >= contour - 1e-9) ? wider : 0
      const own = feature === undefined ? undefined : made[feature]
      const off = own?.off && ([by * own.off[0], by * own.off[1]] as const)
      const end = (u: number, r: number): Turn => ({ u: places[which](u) + (long && u >= body.long ? long : 0), r: (feature === undefined ? (SCALE * r) / 2 + more + (out ? skin : 0) : feature === throat.id ? 0 : more) + (feature === undefined ? 0 : radiusOf(feature, r, own?.size ?? r)), ...(off && { off }) })
      return [end(from, across[0]), end(to, across[1])]
    })
    const { scroll } = body
    const winds: Winds | undefined = scroll && { low: places[which](scroll.low), inside: SCALE * scroll.inside + wider, size: [SCALE * scroll.size[0], SCALE * scroll.size[1]], wall: SCALE * scroll.wall + skin, out: 64 }
    return { outside: line(body.outside, true), inside: line(body.inside, false), scroll: winds }
  }

  /** Every length of the rotor, from left to right. A wheel that is made larger or smaller takes the end of its blades with it. */
  const lengths = (size = middle(wheel.size), skin = 0) => {
    let from = 0
    const own = radiusOf(wheel.id, 0, size)
    const more = own - (SCALE * middle(wheel.size)) / 2
    return fit.rotor.steps.map((s, i, all) => {
      const u: Vec2 = [places.rotor(from), places.rotor((from += s.long))]
      const [a, b] = (s.taper ?? [s.across, s.across]).map((d) => (SCALE * d) / 2) as [number, number]
      const beside = (other: (typeof all)[number] | undefined) => (s.blades && other?.feature === wheel.id ? more : 0)
      const r: Vec2 = s.feature === wheel.id ? [own, own] : [a + beside(all[i - 1]) + (s.feature ? 0 : skin), b + beside(all[i + 1]) + (s.feature ? 0 : skin)]
      return { u, r, blades: s.blades ?? false, feature: s.feature }
    })
  }
  return { by, places, casing, lengths, radiusOf, wider, seat, bore: (size: number) => radiusOf(bore.id, bore.size.min, size) }
}
export type TurboDrawn = ReturnType<typeof turboDrawn>
export type RotorLength = ReturnType<TurboDrawn['lengths']>[number]

/** The two wheels of the rotor and what is left of it: blades that touch each other, with the disc at their wide end. */
export function wheelsOf(lengths: readonly RotorLength[]): { hot: readonly RotorLength[]; cold: readonly RotorLength[]; shaft: readonly RotorLength[]; nut: readonly RotorLength[] } {
  const last = lengths.findLastIndex((l) => l.blades)
  const first = lengths.findLastIndex((l, i) => i < last && !l.blades)
  const end = lengths.findIndex((l) => !l.blades)
  return { hot: lengths.slice(0, end + 1), shaft: lengths.slice(end + 1, first), cold: lengths.slice(first, last + 1), nut: lengths.slice(last + 1) }
}

/** Where the air leaves the cover, as drawn: along the axis, how far in front of it, and how wide the pipe is. */
export const outletOf = ({ scroll }: Casing): { u: number; v: number; radius: number; up: number } | undefined => {
  const at = scroll && windAt(scroll, 1.5 * Math.PI)
  return at && { u: at.u, v: -at.r, radius: at.size + scroll.wall, up: scroll.out }
}
