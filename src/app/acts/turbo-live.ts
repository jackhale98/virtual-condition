import { checkDrawing, controlsOn, type CylinderPattern, firstSegment, gapAround, gapShares, type GapShares, measuredFrom, type Part, type Requirement, requireFeature, type SizeLimits, type Vec2, zoneDiameter } from '../../engine'
import { formatMm } from '../../drawing/format'
import { housingOf } from '../../parts/housings'
import { AXIS, SCALE, type Shown, type TurboDrawn, turboDrawn, type TurboFit } from '../../parts/turbo'
import { needleAt } from '../../stage/needle'
import { exampleShaft, LOOSE as WOBBLE } from '../../stage/shaft-example'
import type { Ring } from '../../stage/shaft-shape'
import type { OnePart } from '../../stage/turbo-film'
import { type TurboLook, wheelAt } from '../../stage/turbo-scenery'
import type { Chosen, Slider, TurboPlan } from './types'

/** The view of all three together, and those of what the player does not control. The others are named after the surfaces that the player does. */
export const [TOGETHER, REST] = ['turbo', 'rest'] as const

type Need = Extract<Requirement, { type: 'keeps-gap' }>
export const middleOf = ({ min, max }: SizeLimits) => (min + max) / 2
export const sizeKey = (id: string) => `${id} size`
export const offKey = (id: string) => `${id} off`
export const skinKey = (id: string) => `${id} skin`

/** Where a round surface of a housing has to be: how far its axis may be off at this size, from the axis that centers the part or from that of another surface. */
export type Place = { by: string | undefined; reach: (size: number) => number; modifier: 'M' | 'L' | undefined }

export function placeOf(part: Part, feature: string): Place | undefined {
  const frame = controlsOn(part, feature).find((c) => c.characteristic === 'position')
  if (!frame) return undefined
  const segment = firstSegment(frame)
  const from = measuredFrom(part, feature, segment)
  const own = requireFeature(part, feature, 'cylinders')
  return from && { by: from.by, reach: (size) => zoneDiameter(own, segment, size) / 2, modifier: segment.modifier }
}
/** The same for one of the player's, and nothing where the drawing does not say enough about it to be made. */
export const heldAt = (part: Part, feature: string): Place | undefined => (checkDrawing(part, { anySide: true }).length ? undefined : placeOf(part, feature))
/** The same for the wheel: how much an indicator may move, at one ring of it or over all of it. */
export function wobbleOf(part: Part, { wheel }: Pick<TurboFit, 'wheel'>): { moves: number; whole: boolean } | undefined {
  const { ring, whole, free } = exampleShaft(part, wheel.id, { size: wheel.size.max, off: 0, taper: 0 }).hold
  const moves = whole ?? ring
  return moves === undefined || free.length ? undefined : { moves, whole: whole !== undefined }
}

export type Three = { rotor: Part; housing: Part; cover: Part }
export function threeOf(parts: readonly Part[], { fit: { wheel, spigot, throat } }: Pick<TurboPlan, 'fit'>): Three {
  const has = (id: string) => { const found = parts.find((p) => p.features.some((f) => f.id === id)); if (!found) throw new Error(`There is no drawing with "${id}" on it`); return found }
  return { rotor: has(wheel.id), housing: has(spigot.id), cover: has(throat.id) }
}

/** How far the player's surface on a scrapped part is off what it is measured from, and how far their drawing lets it be at that size. In mm. */
export function scrapped(thrown: OnePart, plan: Pick<TurboPlan, 'fit'>, parts: readonly Part[]): { off: number; allowed: number } {
  const three = threeOf(parts, plan)
  if (thrown.part === 'rotor') return { off: Math.hypot(...thrown.offset), allowed: (wobbleOf(three.rotor, plan.fit)?.moves ?? 0) / 2 }
  const { id, size: limits } = thrown.part === 'housing' ? plan.fit.spigot : plan.fit.throat
  const [held, { off: [x, y] = [0, 0], size = limits.min } = {}] = [heldAt(three[thrown.part], id), thrown.made[id]]
  const [a, b] = (held?.by !== undefined && thrown.made[held.by]?.off) || [0, 0]
  return { off: Math.hypot(x - a, y - b), allowed: held?.reach(size) ?? 0 }
}

/** What each part may take of the gap, or nothing while one of them could be anywhere. */
export function sharesOf(need: Need, plan: TurboPlan, parts: readonly Part[]): GapShares | undefined {
  const { rotor, housing, cover } = threeOf(parts, plan)
  return wobbleOf(rotor, plan.fit) && heldAt(housing, plan.fit.spigot.id) && heldAt(cover, plan.fit.throat.id) ? gapShares(need, new Map(parts.map((p) => [p.id, p]))) : undefined
}
export const allOf = ({ size, play, wheel, links }: GapShares): number => size + play + wheel + links.reduce((sum, l) => sum + l.own + l.detour + l.fit, 0)

/** How high the axis of the cover is when that stands on the bench by itself. */
const STANDS = 84
const FACTORS = [100, 50, 25, 10, 5, 2, 1]
/** The largest factor that still draws this much, in mm, no larger than `room` on the stage. */
const factorFor = (much: number, room: number, most = 100) => FACTORS.find((k) => k <= most && k * SCALE * much <= room + 1e-9) ?? 1
/** How much larger errors are drawn in one view, chosen for the most that the drawings allow there. What nothing holds counts as it `usual`ly is. */
export function turboFactor(plan: TurboPlan, parts: readonly Part[], view: string, usual: readonly Part[]): number {
  const { fit } = plan
  if (view === REST) return 5
  const far = (which: 'housing' | 'cover') => {
    const [own, other] = [which === 'housing' ? fit.spigot : fit.throat, plan.others[which]]
    const place = heldAt(threeOf(parts, plan)[which], own.id) ?? heldAt(threeOf(usual, plan)[which], own.id)
    return Math.max(...[own.size.min, own.size.max].map((s) => place?.reach(s) ?? 0)) + (placeOf(threeOf(parts, plan)[which], other)?.reach(0) ?? 0)
  }
  const wobble = (wobbleOf(threeOf(parts, plan).rotor, fit) ?? wobbleOf(threeOf(usual, plan).rotor, fit))?.moves ?? WOBBLE
  if (view === fit.wheel.id) return factorFor(wobble, 7)
  if (view === TOGETHER) return factorFor(wobble / 2 + far('housing') + far('cover'), 13, 10)
  return factorFor(far(view === fit.spigot.id || view === plan.others.housing ? 'housing' : 'cover'), 8)
}

/** Every other round surface that has a rule of its own, with its limits. */
const roundsOf = ({ fit, others }: TurboPlan): { id: string; size: SizeLimits }[] =>
  [fit.wheel, fit.spigot, fit.throat, ...([['housing', others.housing], ['cover', others.cover]] as const).flatMap(([which, id]) => fit[which].rounds.filter((r: CylinderPattern) => r.id === id).map(({ size }) => ({ id, size })))]

/** The middle of all sizes, and everything part of the way off: the player's surfaces up, and what they could be measured from down. */
export function usualTurbo(plan: TurboPlan): Record<string, number> {
  const other = Object.values(plan.others)
  return { ...Object.fromEntries(roundsOf(plan).flatMap(({ id, size }) => [[sizeKey(id), middleOf(size)], [offKey(id), other.includes(id) ? -0.6 : 0.6]])), ...Object.fromEntries(['rotor', 'housing', 'cover'].map((k) => [skinKey(k), 0.6])) }
}
const read = (made: Chosen, key: string): number => { const v = made[key]; if (v === undefined) throw new Error(`Nobody said how "${key}" was made`); return v }

/** How far something that nothing holds is shown wandering, in mm on the stage. Only an illustration. */
const WANDER = 5
const wander = (phase: number, by: number, turn = 0): Vec2 => [(0.7 * WANDER * Math.sin(0.8 * phase + 1 + turn)) / by, (WANDER * Math.cos(0.65 * phase + turn)) / by]

/** One housing as it was made: where its own surface is, and the other one that it could be measured from. In mm. */
type MadeHousing = { made: Shown; own: Vec2; from: Vec2; other: Vec2; held: Place | undefined }
function madeHousing(part: Part, own: { id: string }, other: string, made: Chosen, phase: number, by: number): MadeHousing {
  const [size, held, beside] = [read(made, sizeKey(own.id)), heldAt(part, own.id), placeOf(part, other)]
  const else_: Vec2 = [0, read(made, offKey(other)) * (beside?.reach(read(made, sizeKey(other))) ?? 0)]
  const from: Vec2 = held?.by === other ? else_ : [0, 0]
  const at: Vec2 = held ? [0, from[1] + read(made, offKey(own.id)) * held.reach(size)] : wander(phase, by)
  return { made: { [own.id]: { size, off: at }, [other]: { size: read(made, sizeKey(other)), off: else_ } }, own: at, from, other: else_, held }
}

/** How the gap of these three is: how narrow and how wide it gets while the wheel turns, and where that is. All in mm. */
export type Gap = { narrow: number; wide: number; bad: boolean }
export type TurboLive = {
  look: TurboLook
  drawn: TurboDrawn
  /** Where the axis of the surface that the view is about is, and where it is measured from, as drawn. */
  seen: { axis: Vec2; from: Vec2; other: Vec2; zone: number | undefined; off: number; held: boolean }
  wheel: { at: Vec2; radius: number; ring?: Ring | undefined; moves: number }
  throat: { at: Vec2; radius: number; inner: number; outer: number }
  gap?: Gap | undefined
}

const times = (k: number, [x, y]: Vec2): Vec2 => [k * x, k * y]
const plus = ([a, b]: Vec2, [c, d]: Vec2): Vec2 => [a + c, b + d]

/** The three as the player set them, where the stage should draw them. */
export function readTurbo(parts: readonly Part[], plan: TurboPlan, made: Chosen, view: string, factor: number, time: number): TurboLive {
  // On a page of the handbook the wheel stands still at its worst, which is away from where the cover is off to.
  const phase = time + (plan.alone ? Math.PI : 0)
  const { fit, others } = plan
  const { rotor, housing, cover } = threeOf(parts, plan)
  const by = SCALE * factor
  const all = view === TOGETHER || view === REST
  const drawn = turboDrawn(fit, by, !all)

  const size = read(made, sizeKey(fit.wheel.id))
  const wobble = wobbleOf(rotor, fit)
  const example = exampleShaft(rotor, fit.wheel.id, { size, off: read(made, offKey(fit.wheel.id)), taper: 0 })
  const offset: Vec2 = wobble ? [0, example.movement / 2] : wander(phase, by, 2)
  const held = madeHousing(housing, fit.spigot, others.housing, made, phase, by)
  const around = madeHousing(cover, fit.throat, others.cover, made, phase + 2, by)

  // The cover has a little room on the spigot, and the shaft in its bearings. Both go the wrong way here, as they might.
  const rest = around.own[1] + held.own[1] - held.other[1]
  const way = rest < 0 ? -1 : 1
  const fits: Vec2 = [0, (way * (middleOf(fit.register.size) - read(made, sizeKey(fit.spigot.id)))) / 2]
  const [spigot, throat] = [read(made, sizeKey(fit.spigot.id)), read(made, sizeKey(fit.throat.id))]
  const [narrow, wide] = gapAround({ size, offset }, [0, (-way * fit.play) / 2], [
    { shift: [0, 0], carries: [held.own[0] - held.other[0], held.own[1] - held.other[1]], carried: spigot }, { shift: fits, carries: around.own, carried: throat },
  ])
  const known = wobble !== undefined && held.held !== undefined && around.held !== undefined
  const bad = narrow < fit.gap.from - 1e-6 || wide > fit.gap.to + 1e-6

  const skin = (which: 'rotor' | 'housing' | 'cover') => (view === REST ? (read(made, skinKey(which)) * fit[which].general * by) / 2 : 0)
  const shaft = all ? plus(times(by, held.other), times((by * fit.play) / 2, [Math.sin(2.3 * phase), -way * Math.cos(2.3 * phase)])) : [0, 0] as Vec2
  const covers = all ? times(by, plus(held.own, fits)) : [0, 0] as Vec2
  const turns = wheelAt(times(by, offset), phase)
  const wheel = { at: plus(shaft, turns), radius: drawn.radiusOf(fit.wheel.id, 0, size), moves: example.movement }
  const middle = plus(covers, times(by, around.own))
  const open = drawn.radiusOf(fit.throat.id, throat, throat)
  const opening = { at: middle, radius: open, inner: open - by * fit.gap.to, outer: open - by * fit.gap.from }

  const isHousing = view === fit.spigot.id || view === others.housing
  const about = isHousing ? held : around
  const [mine, other] = isHousing ? [fit.spigot.id, others.housing] : [fit.throat.id, others.cover]
  /** What this view is about: the player's surface, or what they could measure it from. */
  const own = view !== other
  const place = own ? about.held : placeOf(isHousing ? housing : cover, other)
  const zone = place && by * place.reach(read(made, sizeKey(own ? mine : other)))
  const seen = { axis: times(by, own ? about.own : about.other), from: own ? times(by, about.from) : [0, 0] as Vec2, other: times(by, about.other), zone, held: place !== undefined, off: Math.abs(own ? about.own[1] - about.from[1] : about.other[1]) }
  const spans = spansOf(fit, drawn)

  const still = { moved: { aside: 0, lift: 0, tip: 0 }, crate: { aside: -1 }, by, apart: !all, bearings: false, zones: [], axes: [] }
  const rotorNow = { at: shaft, turn: phase, size, offset: times(by, offset), hot: 0, cold: 0, skin: skin('rotor') }
  const base = { drawn, seen, wheel, throat: opening, ...(known && { gap: { narrow, wide, bad } }) }
  if (view === fit.wheel.id) {
    const axis = 58
    const ring = wobble && { inner: drawn.radiusOf(fit.wheel.id, 0, size - wobble.moves), outer: drawn.radiusOf(fit.wheel.id, 0, size + wobble.moves), center: [0, 0] as Vec2 }
    const [a, b] = spans.wheel
    const u = a + (b - a) * 0.32
    const top = wheel.at[1] + Math.sqrt(Math.max(0, wheel.radius ** 2 - wheel.at[0] ** 2))
    const low = drawn.radiusOf(fit.wheel.id, 0, size - (wobble?.moves ?? WOBBLE))
    return {
      ...base, wheel: { ...wheel, ring: ring && { u, ...ring } },
      look: {
        ...still, axis, bearings: true, cut: 'whole', view: 0, shows: 'rotor', rotor: rotorNow,
        probe: { at: { u, tip: top, lift: 0, aside: 0, needle: needleAt((top - low) / by, wobble?.moves ?? WOBBLE), allowed: wobble !== undefined }, body: drawn.radiusOf(fit.wheel.id, 0, fit.wheel.size.max) },
        ...(ring && { rings: { joined: wobble.whole, rings: (wobble.whole ? [a, b] : [a + 1.2, (a + b) / 2 + 2, b - 1.2]).map((x) => ({ u: x, ...ring })) } }),
      },
    }
  }
  const band = { ...opening, u: spans.gap, tips: [wheel.at[1] - wheel.radius, wheel.at[1] + wheel.radius] as const, clash: bad && known ? 1 : 0 }
  if (plan.alone) {
    const from = shift(0, spans.cover)
    return { ...base, look: { ...still, axis: STANDS, cut: 'section', view: 1, shows: 'part', rotor: { ...rotorNow, single: true, cold: from }, cover: { at: covers, made: around.made, from }, band: { ...band, u: [spans.gap[0] + from, spans.gap[1] + from] } } }
  }
  if (all) return {
    ...base,
    look: {
      ...still, axis: AXIS, cut: 'section', view: 1, shows: 'turbo', rotor: rotorNow, machine: { aside: 0, start: 1, run: 0, fate: 'works' },
      housing: { at: [0, 0], made: held.made, from: 0, skin: skin('housing') }, cover: { at: covers, made: around.made, from: 0, skin: skin('cover') },
      ...(view === TOGETHER && { band }),
    },
  }
  // By itself, cut open. Its zone goes on past it, or it would be hard to see.
  const [from, to] = isHousing ? spans.housing : spans.cover
  const [a, b] = own ? (isHousing ? spans.spigot : spans.throat) : isHousing ? spans.bore : spans.inlet
  return {
    ...base,
    look: {
      ...still, cut: 'open', view: 0.45, shows: 'part', axis: isHousing ? AXIS : STANDS, ...(isHousing ? { housing: { at: [0, 0] as const, made: held.made, from: 0 }, machine: { aside: 0, start: 1, run: 0, fate: 'works' as const, bare: true } } : { cover: { at: [0, 0] as const, made: around.made, from: shift(0, spans.cover) } }),
      zones: zone === undefined ? [] : [{ at: seen.from, radius: zone, u: isHousing ? [a, own ? to + 26 : b] : [shift(a, spans.cover), own ? shift(to, spans.cover) + 20 : shift(b, spans.cover)] }],
      axes: [{ at: seen.axis, u: isHousing ? [a - 4, to + 34] : [shift(a, spans.cover) - 4, shift(to, spans.cover) + 28] }, ...(own && about.held?.by === other ? [{ at: seen.other, u: isHousing ? [from - 16, to + 14] as const : [shift(from, spans.cover) - 16, shift(to, spans.cover) + 14] as const }] : [])],
    },
  }
}
/** By itself the cover stands in the middle of the bench. */
export const shift = (u: number, [from, to]: Vec2) => u - (from + to) / 2

/** From where to where each surface is along the axis, as drawn, and the two housings themselves. */
export function spansOf(fit: TurboFit, { places, lengths }: TurboDrawn) {
  const of = (which: 'housing' | 'cover', id: string): Vec2 => {
    const body = fit[which]
    const list = [body.outside, body.inside].find((l) => l.some((s) => s.feature === id)) ?? []
    const i = list.findIndex((s) => s.feature === id)
    return [places[which](list[i - 1]?.to ?? body.from), places[which](list[i]?.to ?? 0)]
  }
  const whole = (which: 'housing' | 'cover'): Vec2 => [places[which](fit[which].from), places[which](fit[which].outside.at(-1)?.to ?? 0)]
  const other = (which: 'housing' | 'cover') => fit[which].rounds.map((r) => r.id).filter((id) => ![fit.spigot.id, fit.register.id, fit.throat.id].includes(id))
  const wheel = lengths().find((l) => l.feature === fit.wheel.id)?.u ?? [0, 0]
  const throat = of('cover', fit.throat.id)
  const inlet = other('cover')[0]
  return { wheel, spigot: of('housing', fit.spigot.id), bore: of('housing', fit.bore.id), register: of('cover', fit.register.id), throat, inlet: inlet ? of('cover', inlet) : throat, housing: whole('housing'), cover: whole('cover'), gap: [Math.max(wheel[0], throat[0]), Math.min(wheel[1], throat[1])] as Vec2 }
}

export type TurboNames = { rotor: string; housing: string; cover: string; wheel: string; spigot: string; throat: string; bore: string; inlet: string }

/** The as-made rules for one view. What has the same name is the same part in all of them. */
export function turboSliders(parts: readonly Part[], plan: TurboPlan, view: string, made: Chosen, names: TurboNames, small: boolean): Slider[] {
  const { fit, others } = plan
  const { rotor, housing, cover } = threeOf(parts, plan)
  const sizes = roundsOf(plan)
  const most = small ? 'most' : 'most allowed'
  const none = 'Nothing on the drawing limits this'
  const size = (id: string, label: string): Slider => {
    const { min, max } = sizes.find((s) => s.id === id)?.size ?? { min: 0, max: 1 }
    const [value, step] = [read(made, sizeKey(id)), Number(((max - min) / 20).toFixed(4))]
    return { key: sizeKey(id), label, value, min, max, step, spoken: `${formatMm(value)} millimetres`, readout: `⌀${formatMm(value)}` }
  }
  const off = (id: string, label: string, reach: number | undefined): Slider => {
    const value = read(made, offKey(id))
    const by = Math.abs(value) * (reach ?? 0)
    const now = reach === undefined ? 'no limit' : by < 5e-4 ? 'true' : `${by.toFixed(3)} ${value > 0 ? 'up' : 'down'}`
    return { key: offKey(id), label, value, min: -1, max: 1, step: 0.02, ends: ['down', 'up'], spoken: reach === undefined ? none : `${formatMm(by)} millimetres ${value > 0 ? 'up' : 'down'}`, readout: now }
  }
  const wobble = (label: string): Slider => {
    const [value, held] = [read(made, offKey(fit.wheel.id)), wobbleOf(rotor, fit)]
    const moves = Math.abs(value) * (held?.moves ?? 0)
    return { key: offKey(fit.wheel.id), label, value, min: 0, max: 1, step: 0.02, ends: ['true', held ? most : 'no limit'], spoken: held ? `moves ${formatMm(moves)} millimetres` : none, readout: held ? moves.toFixed(3) : 'no limit' }
  }
  const reach = (part: Part, id: string, held = heldAt(part, id)) => held?.reach(read(made, sizeKey(id)))
  switch (view) {
    case fit.wheel.id: return [size(fit.wheel.id, 'Size'), wobble('Wobble')]
    case fit.spigot.id: return [size(fit.spigot.id, 'Size'), off(fit.spigot.id, 'Off its axis', reach(housing, fit.spigot.id)), off(others.housing, small ? names.bore : `${names.bore} ${plan.letters.housing.other}`, reach(housing, others.housing, placeOf(housing, others.housing)))]
    case fit.throat.id: return [size(fit.throat.id, 'Size'), off(fit.throat.id, 'Off its axis', reach(cover, fit.throat.id)), off(others.cover, small ? names.inlet : `${names.inlet} ${plan.letters.cover.other}`, reach(cover, others.cover, placeOf(cover, others.cover)))]
    case others.housing: return [size(others.housing, 'Size'), off(others.housing, 'Off its axis', reach(housing, others.housing, placeOf(housing, others.housing)))]
    case others.cover: return [size(others.cover, 'Size'), off(others.cover, 'Off its axis', reach(cover, others.cover, placeOf(cover, others.cover)))]
    case REST: return (['rotor', 'housing', 'cover'] as const).map((which): Slider => {
      const value = read(made, skinKey(which))
      const by = (value * fit[which].general) / 2
      const now = Math.abs(by) < 5e-4 ? 'as drawn' : `${Math.abs(by).toFixed(2)} ${by > 0 ? 'out' : 'in'}`
      return { key: skinKey(which), label: which === 'rotor' ? names.rotor : which === 'housing' ? names.housing : names.cover, value, min: -1, max: 1, step: 0.02, ends: ['thinnest', 'thickest'], spoken: now, readout: now }
    })
    default: {
      // What a zone is not measured from is off as well, and only then does that matter here.
      const [held, around] = [heldAt(housing, fit.spigot.id), heldAt(cover, fit.throat.id)]
      return [
        wobble(names.wheel), off(fit.spigot.id, names.spigot, reach(housing, fit.spigot.id)),
        ...(held && held.by !== others.housing ? [off(others.housing, names.bore, reach(housing, others.housing, placeOf(housing, others.housing)))] : []),
        off(fit.throat.id, names.throat, reach(cover, fit.throat.id)),
        ...(around?.by === others.cover ? [off(others.cover, names.inlet, reach(cover, others.cover, placeOf(cover, others.cover)))] : []),
      ]
    }
  }
}

/** The bench plan for these three drawings. */
export function turboPlan(fit: TurboFit, parts: readonly Part[], machine?: TurboPlan['machine']): TurboPlan {
  const { rotor, housing, cover } = threeOf(parts, { fit })
  const letters = (part: Part, middle: string): { letters: TurboPlan['letters']['housing']; other: string } => {
    const of = (feature: string) => part.datumFeatures.find((d) => d.feature === feature)?.letter ?? ''
    const other = (housingOf(part)?.rounds ?? []).find((r) => of(r.id) !== '' && r.id !== middle && ![fit.spigot.id, fit.throat.id].includes(r.id))
    if (!other) throw new Error(`Nothing but "${middle}" on ${part.id} could be measured from`)
    return { letters: { face: of('face'), middle: of(middle), other: of(other.id) }, other: other.id }
  }
  const center = housing.datumFeatures.find((d) => d.letter === housing.seating[1])?.feature ?? ''
  const [held, around] = [letters(housing, center), letters(cover, fit.register.id)]
  const [left = '', right = ''] = rotor.datumFeatures.map((d) => d.letter)
  return { fit, machine, letters: { journals: [left, right], housing: held.letters, cover: around.letters }, others: { housing: held.other, cover: around.other } }
}
