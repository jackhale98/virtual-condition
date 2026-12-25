import { zoneDiameter } from '../bounds/bounds'
import { findFeature, onlySegment, requireFeature } from '../model/lookup'
import { measuredFrom } from '../model/measured'
import type { Carrier, CylinderPattern, CylinderState, FeatureState, Made, Part, Requirement, Section, TurnedSurface, Vec2 } from '../model/types'
import { pushed } from './bore'
import { type MadeParts, partIn } from './chain'
import { EPSILON } from './conform'
import { axisControls, turnedFrames } from './inspect'
import { inspectTurned, type TurnedFrame } from './turned'

/*
 * A wheel turns inside a chain of parts that center each other, and a gap has to stay open all the way around it. It is
 * judged in one plane, across the axis at the wheel, with every axis square to that. The shaft can lie anywhere in its
 * bearings, and every part can be put on any way round, so whatever is off adds up as if all of it pointed one way.
 */

type Need = Extract<Requirement, { type: 'keeps-gap' }>
type Round = { feature: CylinderPattern; /** Nothing where all of the part is measured from it. */ place?: ReturnType<typeof onlySegment> }
/**
 * One of the parts around the wheel. `to` is measured from `by`, or from the axis that the part is centered by where there
 * is none. `detour` is what then lies between that and `from`: whatever is off there comes on top.
 */
type Link = { carrier: Carrier; part: Part; from: Round; to: Round & { place: NonNullable<Round['place']> }; by?: Round; detour: readonly Round[] }
export type Around = { wheel: TurnedSurface; frames: readonly TurnedFrame[]; play: number; links: readonly Link[]; from: number; to: number }

/** What one part takes of the gap, on radius. `own` is for the feature that it carries, `detour` for what that is measured from, and `fit` for the room it has on the part before it. */
export type CarrierShare = Carrier & { own: number; detour: number; fit: number }
/** `middle` is the gap when nothing is off, `size` what the limits of the wheel and of the throat take of it, and the rest is what every part takes. */
export type GapShares = { middle: number; size: number; play: number; wheel: number; links: readonly CarrierShare[] }

/**
 * One part as it was made and put on: the actual size of what it is centered by, how far its axis is off that of the part
 * before it, and how far what it carries is off its own axis. All of these are put the same way round.
 */
export type PutOn = { part: string; made: Made; size: number; shift: Vec2; carries: Vec2; carried: number }
/** `narrow` and `wide` are what the gap gets to while the wheel turns, and `play` is where the axis of its shaft is in the bearings. */
export type WorstGap = { margin: number; why: 'tight' | 'loose'; narrow: number; wide: number; from: number; to: number; play: Vec2; wheel: Section; links: readonly PutOn[] }

/** Reads what the drawings say about the wheel and everything around it. */
export function readAround({ turns, through, from, to }: Need, part: (id: string) => Part): Around {
  const rotor = part(turns.part)
  const links = through.map((carrier) => readLink(carrier, part(carrier.part)))
  links.slice(1).forEach((link, i) => {
    const before = links[i] as Link
    const [shaft, hole] = before.to.feature.material === 'external' ? [before.to.feature, link.from.feature] : [link.from.feature, before.to.feature]
    if (shaft.material !== 'external' || hole.material !== 'internal' || shaft.size.max > hole.size.min) throw new Error(`"${shaft.id}" never goes into "${hole.id}" for certain, so neither of them centers the other`)
  })
  const last = links.at(-1)
  const wheel = requireFeature(rotor, turns.feature, 'turned')
  if (last?.to.feature.material !== 'internal' || last.to.feature.size.min <= wheel.size.max) throw new Error('The last of the parts has to be around the wheel, and wider than it')
  return { wheel, frames: turnedFrames(rotor, turns.feature), play: turns.play, links, from, to }
}

function readLink(carrier: Carrier, part: Part): Link {
  const [from, to] = [carrier.from, carrier.to].map((id) => requireFeature(part, id, 'cylinders')) as [CylinderPattern, CylinderPattern]
  if (from.id === to.id) throw new Error(`"${from.id}" cannot be centered by itself, or measured to itself`)
  if (from.centers.length !== 1 || from.centers.join() !== to.centers.join()) throw new Error(`"${to.id}" is not on the axis of "${from.id}"`)
  const middle = part.seating.map((l) => findFeature(part, part.datumFeatures.find((d) => d.letter === l)?.feature ?? '')).find((f) => f?.kind === 'cylinders')
  /** What is measured from the axis that centers the part, unless it is that itself. */
  const round = (feature: CylinderPattern): Round => (feature.id === middle?.id ? { feature } : { feature, place: onlySegment(part, feature.id, 'position') })
  const place = onlySegment(part, to.id, 'position')
  const measured = measuredFrom(part, to.id, place)
  if (!measured) throw new Error(`"${to.id}" on ${part.id} cannot be measured this way yet`)
  const start = round(from)
  const by = measured.by === undefined ? undefined : round(requireFeature(part, measured.by, 'cylinders'))
  const direct = (by?.feature.id ?? middle?.id) === from.id
  return { carrier, part, from: start, to: { feature: to, place }, ...(by && { by }), detour: direct ? [] : [start, ...(by ? [by] : [])].filter((r) => r.place) }
}

// ---- the formula ----

const zone = ({ feature, place }: Round, size: number) => (place ? zoneDiameter(feature, place, size) / 2 : 0)
const ends = ({ feature: { size: { min, max } } }: Round) => [min, max]
/** How much a hole that something goes into, or what goes into it, adds to the room between the two at this size. */
const room = ({ feature }: Round, size: number) => (feature.material === 'internal' ? size : -size) / 2
const most = (round: Round, of: (size: number) => number) => Math.max(...ends(round).map(of))
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)

const wobble = (frames: readonly TurnedFrame[]) => Math.min(...frames.flatMap((f) => (f.kind === 'cylindricity' ? [] : [f.value]))) / 2

/** What takes away from the gap where it is narrowest, and what adds to it where it is widest. Whatever is off does both. */
type Terms = { tight: number; loose: number }

function wheelTerms({ wheel, frames }: Around): Terms {
  return { tight: wheel.size.max / 2 + wobble(frames), loose: wobble(frames) - wheel.size.min / 2 }
}
/** What centers a part, where another part goes into it or around it. The first of them has the bearings in it, and their room is given. */
const fitOf = (link: Link, first: boolean) => (first ? 0 : most(link.from, (size) => room(link.from, size)))
function linkTerms(link: Link, last: boolean): Terms {
  const { to, detour } = link
  const off = sum(detour.map((d) => most(d, (size) => zone(d, size))))
  if (last) return { tight: off + most(to, (s) => zone(to, s) - s / 2), loose: off + most(to, (s) => zone(to, s) + s / 2) }
  const both = off + most(to, (s) => zone(to, s) + room(to, s))
  return { tight: both, loose: both }
}

const marginOf = ({ from, to }: Around, terms: readonly Terms[]) => Math.min(-sum(terms.map((t) => t.tight)) - from, to - sum(terms.map((t) => t.loose)))
const always = (both: number): Terms => ({ tight: both, loose: both })

export function gapClosedForm(around: Around): number {
  const { links, play } = around
  return marginOf(around, [wheelTerms(around), always(play / 2), ...links.flatMap((link, i) => [always(fitOf(link, i === 0)), linkTerms(link, i === links.length - 1)])])
}

/** What each part may take of the gap by these drawings, for the live view. */
export function gapShares(need: Need, parts: ReadonlyMap<string, Part>): GapShares {
  const around = readAround(need, partIn(parts))
  const { wheel, frames, play, links } = around
  const last = links.at(-1) as Link
  const half = ({ min, max }: { min: number; max: number }) => [(max + min) / 4, (max - min) / 4] as const
  const [[throat, by], [blades, also]] = [half(last.to.feature.size), half(wheel.size)]
  return {
    middle: throat - blades, size: by + also, play: play / 2, wheel: wobble(frames),
    links: links.map((link, i) => {
      const before = links[i - 1]
      return {
        ...link.carrier, own: most(link.to, (s) => zone(link.to, s)), detour: sum(link.detour.map((d) => most(d, (s) => zone(d, s)))),
        fit: before ? fitOf(link, false) + most(before.to, (s) => room(before.to, s)) : 0,
      }
    }),
  }
}

// ---- made parts, put together ----

const plus = ([a, b]: Vec2, [c, d]: Vec2): Vec2 => [a + c, b + d]
const minus = ([a, b]: Vec2, [c, d]: Vec2): Vec2 => [a - c, b - d]

/** How narrow and how wide the gap around a wheel gets, all the way round, while it turns. `middle` is how far that of the opening is from the axis the wheel turns about. */
const gapAt = (wheel: Section, middle: Vec2, opening: number): readonly [number, number] => {
  // The axis stays where it is, and the wheel itself goes around that.
  const [off, turns, open] = [Math.hypot(...middle), Math.hypot(...wheel.offset), (opening - wheel.size) / 2]
  return [open - off - turns, open + off + turns]
}
type Placed = Pick<PutOn, 'shift' | 'carries' | 'carried'>
const reach = (links: readonly Placed[]) => links.reduce<Vec2>((at, l) => plus(at, plus(l.shift, l.carries)), [0, 0])
export const gapAround = (wheel: Section, play: Vec2, links: readonly Placed[]): readonly [number, number] => gapAt(wheel, minus(reach(links), play), links.at(-1)?.carried ?? 0)

/** Inspection lets a little pass for rounding, and with this many frames that would add up. Here it lets next to nothing pass. */
const EXACT = 1e-9
const WAYS = Array.from({ length: 8 }, (_, i) => (i / 8) * 2 * Math.PI)

type MadeRound = { state: CylinderState; at: Vec2 }
/** A round feature as made, pushed as far each way as inspection lets it go from where its zone starts. */
function made(round: Round, part: Part, others: Readonly<Record<string, CylinderState>> = {}, start: Vec2 = [0, 0]): MadeRound[] {
  if (!round.place) return ends(round).map((size) => ({ state: { size, ends: [[0, 0], [0, 0]] }, at: [0, 0] }))
  const frames = axisControls(part, round.feature.id, others)
  return ends(round).flatMap((size) => WAYS.map((way): MadeRound => {
    const at = pushed({ feature: round.feature, frames }, size, way, EXACT, start)
    return { state: { size, ends: [at, at] }, at }
  }))
}

/** A puzzle is judged thousands of times, and mostly with the same drawings of all parts but one. What was made of a drawing is kept, as long as every word on it is the same. */
function kept<K, T>(key: (of: K) => unknown, make: (of: K) => T): (of: K) => T {
  const all = new Map<string, T>()
  return (of) => {
    const name = JSON.stringify(key(of))
    const found = all.get(name) ?? make(of)
    if (all.size > 300) all.clear()
    all.set(name, found)
    return found
  }
}

/** One part made in every way that could be the worst: all that has a place on it is pushed to the edge of its zone. */
/** All that counts of a part. An axis is only pushed aside here and never leans, so a frame that says how far it may lean stops nothing. */
const counts = ({ carrier, part }: Link) => [carrier, { ...part, controls: part.controls.filter((c) => c.characteristic !== 'perpendicularity') }]
const candidates = kept(counts, ({ carrier, part, from, to, by }: Link): readonly Omit<PutOn, 'shift'>[] => {
  const starts = by && by.feature.id !== from.feature.id ? made(by, part) : [undefined]
  const centers = made(from, part)
  return starts.flatMap((start) => centers.flatMap((center): Omit<PutOn, 'shift'>[] => {
    const datum = start ?? (by ? center : undefined)
    const others = { ...(start && by && { [by.feature.id]: start.state }), ...(from.place && { [from.feature.id]: center.state }) }
    return made(to, part, others, datum?.at).map(({ state, at }) => ({
      part: carrier.part, size: center.state.size, carries: minus(at, center.at), carried: state.size,
      made: { [to.feature.id]: { kind: 'cylinders', cylinders: [state], ...(Object.keys(others).length && { others }) } },
    }))
  }))
})

/** A wheel as large and as small as it may be, as far off its axis as inspection lets it go. */
const wheels = kept(({ wheel, frames }: Around) => [wheel, frames], ({ wheel, frames }: Around): readonly Section[] =>
  [wheel.size.max, wheel.size.min].map((size) => {
    let [good, bad] = [0, 1]
    const passes = (off: number) => { const section: Section = { size, offset: [off, 0] }; return inspectTurned(wheel, frames, [section, section], EXACT) }
    while (passes(bad)) bad *= 2
    for (let i = 0; i < 40; i++) {
      const half = (good + bad) / 2
      if (passes(half)) good = half
      else bad = half
    }
    return { size, offset: [good, 0] }
  }))

/** Puts together the turbine, the pump or whatever it is with the narrowest gap, and the one with the widest, and keeps the worse of the two. */
export const searchGap = kept(({ links, ...around }: Around) => [around, links.map(counts)], (around: Around): WorstGap => {
  const { play, links, from, to } = around
  const [rotors, parts, ways] = [wheels(around), links.map(candidates), WAYS.map((way): Vec2 => [Math.cos(way), Math.sin(way)])]
  const build = (tight: boolean): WorstGap => {
    /** How bad it is: the narrower or the wider, the higher. */
    const worse = (wheel: Section, off: Vec2, list: readonly PutOn[]) => { const [narrow, wide] = gapAround(wheel, off, list); return tight ? -narrow : wide }
    const pick = <T>(all: readonly T[], of: (one: T) => number): T => all.reduce<{ one: T; much: number } | undefined>((best, one) => { const much = of(one); return best && much <= best.much + 1e-12 ? best : { one, much } }, undefined)?.one as T
    /** Where a part ends up on the one before it: as far to one side as there is room. */
    const puts = (one: Omit<PutOn, 'shift'>, before: PutOn | undefined, way: Vec2): PutOn => {
      const slack = before ? Math.abs(one.size - before.carried) / 2 : 0
      return { ...one, shift: [way[0] * slack, way[1] * slack] }
    }
    const first = parts.map((p) => ({ ...(p[0] as Omit<PutOn, 'shift'>), carries: [0, 0] as Vec2, shift: [0, 0] as Vec2 }))
    let [wheel, off, list] = [rotors[0] as Section, [0, 0] as Vec2, first]
    // One choice after the other, each the worst with what is there already, until none of them gets any worse.
    for (let before = -Infinity, now = worse(wheel, off, list); now > before + 1e-12; before = now, now = worse(wheel, off, list)) {
      wheel = pick(rotors, (one) => worse(one, off, list))
      off = pick(ways.map((w): Vec2 => [(w[0] * play) / 2, (w[1] * play) / 2]), (one) => worse(wheel, one, list))
      list = parts.reduce<PutOn[]>((all, options, i) => {
        const next = all[i + 1]
        // The part after this one sits on it, so how far that can move over changes with the size of this one.
        const after = (one: PutOn): PutOn[] => (next ? [puts(next, one, unit(next.shift, one.carries))] : [])
        // All that stays as it is while this part is chosen.
        const [rest, opening] = [minus(reach([...all.slice(0, i), ...all.slice(i + 2)]), off), next && all.at(-1)?.carried]
        // The first part sits on nothing, so it has only one way to be put on.
        const choice = pick(options.flatMap((o) => (i ? ways : ways.slice(0, 1)).map((w) => puts(o, all[i - 1], w))), (one) => {
          const [narrow, wide] = gapAt(wheel, plus(rest, reach([one, ...after(one)])), opening ?? one.carried)
          return tight ? -narrow : wide
        })
        return [...all.slice(0, i), choice, ...after(choice), ...all.slice(i + 2)]
      }, list)
    }
    const [narrow, wide] = gapAround(wheel, off, list)
    return { margin: tight ? narrow - from : to - wide, why: tight ? 'tight' : 'loose', narrow, wide, from, to, play: off, wheel, links: list }
  }
  const [tight, loose] = [build(true), build(false)]
  return loose.margin < tight.margin - 1e-9 ? loose : tight
})

/** The way that this points, or the other one points where this is nothing. */
const unit = (a: Vec2, b: Vec2): Vec2 => { const long = (v: Vec2) => Math.hypot(...v); const v = long(a) > 1e-12 ? a : long(b) > 1e-12 ? b : [1, 0] as Vec2; return [v[0] / long(v), v[1] / long(v)] }

/** Whether one set of the player's parts keeps the gap, however they are put together and whatever legal parts of somebody else's are in there with them. */
export function gapWorks(around: Around): (made: MadeParts) => boolean {
  const { wheel, play, links } = around
  const wrong = (state: FeatureState | undefined, id: string): never => { throw new Error(state ? `A gap cannot be judged on a ${state.kind} feature` : `Nobody said how "${id}" was made`) }
  const held = (id: string, state: FeatureState | undefined): CylinderState => (state?.kind === 'cylinders' && state.cylinders[0] ? state.cylinders[0] : wrong(state, id))
  return (parts) => {
    const spins = parts[wheel.id]?.[0]
    const turning: Terms = !spins ? wheelTerms(around) : spins.kind !== 'turned' ? wrong(spins, wheel.id) : {
      tight: Math.max(...spins.sections.map(({ size, offset }) => size / 2 + Math.hypot(...offset))), loose: Math.max(...spins.sections.map(({ size, offset }) => Math.hypot(...offset) - size / 2)),
    }
    const terms = links.flatMap((link, i): Terms[] => {
      const { from, to } = link
      const last = i === links.length - 1
      const fit = always(fitOf(link, i === 0))
      const state = parts[to.feature.id]?.[0]
      if (!state) return [fit, linkTerms(link, last)]
      const own = held(to.feature.id, state)
      const start = from.place && (state.kind === 'cylinders' ? state.others?.[from.feature.id] : undefined)
      if (from.place && !start) return wrong(undefined, from.feature.id)
      const off = Math.max(...([0, 1] as const).map((k) => Math.hypot(...minus(own.ends[k], start?.ends[k] ?? [0, 0]))))
      return [fit, last ? { tight: off - own.size / 2, loose: off + own.size / 2 } : always(off + room(to, own.size))]
    })
    return marginOf(around, [turning, always(play / 2), ...terms]) >= -EPSILON
  }
}
