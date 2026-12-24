import { controlsOn, edgeHold, firstSegment, type Part, profileZone, type ReleaseStep, type SizeLimits, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { capital, mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { halfLimits, isBad, type ShellsLive, type ShellsMade, type ShellsView, takenBack } from './shells-live'
import { thicknessWords } from './thickness'
import type { ShellsPlan } from './types'

/** How far a groove is off its true profile. Less metal than there should be makes it deeper. */
export const depthWords = (offset: number): string => (Math.abs(offset) < 5e-3 ? 'as drawn' : `${Math.abs(offset).toFixed(2)} ${offset > 0 ? 'shallower' : 'deeper'}`)
const list = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`)
const loose = (head: string, body: string): Note => ({ head, body, about: 'loose' })

/** The band, and what holds it still. */
function grooveNotes(part: Part, feature: string, { letters }: ShellsPlan): Note[] {
  const frames = controlsOn(part, feature)
  const profile = frames.find((c) => c.characteristic === 'profile-of-a-surface')
  if (!profile) return [frames.length ? loose('Nothing to act on', 'This frame needs an axis or a center plane, and the groove is only a surface here.') : loose('Loose groove', 'Nothing controls the groove yet, so the shop can cut it anywhere.')]
  const segment = firstSegment(profile)
  const { outside, inside } = profileZone(segment)
  const band: Note = {
    head: `${formatMm(outside)} toward the motor`, about: 'zone',
    body: `And ${formatMm(inside)} away from it. The whole band is ${formatMm(segment.value)} wide${segment.unequal === undefined ? ', half on each side of the true profile' : ''}.`,
  }
  const { free } = edgeHold(part, feature)
  const named = segment.datums.map((d) => d.letter)
  if (!free.length) return [band, { head: 'Held in place', body: `${letters.face} says how deep, ${letters.first} how high, and ${letters.second} stops it from turning about ${letters.first}.`, about: 'held' }]
  if (!named.length) return [band, loose('Held to nothing', 'With no datum, the band only checks the shape. The groove can sit anywhere in the half.')]
  const can = (...ways: typeof free) => ways.some((w) => free.includes(w))
  const moves = [can('y', 'z') && 'slide', can('w') && 'turn', can('u', 'v') && 'tip'].filter((m) => m !== false)
  return [band, loose(`Can ${list(moves)}`, `${list(named)} alone ${named.length > 1 ? 'do' : 'does'} not hold the band still, so the groove can move with it.`)]
}

/** What to write on the paper tags beside the part while the player edits. */
export function shellsNotes(part: Part, feature: string, made: ShellsMade, view: ShellsView, plan: ShellsPlan, { zone, fit, middle }: Pick<ShellsLive, 'zone' | 'fit' | 'middle'>, mate: string): Note[] {
  const { letters, rejects = [], play } = plan
  const limits = halfLimits(part, plan)
  switch (view) {
    case 'face': return [{ head: `Flat within ${formatMm(limits.face)}`, body: `The face can bow, dip or ripple between two flat planes this far apart.${thicknessWords(part)}`, about: 'face' }]
    case 'outline': return [{ head: `${formatMm(limits.outline)} in or out`, body: `Every surface without a frame of its own stays in a band ${formatMm(2 * limits.outline)} wide, half on each side of the true shape.`, about: 'outline' }]
    case 'holes': return [
      { head: `${letters.second} is in its place`, body: `Its axis stays in a pin of ⌀${formatMm(limits.apart)}, measured from ${letters.first}.`, about: 'sides' },
      { head: `${letters.first} is square`, body: `Its axis stays in a pin of ⌀${formatMm(limits.square)}, square to ${letters.face}.`, about: 'lean' },
    ]
    case 'groove': return grooveNotes(part, feature, plan)
    case 'closed': {
      const notes = grooveNotes(part, feature, plan)
      const free = notes.find((n) => n.about === 'loose')
      if (free || !fit || !zone.limited) return free ? [free] : notes
      const what = middle > 5e-4 ? 'shallow' : middle < -5e-4 ? 'deep' : 'exact'
      const bad = isBad(plan, middle, fit.size)
      return [
        fit.open > 0 ? loose(`Stays ${mm(fit.open)} open`, `Both halves are this ${what}, so there is only ⌀${mm(fit.room)} for a ${mate} of ⌀${mm(fit.size)}. It rides on their rims.`)
          : { head: 'The halves meet', body: `Both are this ${what}, and leave ⌀${mm(fit.room)} for a ${mate} of ⌀${mm(fit.size)}.`, about: 'zone' },
        ...(fit.open > 0 ? [] : [{ head: fit.play < 5e-3 ? 'No room to spare' : `${mm(fit.play)} of room`, body: `The ${mate} may have ${formatMm(play ?? 0)} at most, straight across.${bad ? ' It rattles.' : ''}`, about: bad ? 'loose' as const : 'boundary' as const }]),
      ]
    }
    case 'pallet': {
      const back = takenBack(part, feature, plan)
      const count = back.filter(Boolean).length
      const offset = rejects[made.half - 1] ?? 0
      const [frame, { free }] = [controlsOn(part, feature).some((c) => c.characteristic === 'profile-of-a-surface'), edgeHold(part, feature)]
      if (!frame || free.length) return [loose('Nothing can be sorted', frame ? 'Their grooves are measured from the face and both holes, and your frame does not name all of those.' : 'Without a profile frame on the groove, there is nothing to measure them against.')]
      return [
        { head: count ? `Takes back ${count} of ${rejects.length}` : `All ${rejects.length} turned down`, body: count ? 'Your drawing accepts the ones with a green sticker. Only take back halves that work.' : 'Your colleague’s drawing scrapped every one of these. A red sticker means that yours does too.', about: count ? 'held' : 'loose' },
        { head: capital(depthWords(offset)), body: `That is how far the groove of this half is from its true profile. Your drawing ${back[made.half - 1] ? 'accepts it' : 'turns it down'}.`, about: 'zone' },
      ]
    }
  }
}

/** Under the live example in the handbook, where both halves are this far outside their true profile. */
export function shellsExampleWords(offset: number, { size, room, play, open }: NonNullable<ShellsLive['fit']>, most: number): string {
  const start = Math.abs(offset) < 5e-3 ? `As drawn, the halves leave ⌀${mm(room)}.` : `Each half is ${depthWords(offset)}, so straight across there is ${mm(2 * Math.abs(offset))} ${offset > 0 ? 'less' : 'more'} room.`
  return `${start} ${open > 0 ? `A shaft of ⌀${mm(size)} is ${mm(size - room)} too large, and that holds them ${mm(open)} apart.` : `They meet, and a shaft of ⌀${mm(size)} has ${mm(play)} of the ${mm(most)} it may have.`}`
}

/** How many of the parts on the pallet this drawing takes back, how many of all of them really work, and how many of those it still leaves there. */
export function palletCount(drawing: Part, feature: string, plan: ShellsPlan, works: (offset: number) => boolean) {
  const { rejects = [] } = plan
  const back = takenBack(drawing, feature, plan)
  const fine = rejects.filter(works).length
  return { of: rejects.length, back: back.filter(Boolean).length, fine, missed: rejects.filter((d, i) => works(d) && !back[i]).length }
}

type Count = ReturnType<typeof palletCount>

/** What the shop writes back after making the worst halves the drawing allows. */
export function shellsVerdict(verdict: Verdict, { part, mate }: Names, motor: SizeLimits, count: Count): ShopNote {
  const { outcome, worst, margin = 0, score = 0 } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'closes-on') throw new Error(`Two halves have no words for "${worst?.type ?? 'nothing'}"`)
  const { why, open, limit } = worst
  if (outcome === 'jams') return why === 'tight'
    ? { title: `Stays ${mm(open)} open`, tone: 'bad', lines: [`We made both halves as shallow as you allow. That leaves ⌀${mm(motor.max + margin)} for a ${mate} of ⌀${formatMm(motor.max)}.`, 'It rides on the rims of both grooves, so the halves never meet.'] }
    : { title: `The ${mate} rattles`, tone: 'bad', lines: ['We made both halves as deep as you allow, and they close.', `But a ${mate} of ⌀${formatMm(motor.min)} then has ${mm(limit - margin)} of room, and it may only have ${formatMm(limit)}.`] }
  const pallet = count.missed ? `You got ${count.back} of the ${count.of} back, and ${count.missed} more would have been fine.` : `You got ${count.back} of the ${count.of} back. The other ${count.of - count.back} really are no good.`
  if (outcome === 'wasteful') return {
    title: 'Closes, but wasteful', tone: 'fair',
    lines: [`Every ${part} you accept closes around its ${mate}. But inspection still scraps ${scrapShare(score)} of every 100 good ones.`, ...(count.of ? [pallet] : [])],
  }
  return { title: 'Closed, and quiet', tone: 'good', lines: [`The worst two halves you allow close around any ${mate}, and none of them rattles.`, ...(count.of ? [pallet] : [`It may have ${formatMm(limit)} of room, and none of that is wasted.`])] }
}

/** One line under the picture for each step of the release. */
export function shellsStepWords(step: ReleaseStep, { part, mate }: Names, { letters, motor }: ShellsPlan): string {
  switch (step.kind) {
    case 'seat': return step.datum === letters.face ? `The ${part} goes face down onto a flat plate, datum ${step.datum}. That stops ${6 - step.left} of its 6 movements.`
      : step.left > 0 ? `A pin comes up into hole ${step.datum}. Now ${6 - step.left} of its 6 movements are stopped, and it can only turn.`
      : `A second pin in hole ${step.datum} stops that too. The groove is measured like this.`
    case 'mount': return `Inspection passes it: the groove is in your zone. It turns over, and the ${mate} goes in.`
    case 'shut': return step.why === 'tight' && step.margin < -1e-6 ? `Its mirror image comes down, just as shallow. It stops ${mm(step.open)} short.` : 'Its mirror image comes down, made to the same drawing. The halves meet.'
    case 'work': return step.margin > -1e-6 ? 'On goes a battery, and in goes a screw.' : `Every time the trigger is pulled, the ${mate} knocks from side to side.`
    case 'shut-section':
      if (step.margin < -1e-6) return step.why === 'tight' ? `Cut open across the ${mate}. It is ⌀${mm(step.size)}, and they leave only ⌀${mm(step.room)}.` : `Cut open across the ${mate}. It has ${mm(step.play)} of room, and ${formatMm(step.limit)} is allowed.`
      return `Cut open across the ${mate}. Two halves this shallow still leave ⌀${mm(step.room)}, and the largest ${mate} is ⌀${formatMm(motor?.max ?? step.size)}.`
    case 'sort': return step.back === step.fine ? `Back to the pallet. Your drawing takes back ${step.back} of the ${step.of}, and turns down the ones that are no good.`
      : `Back to the pallet. Your drawing takes back ${step.back} of the ${step.of}, but ${step.fine} of them would have worked.`
    default: throw new Error(`There are no words for "${step.kind}" on half of a housing`)
  }
}
