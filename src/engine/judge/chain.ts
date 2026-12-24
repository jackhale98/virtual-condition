import { zoneDiameter } from '../bounds/bounds'
import { profileZone } from '../bounds/profile'
import { onlySegment, requireFeature } from '../model/lookup'
import { behindOf } from '../model/sides'
import type { ChainLink, CylinderPattern, CylinderState, FeatureState, Made, Part, PlanarFace, Segment, Slab, SlabState, Vec2 } from '../model/types'
import { type LocatedBore, positionOf, pushed } from './bore'
import { EPSILON } from './conform'
import { inspectEdge } from './edge'
import { axisControls, slabFrames } from './inspect'
import { heldBetween, legalPlates, type SlabFrame } from './slab'

/*
 * Parts in a row between two places. What each of them may be off by adds up, once for every part there is, and what is
 * left over in the end still has to be right.
 */

/** The holes of a link, the side it is measured to, and the side behind that, where its frame starts there. */
type Placed = { kind: 'placed'; from: LocatedBore; to: LocatedBore | PlanarFace; basic: number; /** Along the row, away from the first hole. */ way: Vec2; behind?: { id: string; frame: Segment } | undefined }
type Across = { kind: 'across'; slab: Slab; frames: SlabFrame[] }
type Link = { link: ChainLink } & (Placed | Across)
export type Chain = { links: readonly Link[]; from: number; to: number }

/** What one part takes, or gives: how much by its drawing, and at least and at most. `behind` is how much either way is there only because it is measured from the side behind. */
export type RoomShare = { link: ChainLink; basic: number; least: number; most: number; behind?: number }

/** `made` is one part of this link, by its features, and `length` is how much of the row that one takes or gives. */
export type MadeLink = { link: ChainLink; made: Made; length: number }
/** `room` is what is left over in the end. Less than nothing means that they overlap by that much. */
export type WorstRoom = { margin: number; why: 'tight' | 'loose'; room: number; from: number; to: number; links: readonly MadeLink[] }

const isSide = (to: Placed['to']): to is PlanarFace => 'kind' in to

/** Reads what the drawings say about every link of the row. */
export function readChain(links: readonly ChainLink[], part: (id: string) => Part, { from, to }: { from: number; to: number }): Chain {
  return { from, to, links: links.map((link): Link => {
    const own = part(link.part)
    if ('across' in link) return { link, kind: 'across', slab: requireFeature(own, link.across, 'slab'), frames: slabFrames(own, link.across) }
    const hole = (id: string): LocatedBore => ({ feature: requireFeature(own, id, 'cylinders'), frames: axisControls(own, id) })
    const [first, end] = [hole(link.from), own.features.find((f) => f.id === link.to)]
    const at = centerOf(first.feature)
    if (end?.kind === 'cylinders') {
      const [x, y] = centerOf(end)
      const [dx, dy] = [x - at[0], y - at[1]]
      const basic = Math.hypot(dx, dy)
      return { link, kind: 'placed', from: first, to: hole(link.to), basic, way: [dx / basic, dy / basic] }
    }
    if (end?.kind !== 'plane' || end.normal === 'z' || !own.seating.some((l) => own.datumFeatures.some((d) => d.letter === l && d.feature === end.id))) throw new Error(`"${link.to}" is not a hole of the ${own.id}, or a side that it seats against`)
    // The two sides that a part seats against are where its coordinates start.
    const id = behindOf(own, onlySegment(own, link.from, 'position').datums.map((d) => d.letter))
    const across = id !== undefined && requireFeature(own, id, 'plane').normal === end.normal
    return {
      link, kind: 'placed', from: first, to: end, basic: end.normal === 'y' ? at[1] : at[0], way: end.normal === 'y' ? [0, -1] : [-1, 0],
      ...(across && { behind: { id, frame: onlySegment(own, id, 'profile-of-a-surface') } }),
    }
  }) }
}

const centerOf = ({ id, centers: [center, ...more] }: CylinderPattern): Vec2 => {
  if (!center || more.length) throw new Error(`"${id}" has to be one hole, for a row to be measured from it`)
  return center
}

// ---- the formula ----

const reach = (bore: LocatedBore) => Math.max(...[bore.feature.size.min, bore.feature.size.max].map((s) => zoneDiameter(bore.feature, positionOf(bore), s))) / 2

/** What each link takes or gives, for one of its parts. */
export function sharesOf({ links }: Pick<Chain, 'links'>): RoomShare[] {
  return links.map((read): RoomShare => {
    const { link } = read
    if (read.kind === 'across') {
      const { slab: { size: { min, max } }, frames } = read
      // Without Rule #1 a part can be as thick as it may be, and bent on top of that.
      const bent = frames.find((f) => !f.surface)?.segment.value ?? 0
      return { link, basic: (min + max) / 2, least: min, most: max + bent }
    }
    const { from, to, basic, behind } = read
    const off = reach(from) + (isSide(to) ? 0 : reach(to))
    const zone = behind ? profileZone(behind.frame) : { outside: 0, inside: 0 }
    return { link, basic, least: basic - off - zone.inside, most: basic + off + zone.outside, ...(behind && { behind: (zone.outside + zone.inside) / 2 }) }
  })
}

/** The same for some links, from the drawings themselves. */
export const roomShares = (links: readonly ChainLink[], parts: ReadonlyMap<string, Part>): RoomShare[] => sharesOf(readChain(links, partIn(parts), { from: 0, to: 0 }))

export const partIn = (parts: ReadonlyMap<string, Part>) => (id: string): Part => {
  const found = parts.get(id)
  if (!found) throw new Error(`No part called "${id}"`)
  return found
}

const total = (shares: readonly RoomShare[], end: 'least' | 'most') => {
  const other = end === 'least' ? 'most' : 'least'
  return shares.reduce((sum, s) => sum + s.link.times * (s.link.gives ? s[end] : -s[other]), 0)
}

export function roomClosedForm(chain: Chain): number {
  const shares = sharesOf(chain)
  return Math.min(total(shares, 'least') - chain.from, chain.to - total(shares, 'most'))
}

// ---- made parts, stood next to each other ----

/**
 * How long a row of plates is once they are pushed together. Each of them can turn a little, so it takes no more than the
 * distance between the two parallel planes that hold it best. Plates that are bent the same way are not counted on to nest.
 */
export const rowOf = (plates: readonly SlabState[]): number => plates.reduce((sum, plate) => sum + heldBetween(plate), 0)

const along = ([x, y]: Vec2, [a, b]: Vec2) => x * a + y * b

/** How far it is from the hole to the side, or to the other hole, on one made part. */
function lengthOf({ to, basic, way }: Placed, first: CylinderState, second?: CylinderState): number {
  const end = isSide(to) ? 1 : 0
  // The side that it is measured to is where the part starts, so only the hole can be off.
  return basic - along(first.ends[end], way) + (second ? along(second.ends[end], way) : 0)
}

const WAYS = 8
/** Whatever inspection lets pass for rounding would count once for every part, so here it lets next to nothing pass. */
const EXACT = 1e-9

/** How far inspection lets a side go in or out. */
function sideways(frame: Segment, side: 1 | -1): number {
  let [good, bad] = [0, 1]
  while (inspectEdge(frame, [side * bad], EXACT)) bad *= 2
  for (let i = 0; i < 40; i++) {
    const middle = (good + bad) / 2
    if (inspectEdge(frame, [side * middle], EXACT)) good = middle
    else bad = middle
  }
  return side * good
}


/** Made parts of one link, pushed as far as inspection lets them go. It asks inspection for every one of them, and knows nothing of the formula. */
function candidates(read: Link): MadeLink[] {
  const { link } = read
  if (read.kind === 'across') {
    return legalPlates(read.slab, read.frames, EXACT).map(({ state }) => ({ link, made: { [read.slab.id]: { kind: 'slab', ...state } }, length: heldBetween(state) }))
  }
  const start = Math.atan2(read.way[1], read.way[0])
  const pushes = (bore: LocatedBore) => [bore.feature.size.min, bore.feature.size.max].flatMap((size) => Array.from({ length: WAYS }, (_, i): CylinderState => {
    const end = pushed(bore, size, start + (i / WAYS) * 2 * Math.PI, EXACT)
    return { size, ends: [end, end] }
  }))
  const { to, behind, from } = read
  if (!isSide(to)) {
    const seconds = pushes(to)
    return pushes(from).flatMap((a) => seconds.map((b): MadeLink => ({ link, made: { [from.feature.id]: { kind: 'cylinders', cylinders: [a] }, [to.feature.id]: { kind: 'cylinders', cylinders: [b] } }, length: lengthOf(read, a, b) })))
  }
  const sides = behind ? ([1, -1] as const).map((side) => sideways(behind.frame, side)) : [0]
  return pushes(from).flatMap((hole) => sides.map((off): MadeLink => {
    // The zone of the hole goes wherever the side behind it was made, away from the side that counts when that is further out.
    const ends = hole.ends.map(([x, y]): Vec2 => [x - read.way[0] * off, y - read.way[1] * off]) as unknown as CylinderState['ends']
    const state = { ...hole, ends }
    return { link, made: { [from.feature.id]: { kind: 'cylinders', cylinders: [state], ...(behind && { sides: { [behind.id]: off } }) } }, length: lengthOf(read, state) }
  }))
}

/** Puts together the row with the least room left in it, and the one with the most. */
export function searchRoom(chain: Chain): WorstRoom {
  const { from, to } = chain
  const made = chain.links.map(candidates)
  const row = (least: boolean): WorstRoom => {
    const links = made.map((all) => all.reduce((a, b) => {
      const better = least === a.link.gives ? b.length < a.length - 1e-9 : b.length > a.length + 1e-9
      return better ? b : a
    }))
    const room = links.reduce((sum, { link, length }) => sum + link.times * (link.gives ? length : -length), 0)
    return { margin: least ? room - from : to - room, why: least ? 'tight' : 'loose', room, from, to, links }
  }
  const [tight, loose] = [row(true), row(false)]
  return loose.margin < tight.margin - 1e-9 ? loose : tight
}

/** Several made parts of each kind, by the feature that is the player's. */
export type MadeParts = Readonly<Record<string, readonly FeatureState[]>>

/** Whether one set of the player's parts leaves the right room, whatever legal parts of somebody else's are in the row with them. */
export function roomWorks(chain: Chain): (made: MadeParts) => boolean {
  const shares = sharesOf(chain)
  return (made) => {
    let [least, most] = [0, 0]
    chain.links.forEach((read, i) => {
      const { link } = read
      const states = made[read.kind === 'across' ? read.slab.id : read.from.feature.id]
      if (read.kind === 'placed' && !isSide(read.to) && (states ?? made[read.to.feature.id])) throw new Error(`Two holes of the ${link.part} cannot be the player's in a row yet`)
      if (!states) {
        const share = shares[i] as RoomShare
        least += link.times * (link.gives ? share.least : -share.most)
        most += link.times * (link.gives ? share.most : -share.least)
        return
      }
      if (states.length !== link.times) throw new Error(`The row has ${link.times} of the ${link.part}, but ${states.length} were made`)
      const wrong = (state: FeatureState): never => { throw new Error(`A row cannot be made of a ${state.kind} feature here`) }
      const length = read.kind === 'across'
        ? rowOf(states.map((s) => (s.kind === 'slab' ? s : wrong(s))))
        : states.reduce((sum, s) => sum + (s.kind === 'cylinders' && s.cylinders[0] ? lengthOf(read, s.cylinders[0]) : wrong(s)), 0)
      least += link.gives ? length : -length
      most += link.gives ? length : -length
    })
    return least >= chain.from - EPSILON && most <= chain.to + EPSILON
  }
}
