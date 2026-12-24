import type { Part, ReleaseStep, Verdict } from '../../engine'
import type { Kit } from '../../parts/machines'
import type { Names } from '../../puzzle/load'
import type { MountSeat } from '../../stage/mount-film'
import { mm, type Note, scrapShare, seatWords, sentBack, type ShopNote } from '../words'
import { boreNotes } from './bore-words'
import type { MountLive, MountMade, MountView } from './mount-live'
import { plateNotes } from './plate-body'
import type { MountPlan } from './types'

/** A plan with the machine that three of them go on. */
export type MountedPlan = MountPlan & { machine: Kit }

const nameOf = (seat: MountSeat, letters: MountPlan['letters']) => `${seat === 'face' ? 'Face' : 'Side'} ${letters[seat] ?? ''}`
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/** What to write on the paper tags beside the part while the player edits. */
export function mountNotes(part: Part, feature: string, made: MountMade, plan: MountPlan, view: MountView, { seats, room, far }: Pick<MountLive, 'seats' | 'room' | 'far'>): Note[] {
  const { shape: { body, pin }, machine } = plan
  // Where it is held by the side behind, that stands in for the long one.
  const letters = far ? { ...plan.letters, long: plan.letters.behind ?? '' } : plan.letters
  if (view !== 'measured' && view !== 'wing') return plateNotes(part, view, letters)
  const notes = boreNotes(part, feature, made.size, { letters, body: { form: 'housing', size: body.size, at: body.bores[0]?.at ?? [0, 0], thickness: body.thickness } }, 'place')
  const [first, second, third] = seats
  // Whatever else is wrong comes first: a hole that can be anywhere is nowhere in particular on the wing either.
  if (room === undefined || !first || !second) return notes
  const order: Note = {
    head: `${nameOf(first, letters)} first, then ${letters[second] ?? ''}`, about: 'held',
    body: `${nameOf(first, letters)} lies flat on its support. ${nameOf(second, letters)} touches along a line${third ? `, and ${lower(nameOf(third, letters))} may only touch at one point` : ''}.`,
  }
  if (view === 'measured' || !machine) return [...notes.filter((n) => n.about === 'zone'), order]
  return [
    { head: `Leaves ⌀${mm(room)} for the pin`, body: `The pin is ⌀${mm(pin)}. It belongs right here, in line with the other brackets.`, about: 'zone' },
    { head: `Now it sits on the ${machine.name}`, body: 'Flat on its rib, back against the ledge, and then along that to the spar.', about: 'held' },
  ]
}

/** What the shop writes back after making three of the worst parts the drawing allows. */
export function mountVerdict(verdict: Verdict, { part }: Names, { machine: { says } }: MountedPlan): ShopNote {
  const { outcome, worst, margin = 0, score = 0 } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'lines-up') throw new Error(`This part has no words for "${worst?.type ?? 'nothing'}"`)
  const fits = mm(worst.pin + margin)
  if (outcome === 'jams') return {
    title: says.tight?.title ?? '', tone: 'bad',
    lines: [`We made three of the worst ${part}s you allow, and every one of them passed inspection.`, `The pin is ⌀${mm(worst.pin)}, but nothing over ⌀${fits} goes through all three.`],
  }
  if (outcome === 'wasteful') return {
    title: 'Good, but wasteful', tone: 'fair',
    lines: [`The pin goes through any three ${part}s you accept.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.`],
  }
  return {
    title: says.works?.title ?? '', tone: 'good',
    lines: [`We made three of the worst ${part}s you allow, and the pin goes through all of them.`, margin < 5e-4 ? `The largest one that does is ⌀${fits}, exactly the pin you have.` : `Even ⌀${fits} would go through, so there is ${mm(margin)} to spare.`],
  }
}

/** One line under the picture for each step of the release. */
export function mountStepWords(step: ReleaseStep, names: Names, { letters, machine: { says } }: MountedPlan): string {
  switch (step.kind) {
    case 'seat': return step.datum === letters.face && step.left === 3 ? seatWords(step, names) : `${step.datum === letters.face ? 'Face' : 'Side'} ${step.datum} is pushed against its support. That stops ${6 - step.left} of its 6 movements.`
    case 'mount': return 'Inspection passes it: the axis is in the zone. So three of them go on the wing, each on its rib, back to the ledge and along to the spar.'
    case 'line-up': return step.margin > -1e-6 ? 'The aileron comes in between the brackets, and the pin goes down through all three.' : says.tight?.line ?? ''
    case 'work': return says.works?.line ?? ''
    case 'line-section': return step.margin > -1e-6 ? `Cut open along the pin. Up to ⌀${mm(step.fits)} would go through, and the pin is ⌀${mm(step.pin)}.`
      : `Cut open along the pin. The two lines show the largest one that would go through: ⌀${mm(step.fits)}, not ⌀${mm(step.pin)}.`
    case 'scrap': return 'This one would take the pin on any wing, but it does not meet your drawing, so it is scrapped.'
    default: throw new Error(`There are no words for "${step.kind}" on this part`)
  }
}

/** What the handbook says of a plate that is pushed against its stops in one of two orders. */
export function orderWords([, second, third]: readonly MountSeat[], letters: MountPlan['letters']): string {
  if (!second || !third) throw new Error('This page is about three datums')
  return `Side ${letters[second] ?? ''} goes first, so it touches along a line and turns the plate. Side ${letters[third] ?? ''} may only touch at one point.`
}
