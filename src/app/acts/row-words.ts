import type { FeatureState, ReleaseStep, SlabState, Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Kit } from '../../parts/machines/kit'
import type { RowMade, RowPlan } from '../../stage/row-shape'
import { capital, mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { eitherWay, roomIn, type RowLinks, roomsOf, type RowShares } from './row-live'

/** What everything in the row is called, the side of the plates that the row touches, and what it all goes into. */
export type RowNames = { cell: string; plate: string; under: string; near: string; machine: Kit }

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
export const inWords = (count: number) => NUMBERS[count] ?? String(count)
const times = (count: number) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${inWords(count)} times`)

const roomWords = (room: number, from: number) => (room < from - 1e-6 ? `${mm(from - room)} too little room` : `${mm(room)} of room left`)

/** What to write on the paper tags beside the whole row. The player still has to add it up. */
export function rowNotes(shares: RowShares, made: RowMade, { room: { from, to }, count }: RowPlan, { cell, plate, under, near }: RowNames): Note[] {
  const room = roomIn(made)
  const [thick = 0] = made.cells
  const left: Note = {
    head: capital(roomWords(room, from)), about: 'room',
    body: `${mm(made.span)} from hole to hole, less twice ${mm(made.reach[0])} for the ${plate}s and ${times(count)} ${mm(thick)} for the ${cell}s. It may be ${formatMm(from)} to ${formatMm(to)}.`,
  }
  if (!shares.plate) return [
    { head: `The ${plate}s could be anywhere`, body: `Nothing on their drawing says how far the hole is from side ${near}, which the ${cell}s touch.`, about: 'loose' },
  ]
  const { behind } = shares.plate
  const hole = eitherWay(shares.plate) - (behind ?? 0)
  return [left, {
    head: 'What each may be off by', about: 'shares',
    body: `A ${cell}: ${mm(eitherWay(shares.cell))}, ${times(count)}. The ${under}: ${mm(eitherWay(shares.under))}, once. An ${plate}: ${mm(eitherWay(shares.plate))}, twice${behind === undefined ? '' : `, which is ${mm(hole)} for its hole and ${mm(behind)} for how deep it is`}.`,
  }]
}

/** For the plate by itself: what it means that the row does not touch the side that it is measured from. */
export const behindNote = (behind: string, near: string, off: number, { cell }: RowNames): Note => ({
  head: `Side ${near} may be ${mm(off)} off`, about: 'sides',
  body: `The ${cell}s touch side ${near}, but this frame measures from side ${behind}. How deep the plate is comes on top of the zone.`,
})

const centerOf = ({ face, back }: SlabState) => Math.abs((back[2] ?? 0) - (face[2] ?? 0))
/** Of a scrapped part: how thick it is, or how far its hole is from the side that the row touches. */
export function sizeOfReject(state: FeatureState, reach: number): number {
  if (state.kind === 'slab') return centerOf(state)
  const [hole] = state.kind === 'cylinders' ? state.cylinders : []
  if (!hole) throw new Error(`A row has no words for a ${state.kind} feature`)
  return reach + hole.ends[1][1]
}

/** What the shop writes back after making the worst of every part that the drawings allow. */
export function rowVerdict(verdict: Verdict, links: RowLinks, shares: RowShares, plan: RowPlan, names: RowNames, partOf: (feature: string) => string | undefined): ShopNote {
  const { outcome, worst, margin = 0, score = 0, rejectedPart } = verdict
  if (outcome === 'sent-back') return sentBack(verdict, (hit) => (hit.feature === undefined ? undefined : partOf(hit.feature)))
  if (worst?.type !== 'leaves-room') throw new Error(`A row of parts has no words for "${worst?.type ?? 'nothing'}"`)
  const { cell, plate, near, machine: { says, name } } = names
  const { room: { from, to } } = plan
  const thick = worst.links.find((l) => 'across' in l.link)?.length ?? 0
  const behind = shares.plate?.behind
  if (outcome === 'jams') {
    const tight = worst.why === 'tight'
    return {
      title: says[worst.why]?.title ?? '', tone: 'bad',
      lines: [
        `Inspection passed every part. The ${cell}s are all ${mm(thick)} thick, and the ${plate}s are off the wrong way too.`,
        tight ? `${capital(inWords(links.cell.times))} of them need ${mm(-margin)} more room than there is.` : `That leaves ${mm(worst.room)} of room, and only ${formatMm(to)} is allowed.`,
        ...(behind === undefined ? [] : [`${mm(2 * behind)} of that is there because the holes are not measured from side ${near}.`]),
      ],
    }
  }
  if (outcome === 'wasteful') {
    const state = rejectedPart?.made[rejectedPart.feature]
    const size = state && sizeOfReject(state, plan.reach)
    const which = state?.kind === 'slab' ? shares.cell : shares.plate
    const by = size === undefined || !which ? '' : ` You allow ${mm(which.least)} to ${mm(which.most)}.`
    return {
      title: `The ${name} works, but it is wasteful`, tone: 'fair',
      lines: [
        `Every ${name} made to your drawings can be closed, and none of them rattles.`,
        `But in ${scrapShare(score)} of every 100 good sets, at least one part was scrapped.${size === undefined ? '' : state?.kind === 'slab' ? ` This ${cell} is ${mm(size)} thick, which would have been fine.${by}` : ` On this ${plate} the hole is ${mm(size)} from side ${near}, which would have been fine.${by}`}`,
      ],
    }
  }
  const [least, most] = shares.plate ? roomsOf({ ...shares, plate: shares.plate }) : [from, to]
  return {
    title: says.works?.title ?? '', tone: 'good',
    lines: [`With the worst parts you allow, there is ${mm(least)} to ${mm(most)} of room left over.`, margin < 5e-4 ? 'That is all that is allowed, so no good part is wasted.' : `That leaves ${mm(margin)} to spare.`],
  }
}

/** One line under the picture for each step of the release. */
export function rowStepWords(step: ReleaseStep, { cell, plate, under, machine: { says } }: RowNames, { count }: RowPlan): string {
  switch (step.kind) {
    case 'stand': return `Both ${plate}s go on the ${under}. The pins spread until they are tight, so each hole is right over the one below it.`
    case 'fill': return step.room < -1e-6 ? `The ${cell}s go in one by one. There is no room for the last one.` : `All ${inWords(count)} ${cell}s go in, pushed together from the left. ${mm(step.room)} of room is left.`
    case 'shut-lid': return step.why === 'tight' && step.margin < -1e-6 ? says.tight?.line ?? '' : `The lid goes on. The foam under it can hold the ${cell}s still with up to ${formatMm(step.to)} of room.`
    case 'work': return says[step.margin > -1e-6 ? 'works' : 'loose']?.line ?? ''
    case 'shut-lid-section': {
      if (step.margin < -1e-6) return `Cut open along the middle. There is ${mm(-step.margin)} too ${step.why === 'tight' ? 'little' : 'much'} room.`
      return `Cut open along the middle. The last ${cell} has to end in the blue band, and it does${step.margin < 5e-4 ? ', just' : ''}.`
    }
    case 'scrap': return `This one would work in any set, but it does not meet your drawing, so it is scrapped.`
    default: throw new Error(`There are no words for "${step.kind}" on a row of parts`)
  }
}

/** One line under the live example on a page of the handbook. */
export function rowExampleWords(made: RowMade, called: string, { from, to }: RowPlan['room']): string {
  const room = roomIn(made)
  const [thick = 0] = made.cells
  const count = made.cells.length
  const comes = `${capital(inWords(count))} ${called}s of ${mm(thick)} take ${mm(thick * count)}.`
  return `${comes} ${room < from - 1e-6 ? `That is ${mm(from - room)} too much.` : room > to + 1e-6 ? `That leaves ${mm(room)}, which is ${mm(room - to)} too much room.` : `That leaves ${mm(room)}, and ${mm(from)} to ${mm(to)} is allowed.`}`
}
