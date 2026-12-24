import { controlsOn, outsideZone, type Part, type ReleaseStep, requireFeature, threadAxis, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { axisFrames } from '../../stage/example'
import { mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { plateNotes } from './plate-body'
import { mostOff, screwHold, type ScrewView, zoneSpan } from './screws-live'
import type { ScrewPlan } from './types'

/** Three places are enough for an instrument, and hide what is left over from the arithmetic. */
const fine = (value: number) => mm(Math.round(value * 1000) / 1000)

/** What to write on the paper tags beside the part while the player edits. */
export function screwNotes(part: Part, feature: string, { body, letters, opening, cover }: ScrewPlan, view: ScrewView = 'screws'): Note[] {
  if (view !== 'screws') return plateNotes(part, view, letters)
  const { centers, statedCount: stated } = requireFeature(part, feature, 'cylinders')
  const controls = controlsOn(part, feature)
  const hold = screwHold(part, feature)
  const { position } = axisFrames(part, feature)
  const loose = (head: string, body: string): Note => ({ head, body, about: 'loose' })
  if (!controls.length) return [loose('Loose threads', 'Nothing holds the threads yet, so the screws can point anywhere.')]
  if (controls.every((c) => c.target.attach === 'surface')) return [loose('On the surface', 'This frame points at the wall of a hole, so it does not control the axis of the thread.')]
  if (!position) return [loose('Holds no axis', 'Nothing in the frame says where the axes of the threads are.')]

  const [low, high] = zoneSpan(position, body.depth)
  const round = hold.located === 'round'
  const zone: Note = {
    head: `${round ? '⌀' : ''}${formatMm(position.value)} zone${position.projected === undefined ? '' : `, ${formatMm(position.projected)} up`}`, about: 'zone',
    body: `Each axis stays in its blue ${round ? 'pin' : 'slot'}, which ${position.projected === undefined ? `is inside the ${part.id} and only as long as the thread` : 'stands on the face, where the screw comes out'}.`,
  }
  const named = [...new Set(position.datums.map((d) => d.letter))]
  const along = (way: string) => (way === 'x' ? letters.long : letters.end) ?? ''
  const wrong = stated > centers.length ? loose('Too many threads', `The callout says ${stated}, but the ${part.id} has ${centers.length}.`)
    : stated < centers.length ? loose(`Only ${stated} of ${centers.length} held`, 'The callout reaches no further, so the shop can put the rest anywhere.')
    : !named.length ? loose('Held to nothing', 'With no datum the zones can be anywhere, and lean any way.')
    : hold.square === 'no' ? loose('Free to lean', 'Nothing in the frame holds the zones square to the face.')
    : hold.free.length > 1 ? loose('Zones not placed', `Nothing in the frame says how far the pattern is from the sides of the ${part.id}, so it can slide any way.`)
    : hold.free.length === 1 ? loose(`Can slide along ${along(hold.free[0] ?? '')}`, `Nothing in the frame stops the pattern from moving along ${along(hold.free[0] ?? '')}.`)
    : !round ? loose('Held one way only', 'Each zone is two flat planes. The axes can slide along them.') : undefined
  if (wrong) return [zone, wrong]
  const past = Math.max(0, body.cover - high)
  const ring = opening === undefined ? '' : ` The ring is the least that a hole leaves there, ⌀${formatMm(opening)}.`
  return [zone, {
    head: `Up to ${fine(mostOff(position, body.depth, body.cover))} off on top`, about: 'lean',
    body: past > 0 && high > low
      ? `A screw can cross its zone, then leans on for ${formatMm(past)} more, to the top of the thickest ${cover}.${ring}`
      : `At the top of the thickest ${cover} a screw is still in its zone.${ring}`,
  }]
}

const furthest = (ends: readonly (readonly [number, number])[]) => Math.max(...ends.map((e) => Math.hypot(...e)))

/** What the shop writes back after making the worst base the drawing allows. */
export function screwVerdict(verdict: Verdict, drawing: Part, feature: string, { part, mate }: Names, { body }: ScrewPlan): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'screws-through') throw new Error(`Screws have no words for "${worst?.type ?? 'nothing'}"`)
  const [face, top] = [1, 0].map((end) => furthest(worst.pins.map((p) => p.ends[end as 0 | 1]))) as [number, number]
  const off = top - face > 5e-4 ? `A screw is ${fine(face)} off where it leaves the face, and ${fine(top)} off at the top of the ${mate}.` : `At the top of the ${mate} a screw is ${fine(top)} off.`

  if (outcome === 'jams') {
    const hole = worst.holes[0]
    return {
      title: `Fails by ${fine(-margin)}`, tone: 'bad',
      lines: [`We made this ${part} to your drawing. ${off}`, `The holes in the ${mate} are ⌀${mm(hole?.size ?? 0)}, and ${fine(hole ? furthest(hole.ends) : 0)} off the other way, as its drawing allows. The screws do not go in.`],
    }
  }
  if (outcome === 'wasteful') {
    const { position } = axisFrames(drawing, feature)
    const threads = requireFeature(drawing, feature, 'cylinders')
    const outside = rejected?.kind === 'cylinders' && position
      ? outsideZone(threads, position, position.projected === undefined ? rejected.cylinders : rejected.cylinders.map((s) => ({ ...s, ends: [threadAxis(s, body.depth, position.projected ?? 0), s.ends[0]] }))) : 0
    return {
      title: 'Fits, but wasteful', tone: 'fair',
      lines: [`Every ${part} you accept takes its screws, through any ${mate}.`,
        `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${outside > 5e-4 ? ` This one fits, yet a thread is ${fine(outside)} outside your zone.` : ''}`],
    }
  }
  return {
    title: 'They all fit', tone: 'good',
    lines: [`We made the worst ${part} you allow. ${off}`,
      margin < 5e-4 ? `The screws just touch the worst ${mate} and still go in. No good ${part} is wasted.` : `The screws go in with ${fine(margin)} to spare.`],
  }
}

/** One line under the picture for each step of the release. */
export function screwStepWords(step: ReleaseStep, { part, mate }: Names, { body, letters }: ScrewPlan): string {
  switch (step.kind) {
    case 'lay': return `The worst ${mate} that its drawing allows, ${formatMm(body.cover)} thick, lies on face ${letters.face ?? ''} of the worst ${part}.`
    case 'screws': return `The screws go where the threads point. At the top of the ${mate} they are ${fine(step.off)} off${step.margin < -5e-4 ? ', so they stop on the edges of its holes' : ''}.`
    case 'section': return step.margin < -5e-4 ? `Cut open where it is tightest. The overlap is ${fine(-step.margin)} on diameter.`
      : step.margin < 5e-4 ? 'Cut open where it is tightest. Hole and screw just touch.'
      : `Cut open where it is tightest. There is ${fine(step.margin)} to spare on diameter.`
    case 'scrap': return `This ${part} works too, but it does not meet your drawing, so it is scrapped.`
    default: throw new Error(`There are no words for "${step.kind}" on screws`)
  }
}

/** One sentence under the example in the handbook. */
export function screwExampleWords(part: Part, feature: string, { body, opening }: ScrewPlan): string {
  const { position } = axisFrames(part, feature)
  if (!position || opening === undefined) throw new Error('This example needs a position frame and something for the screws to go through')
  const { size } = requireFeature(part, feature, 'cylinders')
  const off = mostOff(position, body.depth, body.cover)
  const over = opening - size.max - 2 * off
  return `At the top of the cover a screw can be ${fine(off)} off. ${over < -5e-4 ? `It misses the worst hole by ${fine(-over)}.` : over < 5e-4 ? 'It just goes through the worst hole.' : `It clears the worst hole by ${fine(over)}.`}`
}
