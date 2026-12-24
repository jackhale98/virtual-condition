import { controlsOn, edgeHold, type EdgeState, firstSegment, type Part, profileZone, type ReleaseStep, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { plateLimits, type Zone } from '../../stage/edge-example'
import { mm, type Note, scrapShare, seatWords, sentBack, type ShopNote } from '../words'
import type { EdgeView } from './edge-live'
import { thicknessWords } from './thickness'

/** The letters of the datums that the face and the two sides carry. */
export type Letters = Readonly<Record<'x' | 'y' | 'z', string>>

const list = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`)

const shares = ({ outside, inside }: Zone) =>
  Math.abs(outside - inside) < 1e-9 ? 'half on each side of the true profile'
    : outside < 5e-4 ? 'all of it inside the true profile'
    : inside < 5e-4 ? 'all of it outside the true profile'
    : 'more on one side of the true profile than the other'

/** What holds the two sides that meet the stops. */
export const sidesNote = (limits: { long: number; end: number }, { x: end, y: long, z: face }: Letters): Note => ({
  head: `Square within ${formatMm(Math.max(limits.long, limits.end))}`,
  body: `Each side stays between two flat planes this far apart, square to ${face}. Those of ${end} are square to ${long} as well.`, about: 'sides',
})

/** What to write on the paper tags beside the part while the player edits. */
export function edgeNotes(part: Part, feature: string, letters: Letters, view: EdgeView = 'edge'): Note[] {
  const { x: end, y: long } = letters
  const limits = plateLimits(part, feature)
  if (view === 'face') return [{ head: `Flat within ${formatMm(limits.face)}`, body: `The face can bow, dip or ripple between two flat planes this far apart.${thicknessWords(part)}`, about: 'face' }]
  if (view === 'sides') {
    return [sidesNote(limits, letters)]
  }

  const frames = controlsOn(part, feature)
  const profile = frames.find((c) => c.characteristic === 'profile-of-a-surface')
  const loose = (head: string, body: string): Note => ({ head, body, about: 'loose' })
  if (!profile) {
    return [frames.length
      ? loose('Nothing to act on', 'This frame needs an axis or a center plane, and an edge has neither.')
      : loose('Loose edge', 'Nothing controls the edge yet, so the shop can put it anywhere.')]
  }
  const segment = firstSegment(profile)
  const zone = profileZone(segment)
  const { outside, inside } = zone
  const band: Note = {
    head: Math.abs(outside - inside) < 1e-9 ? `${formatMm(outside)} in or out` : `${formatMm(outside)} out, ${formatMm(inside)} in`,
    body: `The whole band is ${formatMm(segment.value)} wide, ${shares(zone)}.`, about: 'zone',
  }

  const { free } = edgeHold(part, feature)
  if (!free.length) return [band, { head: 'Held in place', body: `${list([...new Set(segment.datums.map((d) => d.letter))])} stop the band from moving, so the edge is where the stops say.`, about: 'held' }]
  const can = (...ways: typeof free) => ways.some((w) => free.includes(w))
  const moves = [can('x', 'y') && 'slide', can('w') && 'turn', can('u', 'v') && 'lean'].filter((m) => m !== false)
  const [one] = free
  return [band, !segment.datums.length
    ? loose('Held to nothing', 'With no datum, the band only checks the shape. The whole edge can sit anywhere.')
    : free.length === 1 && (one === 'x' || one === 'y')
      ? loose(`Can slide along ${one === 'x' ? long : end}`, `Nothing in the frame stops the band from moving along ${one === 'x' ? long : end}, so the edge can too.`)
      : loose(`Can ${list(moves)}`, `${segment.datums.map((d) => d.letter).join(' and ')} alone cannot hold the band in place, so the edge can move with it.`)]
}

const side = (offset: number) => (Math.abs(offset) < 5e-4 ? 'right on the true profile' : `${mm(Math.abs(offset))} ${offset > 0 ? 'outside' : 'inside'} the true profile`)
const furthest = (state: EdgeState) => state.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)

/** How far one edge stands out from another. */
export const stepSize = (step: number) => (Math.abs(step) < 5e-4 ? 'flush' : `${mm(Math.abs(step))} ${step > 0 ? 'proud' : 'back'}`)

/** What the shop writes back after making the worst part the drawing allows. */
export function edgeVerdict(verdict: Verdict, drawing: Part, feature: string, { part, mate }: Names): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'max-step') throw new Error(`An edge has no words for "${worst?.type ?? 'nothing'}"`)
  const [own, other] = [furthest(worst.part), furthest(worst.against)]
  const step = own - other
  const allowed = step > 0 ? worst.allowed.proud : worst.allowed.recessed
  const stands = Math.abs(step) < 5e-4 ? 'is flush' : step > 0 ? `stands ${mm(step)} proud` : `sits ${mm(-step)} back`

  if (outcome === 'jams') {
    return {
      title: `Fails by ${mm(-margin)}`, tone: 'bad',
      lines: [`We made this ${part} to your drawing. Its edge is ${side(own)}.`, `The ${mate} is ${side(other)}, as its drawing allows. The ${part} ${stands}, and only ${mm(allowed)} is allowed.`],
    }
  }
  if (outcome === 'wasteful') {
    const profile = controlsOn(drawing, feature).find((c) => c.characteristic === 'profile-of-a-surface')
    const frame = profile && firstSegment(profile)
    const bad = rejected?.kind === 'edge' && frame ? furthestOut(rejected.offsets, profileZone(frame)) : 0
    return {
      title: 'Matches, but wasteful', tone: 'fair',
      lines: [
        `Every ${part} you accept matches the ${mate}.`,
        `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${bad > 5e-4 ? ` This one matches, yet its edge is ${mm(bad)} outside your zone.` : ''}`,
      ],
    }
  }
  return {
    title: 'They all match', tone: 'good',
    lines: [
      `We made the worst ${part} you allow, with its edge ${side(own)}. Next to the worst ${mate} it ${stands}.`,
      margin < 5e-4 ? `That is all that is allowed, and no good ${part} is wasted.` : `That leaves ${mm(margin)} to spare.`,
    ],
  }
}

/** How far the worst point of an edge is beyond its zone. */
const furthestOut = (state: EdgeState, { outside, inside }: Zone) => Math.max(0, ...state.map((d) => Math.max(d - outside, -inside - d)))

/** One line under the picture for each step of the release. */
export function edgeStepWords(step: ReleaseStep, names: Names): string {
  const { part, mate } = names
  switch (step.kind) {
    case 'seat': return step.left === 3 ? seatWords(step, names) : `The ${part} slides against datum ${step.datum}. That makes ${6 - step.left} of its 6 movements stopped.`
    case 'step': {
      const [stands, allowed] = step.step > 0 ? ['stands', step.allowed.proud] : ['sits', step.allowed.recessed]
      return `The worst ${mate} its drawing allows. The ${part} ${stands} ${stepSize(step.step)}, and ${mm(allowed)} is allowed.`
    }
    case 'step-section': return step.margin < -1e-6 ? `Cut open across the step. It is ${mm(-step.margin)} too large.`
      : step.margin < 5e-4 ? 'Cut open across the step. It is exactly as large as allowed.'
      : `Cut open across the step. There is ${mm(step.margin)} to spare.`
    case 'scrap': return 'This one matches too, but it does not meet your drawing, so it is scrapped.'
    default: throw new Error(`There are no words for "${step.kind}" on an edge`)
  }
}

