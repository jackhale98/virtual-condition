import { bonus, type Part, type ReleaseStep, requireFeature, type Verdict, zoneDiameter } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { axisFrames } from '../../stage/example'
import { mm, type Note, scrapShare, seatWords, sentBack, type ShopNote } from '../words'
import { boreNotes } from './bore-words'
import { type BuiltView, foundBy, isOwn } from './built-live'
import { plateNotes } from './plate-body'
import type { BuiltPlan } from './types'

const loose = (head: string, body: string): Note => ({ head, body, about: 'loose' })
const short = (value: number) => formatMm(Number(value.toFixed(3)))

/** The zone of one bore, and what makes it that large. */
function zoneNote(part: Part, id: string, size: number, rest: string): Note | undefined {
  const pattern = requireFeature(part, id, 'cylinders')
  const { position } = axisFrames(part, id)
  if (!position) return undefined
  const extra = bonus(pattern, position, size)
  const sum = !position.modifier ? `${formatMm(position.value)} at every bore size.`
    : extra < 5e-4 ? `${formatMm(position.value)} stated, and no bonus at this size.`
    : `${formatMm(position.value)} stated + ${formatMm(extra)} bonus.`
  return { head: `⌀${formatMm(zoneDiameter(pattern, position, size))} zone`, body: `${sum} ${rest}`, about: 'zone' }
}

const leanNote = (part: Part, id: string, size: number): Note => {
  const { perpendicularity } = axisFrames(part, id)
  return perpendicularity
    ? { head: `Leans ${formatMm(zoneDiameter(requireFeature(part, id, 'cylinders'), perpendicularity, size))} at most`, body: 'Perpendicularity keeps the two ends of the axis this close, seen from above.', about: 'lean' }
    : { head: 'Free to lean inside', body: 'Both ends of the axis stay in the blue pin, so it can lean from one side to the other.', about: 'lean' }
}

/** What to write on the paper tags beside the part while the player edits. */
export function builtNotes(part: Part, feature: string, made: { size: number; first: number }, plan: BuiltPlan, view: BuiltView = 'place'): Note[] {
  const { letters, body, own, from } = plan
  const { axis = '', face = '', long = '', end = '' } = letters
  const datum = from === undefined ? undefined : body.bores[from]
  if (view === 'datum' && datum) {
    const zone = zoneNote(part, datum.id, made.first, `Bore ${axis} is placed from ${face}, ${long} and ${end}.`)
    return [...(zone ? [zone] : []), leanNote(part, datum.id, made.first)]
  }
  if (!isOwn(view)) return plateNotes(part, view as Exclude<BuiltView, 'place' | 'lean' | 'datum'>, letters)

  const found = foundBy(part, feature, plan)
  const { position } = axisFrames(part, feature)
  if (!position || !found.named) {
    const at = body.bores[own]?.at ?? [0, 0]
    const notes = boreNotes(part, feature, made.size, { letters: { face, long, end }, body: { form: 'housing', size: body.size, at, thickness: body.thickness } }, view === 'lean' ? 'lean' : 'place')
    if (!datum) return notes
    const off = axisFrames(part, datum.id).position
    // Held is not the same as held to the other bore, and that is what this part is about.
    return notes.map((n) => (n.about === 'held' && off ? { ...n, head: 'Measured from the edges', body: `Bore ${axis} can be ${formatMm(off.value / 2)} off by itself, and this zone does not go with it.` } : n))
  }
  if (found.unknown) return [loose('Not judged yet', 'The game cannot tell yet what these datums do in this order, so it shows no zone.')]
  const zone = zoneNote(part, feature, made.size, 'The axis stays in the blue pin.')
  if (!zone) return []
  if (found.swings) return [zone, loose(`Can swing around ${axis}`, `Nothing in the frame stops the housing from turning about bore ${axis}, so this bore can be anywhere around it.`)]
  if (view === 'lean') return [zone, leanNote(part, feature, made.size)]
  return [zone, found.how === 'along'
    ? { head: `Leans with bore ${axis}`, body: `The zone runs alongside bore ${axis} from end to end, wherever that was made.`, about: 'held' }
    : { head: `Follows bore ${axis}`, body: `The zone moves along with bore ${axis}, but it stands square to ${face} even where ${axis} leans.`, about: 'held' }]
}

const range = ({ basic, limit }: { basic: number; limit: number }) => `${short(basic - limit)} to ${short(basic + limit)}`

/** What the shop writes back after making the worst part the drawing allows. */
export function builtVerdict(verdict: Verdict, { part }: Names): ShopNote {
  const { outcome, margin = 0, worst, score = 0 } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'center-distance') throw new Error(`This part has no words for "${worst?.type ?? 'nothing'}"`)
  const { distance, basic } = worst
  if (outcome === 'jams') {
    const close = distance < basic
    return {
      title: close ? 'The gears bind' : 'The gears rattle', tone: 'bad',
      lines: [`We made this ${part} to your drawing. Its two bores are ${mm(distance)} apart.`, `The gears need ${range(worst)}, so that is ${mm(-margin)} too ${close ? 'close' : 'far'}.`],
    }
  }
  if (outcome === 'wasteful') return {
    title: 'Good, but wasteful', tone: 'fair',
    lines: [`The gears run in every ${part} you accept.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.`],
  }
  return {
    title: 'They all run', tone: 'good',
    lines: [`We made the worst ${part} you allow. Its two bores are ${mm(distance)} apart.`, margin < 5e-4 ? `The gears need ${range(worst)}, so none of that is wasted.` : `The gears need ${range(worst)}, so there is ${mm(margin)} to spare.`],
  }
}

/** One line under the picture for each step of the release. */
export function builtStepWords(step: ReleaseStep, names: Names, { letters }: BuiltPlan): string {
  switch (step.kind) {
    case 'seat': {
      const stopped = `${6 - step.left} of its 6 movements`
      if (step.datum === letters.axis) return `A pin comes up into bore ${step.datum} and opens until it fills it. That makes ${stopped} stopped.`
      if (step.datum === letters.face) return step.left === 3 ? seatWords(step, names) : `Face ${step.datum} comes to rest. That makes ${stopped} stopped.`
      return `Side ${step.datum} and its stop meet. That makes ${stopped} stopped.`
    }
    case 'fit-gears': return 'Inspection passes it: the axis is in your zone. So the gears go in, centered by their bearings.'
    case 'run': return step.margin >= -1e-6 ? 'The gears turn freely, and the gripper holds its egg steady.'
      : step.distance < step.basic ? 'The crank sticks. The teeth are pressed into each other where they are red.'
      : 'There is so much play that the gripper twitches, and it drops the egg.'
    case 'distance': return step.margin < -1e-6 ? `Cut open along both bores. They are ${mm(step.distance)} apart, which is ${mm(-step.margin)} outside what the gears need.`
      : step.margin < 5e-4 ? `Cut open along both bores. They are ${mm(step.distance)} apart, right at the edge of what the gears need.`
      : `Cut open along both bores. They are ${mm(step.distance)} apart, with ${mm(step.margin)} to spare.`
    case 'scrap': return 'The gears would run in this one too, but it does not meet your drawing, so it is scrapped.'
    default: throw new Error(`There are no words for "${step.kind}" on this part`)
  }
}

/** One sentence under the example in the handbook. */
export function builtExampleWords(distance: number, how: string, letter: string): string {
  return how === 'apart' ? `Each bore is measured from the edges, so both can be off at once. Now they are ${mm(distance)} apart.`
    : `The zone of the second bore moves along with ${letter}. Now they are ${mm(distance)} apart.`
}
