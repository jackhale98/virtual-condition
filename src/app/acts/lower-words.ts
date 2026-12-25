import { controlsOn, outsideZone, type Part, type ReleaseStep, requireFeature, threadAxis, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { axisFrames } from '../../stage/example'
import { listed, mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { bodyNotes } from './holes-words'
import { type LowerView, placedFrom, type readLower, vesselHold, vesselLimits } from './lower-live'
import { mostOff, zoneSpan } from './screws-live'
import type { LowerPlan } from './types'

/** Three places are enough for an instrument, and hide what is left over from the arithmetic. */
const fine = (value: number) => mm(Math.round(value * 1000) / 1000)

const loose = (head: string, body: string): Note => ({ head, body, about: 'loose' })

/** What to write on the paper tags beside the vessel while the player edits. */
export function lowerNotes(part: Part, feature: string, plan: LowerPlan, view: LowerView): Note[] {
  const { letters, lowered: { lip } } = plan
  const limits = vesselLimits(part)
  switch (view) {
    case 'studs': return studNotes(part, feature, plan)
    case 'outside': {
      const { out } = limits
      const zone: Note = { head: `⌀${formatMm(out)} zone around ${letters.middle}`, body: `The middle of the outside can be up to ${formatMm(out / 2)} away from the middle of the bore.`, about: 'zone' }
      const by = placedFrom(part, feature)?.by
      if (by === 'outside') return [zone, { head: 'The studs go with it', body: `They are measured from ${letters.outside ?? ''}, so they are off by as much. With its lip in the bore, the head can’t go after them.`, about: 'lean' }]
      return placedFrom(part, feature) ? [zone, { head: 'The studs stay', body: 'They are measured from the bore, so where the outside is means nothing to them.', about: 'held' }] : [zone]
    }
    case 'middle': return [
      { head: `Square within ⌀${formatMm(limits.square)}`, body: `The axis of bore ${letters.middle} stays in a pin that stands square on face ${letters.face}.`, about: 'zone' },
      ...(lip ? [{ head: `${fine(lip.play)} for the lip`, body: 'That is all that the largest lip has left in the smallest bore. Once it is in, the head can’t move over by any more.', about: 'room' as const }] : []),
    ]
    case 'index': return [{ head: `⌀${formatMm(limits.place)} zone`, body: `This small hole says which way round everything goes. The line from the middle of ${letters.middle} through it is where the angles start.`, about: 'zone' }]
    case 'face': return bodyNotes(part, 'face')
    case 'lowering': return []
  }
}

function studNotes(part: Part, feature: string, { lowered: { stands, depth }, letters, opening }: LowerPlan): Note[] {
  const { centers, statedCount: stated } = requireFeature(part, feature, 'cylinders')
  const controls = controlsOn(part, feature)
  const hold = vesselHold(part, feature)
  const { position } = axisFrames(part, feature)
  if (!controls.length) return [loose('Loose threads', 'Nothing holds the threads yet, so the studs can point anywhere.')]
  if (controls.every((c) => c.target.attach === 'surface')) return [loose('On the surface', 'This frame points at the wall of a hole, so it does not control the axis of the thread.')]
  if (!position) return [loose('Holds no axis', 'Nothing in the frame says where the axes of the threads are.')]

  const [low, high] = zoneSpan(position, depth)
  const round = hold.located === 'round'
  const named = [...new Set(position.datums.map((d) => d.letter))]
  const places = named.filter((l) => l !== letters.face)
  const zone: Note = {
    head: `${round ? '⌀' : ''}${formatMm(position.value)} zone${position.projected === undefined ? '' : `, ${formatMm(position.projected)} up`}`, about: 'zone',
    body: `Each axis stays in its blue ${round ? 'pin' : 'slot'}, which ${position.projected === undefined ? `is inside the ${part.id} and only as long as the thread` : 'stands on the face, where the stud comes out'}.${places.length ? ` ${listed(places)} say${places.length > 1 ? '' : 's'} where.` : ''}`,
  }
  const wrong = stated > centers.length ? loose('Too many threads', `The callout says ${stated}, but the ${part.id} has ${centers.length}.`)
    : stated < centers.length ? loose(`Only ${stated} of ${centers.length} held`, 'The callout reaches no further, so the shop can put the rest anywhere.')
    : !named.length ? loose('Held to nothing', 'With no datum the zones can be anywhere, and lean any way.')
    : hold.square === 'no' ? loose('Free to lean', 'Nothing in the frame holds the zones square to the face.')
    : hold.free.length ? loose('Zones not placed', 'Nothing in the frame says where the middle of the circle is, so all of it can slide any way.')
    : hold.turns ? loose('Free to turn', 'Nothing in the frame says which way round the circle goes, so all of it can turn.')
    : !round ? loose('Held one way only', 'Each zone is two flat planes. The axes can slide along them.') : undefined
  if (wrong) return [zone, wrong]
  const past = Math.max(0, stands - high)
  return [zone, {
    head: `Up to ${fine(mostOff(position, depth, stands))} off at the tip`, about: 'lean',
    body: `${past > 0 && high > low ? `A stud can cross its zone, then leans on for ${formatMm(past)} more, up to its tip.` : 'At its tip a stud is still in its zone.'} The rings are the least that a hole in the head leaves, ⌀${formatMm(opening)}.`,
  }]
}

const furthest = (ends: readonly (readonly [number, number])[]) => Math.max(...ends.map((e) => Math.hypot(...e)))

/** What the shop writes back after making the worst vessel that the drawing allows. */
export function lowerVerdict(verdict: Verdict, drawing: Part, feature: string, { part, mate }: Names, { lowered, letters, machine }: LowerPlan): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'lowers-over' && worst?.type !== 'seats-in') throw new Error(`A head has no words for "${worst?.type ?? 'nothing'}"`)
  if (!machine) throw new Error('A head needs a machine to work in')
  const [tip, face] = [0, 1].map((end) => furthest(worst.studs.map((s) => s.ends[end as 0 | 1]))) as [number, number]
  const says = (fate: 'works' | 'tight' | 'stuck') => machine.says[fate] ?? { title: '', line: '' }

  if (outcome === 'jams' && worst.type === 'lowers-over') {
    const { title, line } = says('tight')
    return { title, tone: 'bad', lines: [`We made this ${part} to your drawing. A stud is ${fine(face)} off where it leaves the face, and ${fine(tip)} off at its tip.`, `${line} It misses by ${fine(-margin)}.`] }
  }
  if (outcome === 'jams') {
    const { title, line } = says('stuck')
    const off = Math.hypot(...worst.shift)
    return {
      title, tone: 'bad',
      lines: [off > 5e-4 ? `We made this ${part} to your drawing. Its outside ${letters.outside ?? ''} is ${fine(off)} off from the bore, and the studs went with it.` : `We made this ${part} to your drawing. A stud is up to ${fine(tip)} off.`, `${line} With holes ${fine(-margin)} larger, it would go in.`],
    }
  }
  if (outcome === 'wasteful') {
    const { position } = axisFrames(drawing, feature)
    const threads = requireFeature(drawing, feature, 'cylinders')
    const outside = rejected?.kind === 'cylinders' && position
      ? outsideZone(threads, position, position.projected === undefined ? rejected.cylinders : rejected.cylinders.map((s) => ({ ...s, ends: [threadAxis(s, lowered.depth, position.projected ?? 0), s.ends[0]] }))) : 0
    return {
      title: 'Works, but wasteful', tone: 'fair',
      lines: [`Any ${mate} comes down over the studs of every ${part} you accept.`,
        `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${outside > 5e-4 ? ` This one works, yet a thread is ${fine(outside)} outside your zone.` : ''}`],
    }
  }
  const { title, line } = says('works')
  return { title, tone: 'good', lines: [`We made the worst ${part} you allow. At its tip a stud is ${fine(tip)} off${margin < 5e-4 ? ', and it just goes into the worst hole' : `, which leaves ${fine(margin)} to spare`}.`, line] }
}

/** One line under the picture for each step of the release. */
export function lowerStepWords(step: ReleaseStep, { part, mate }: Names, { lowered: { stands }, body, letters, machine }: LowerPlan): string {
  switch (step.kind) {
    case 'studs': return `All ${body.centers.length} studs go into the worst ${part} that your drawing allows. They stand up to ${formatMm(stands)} out of face ${letters.face}.`
    case 'lower': return step.margin < -5e-4 ? `The crane lowers the worst ${mate}. At their tips the studs are ${fine(step.off)} off, so it comes down on top of them.`
      : `The crane lowers the worst ${mate}. It can still move over, and the tips of the studs go into its holes${step.margin < 5e-4 ? ', but only just' : ''}.`
    case 'seat-in': return step.margin < -5e-4 ? `To get over the studs, the ${mate} had to move to one side. Now its lip stands on the edge of the bore.`
      : `Its lip goes into the bore. From here on the ${mate} can’t move over, and it doesn’t have to.`
    case 'work': return machine?.says.works?.line ?? `The ${mate} is on.`
    case 'section': return step.rim ? `Cut open where it stopped. The holes would have to be ${fine(-step.margin)} larger to let the lip in.`
      : step.margin < -5e-4 ? `Cut open where it stopped. The overlap is ${fine(-step.margin)} on diameter.`
      : `Cut open. It was tightest where the tips went in, with ${step.margin < 5e-4 ? 'nothing' : fine(step.margin)} to spare.`
    case 'scrap': return `This ${part} works too, but it does not meet your drawing, so it is scrapped.`
    default: throw new Error(`There are no words for "${step.kind}" on a head`)
  }
}

/** What goes on at one height, under the example in the handbook. `off` is how far the studs are off, all of them the same way. */
export function lowerExampleWords(off: number, height: number, { over }: ReturnType<typeof readLower>, { lowered: { stands, lip } }: LowerPlan): string {
  if (!over) throw new Error('This example needs studs that are placed from the datums')
  const goes = over.misses <= 5e-4
  if (height > stands) return `All the studs are ${fine(off)} off, the same way. The cover hangs above them, and can go anywhere.`
  if (!lip || height > lip.high) return goes ? `The cover has moved over by ${fine(over.by)}, to where the studs are. They all go through.` : `Wherever the cover goes, a stud is ${fine(over.misses)} outside its hole.`
  return `The lip is in the bore, so the cover can only be ${fine(over.by)} off. ${goes ? 'The studs still go through.' : `Now the studs are ${fine(over.misses)} outside their holes.`}`
}
