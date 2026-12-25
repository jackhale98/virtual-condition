import { controlsOn, type EdgeHold, edgeMiss, firstSegment, type Part, profileZone, type ReleaseStep, stepsOf, type Verdict, type WorstStep } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import type { SkinPlan } from '../../stage/skin-shape'
import { capital, listed, mm, type Note, scrapShare, seatWords, sentBack, type ShopNote } from '../words'
import { edgeZone } from '../../stage/edge-example'
import { DATUMS, REST, skinLimits, stretchOf } from './skin-live'
import type { Chosen } from './types'

type Ends = Pick<SkinPlan, 'stretches'>
/** What a stretch is called: by the letters where it starts and ends. */
export const between = ({ stretches }: Ends, feature: string): string => stretches.find((s) => s.feature === feature)?.between.join(' ↔ ') ?? feature
const edgeOf = ({ stretches }: Ends, feature: string) => (stretches.find((s) => s.feature === feature)?.meets === 'end' ? 'rear edge' : 'front edge')

/** What the frame of a stretch does not stop, in words. */
function ways({ free }: EdgeHold): string {
  const can = (...list: EdgeHold['free'][number][]) => list.some((w) => free.includes(w))
  return listed([can('x') && 'slide', can('y') && 'lift', can('u', 'w') && 'tilt', can('v') && 'turn'].filter((w) => w !== false))
}

/** What to write on the paper tags beside the panel while the player edits. */
export function skinNotes(part: Part, view: string, plan: SkinPlan, made: Chosen): Note[] {
  const { landing, front, side } = plan.letters
  const limits = skinLimits(part, plan)
  if (view === DATUMS) {
    return [
      { head: `${landing} is flat within ${formatMm(limits.bow)}`, body: 'The underside can bow or dip between two flat planes this far apart.', about: 'face' },
      { head: `${front} and ${side} are square within ${formatMm(Math.max(limits.front, limits.side))}`, body: `Each of them stays between two flat planes that stand square on ${landing}. Those of ${side} are square to ${front} as well.`, about: 'sides' },
    ]
  }
  if (view === REST) return [{ head: `${formatMm(limits.wide.min)} to ${formatMm(limits.wide.max)} wide`, body: `That goes into the opening of the wing. The general note holds the rear edge, which can be ${formatMm(limits.general / 2)} further back or further forward.`, about: 'lengths' }]

  const { zone, hold } = stretchOf(part, view, made)
  const name = between(plan, view)
  if (!zone.limited) {
    return [controlsOn(part, view).length
      ? { head: 'Nothing to act on', body: 'This frame needs an axis or a center plane, and a skin has neither.', about: 'loose' }
      : { head: `Nothing holds ${name}`, body: 'The shop can make this stretch of the skin as high or as low as it likes.', about: 'loose' }]
  }
  const { outside: up, inside: down } = zone
  const even = Math.abs(up - down) < 1e-9
  const profile = controlsOn(part, view).find((c) => c.characteristic === 'profile-of-a-surface')
  const letters = profile ? firstSegment(profile).datums.map((d) => d.letter) : []
  const band: Note = {
    head: even ? `${name}: ${formatMm(up)} up or down` : `${name}: ${formatMm(up)} up, ${formatMm(down)} down`,
    body: `This zone is ${formatMm(up + down)} wide, ${even ? 'half above the true profile and half below it' : up < 5e-4 ? 'all of it below the true profile' : down < 5e-4 ? 'all of it above the true profile' : 'and not split evenly'}. Where the two stretches meet, the skin has to be in both zones.`,
    about: 'zone',
  }
  if (!hold.free.length) return [band, { head: 'Held in place', body: `${letters[0] ?? ''} says how high the zone is, and ${letters[1] ?? ''} how far back.`, about: 'held' }]
  return [band, !letters.length
    ? { head: 'Held to nothing', body: 'With no datum, the zone only checks the shape. The skin can be anywhere.', about: 'loose' }
    : { head: `Can ${ways(hold)}`, body: `${listed(letters)} alone cannot hold the zone in place, so the skin can move with it.`, about: 'loose' }]
}

/** What one edge of the worst panel did next to the wing. */
type Need = { feature: string; margin: number; worst: WorstStep; step: number; allowed: number }
const needsOf = ({ needs = [] }: Verdict): Need[] => needs.map(({ feature, margin, worst }) => {
  if (worst.type !== 'max-step') throw new Error(`A skin has no words for "${worst.type}"`)
  const [step = 0] = stepsOf(worst.part, worst.against, worst.at)
  return { feature, margin, worst, step, allowed: step > 0 ? worst.allowed.proud : worst.allowed.recessed }
})

/** Whether the air runs into this step. It does where the panel stands up at its front edge, or lies low at its rear one. */
export const intoIt = (rear: boolean, step: number): boolean => rear !== step > 0

/** Why the air breaks away behind one edge. */
function missed({ feature, step, allowed }: Need, plan: Ends, { mate }: Names): string {
  const edge = edgeOf(plan, feature)
  const lies = step > 0 ? `stands ${mm(step)} above the ${mate}` : `lies ${mm(-step)} below the ${mate}`
  const air = !intoIt(edge === 'rear edge', step) ? 'The air drops off that step' : step > 0 ? 'The air runs into that step' : `The air runs into the skin of the ${mate} behind it`
  return `At its ${edge} the panel ${lies}. ${air}, and it can take only ${mm(allowed)}.`
}

/** Why inspection turned down a panel that was fine in the air: the stretch that missed its zone by the most. */
function turnedDown(drawing: Part, plan: Ends, { feature, made }: NonNullable<Verdict['rejectedPart']>): string {
  const [state, frame] = [made[feature], controlsOn(drawing, feature).find((c) => c.characteristic === 'profile-of-a-surface')]
  if (state?.kind !== 'edge' || !frame) return ''
  const { outside, inside } = profileZone(firstSegment(frame))
  const worst = state.offsets.reduce((a, b) => (edgeMiss(firstSegment(frame), [b]) > edgeMiss(firstSegment(frame), [a]) ? b : a))
  return ` On this one, ${between(plan, feature)} is ${mm(Math.abs(worst))} ${worst > 0 ? 'high' : 'low'}. The air can take that, but you allow only ${mm(worst > 0 ? outside : inside)}.`
}

/** What the shop writes back after making the worst panel the drawing allows. */
export function skinVerdict(verdict: Verdict, drawing: Part, names: Names, plan: Ends): ShopNote {
  const { outcome, margin = 0, score = 0, rejectedPart } = verdict
  const { part, mate } = names
  if (outcome === 'sent-back') {
    return sentBack(verdict, (hit) => {
      const on = hit.feature ?? drawing.controls.find((c) => c.id === hit.control)?.target.feature
      return on && plan.stretches.some((s) => s.feature === on) ? `skin ${between(plan, on)}` : undefined
    })
  }
  const needs = needsOf(verdict)
  if (outcome === 'jams') {
    return { title: 'The yarn flutters', tone: 'bad', lines: [`We made this ${part} to your drawing, and inspection passed it.`, ...needs.filter((n) => n.margin < -1e-6).map((n) => missed(n, plan, names))] }
  }
  if (outcome === 'wasteful') {
    return {
      title: 'The yarn lies flat, but it is wasteful', tone: 'fair',
      lines: [`The air follows every ${part} you accept.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${rejectedPart ? turnedDown(drawing, plan, rejectedPart) : ''}`],
    }
  }
  return {
    title: 'The yarn lies flat', tone: 'good',
    lines: [
      `The worst ${part} you allow, in the worst ${mate}: ${listed(needs.map((n) => `its ${edgeOf(plan, n.feature)} ${n.step > 0 ? 'stands' : 'lies'} ${mm(Math.abs(n.step))} ${n.step > 0 ? 'above' : 'below'} the skin next to it`))}.`,
      margin < 5e-4 ? `That is the most that the air can take, and no good ${part} is wasted.` : `That leaves ${mm(margin)} to spare.`,
    ],
  }
}

const reading = (offset: number) => (Math.abs(offset) < 5e-4 ? 'right on its true profile' : `${mm(Math.abs(offset))} ${offset > 0 ? 'high' : 'low'}`)

/** One line under the picture for each step of the release. */
export function skinStepWords(step: ReleaseStep, names: Names, plan: SkinPlan): string {
  const { part, mate } = names
  switch (step.kind) {
    case 'seat': return step.left === 3 ? seatWords(step, names) : `The ${part} slides against datum ${step.datum}. That makes ${6 - step.left} of its 6 movements stopped.`
    case 'measure': return `${capital(listed(step.readings.map((r) => `the ${edgeOf(plan, r.feature)} is ${reading(r.offset)}`)))}. Your drawing allows that.`
    case 'mount': return `The ${part} goes into the ${mate}, whose skin is as far off as its own drawing allows. Then yarn is taped on.`
    case 'work': return step.margin < -1e-6 ? 'Where the air breaks away from the skin, the yarn stands up and whips about.' : 'The air follows the skin over both edges, and all of the yarn lies flat.'
    case 'step-each': {
      const bad = step.needs.filter((n) => n.margin < -1e-6)
      if (bad.length) return `Cut open along the air. ${capital(listed(bad.map((n) => `the step at the ${edgeOf(plan, n.feature)} is ${mm(-n.margin)} too high`)))}.`
      return step.margin < 5e-4 ? 'Cut open along the air. No step is higher than the air can take.' : `Cut open along the air. Both steps have at least ${mm(step.margin)} to spare.`
    }
    case 'scrap': return `The air could follow this one as well, but it does not meet your drawing, so it is scrapped.`
    default: throw new Error(`There are no words for "${step.kind}" on a panel of a wing`)
  }
}

/** What the example on a page of the handbook shows. */
export function skinExampleWords(part: Part, plan: SkinPlan): string {
  const { long, meets } = plan.body.shape
  const reach = plan.stretches.map(({ feature }) => { const { outside, inside } = edgeZone(part, feature); return Math.abs(outside - inside) < 1e-9 ? `${formatMm(outside)} up or down` : `${formatMm(outside)} up and ${formatMm(inside)} down` })
  const [front, rear] = plan.stretches.map((s) => between(plan, s.feature))
  return `${front} is ${formatMm(meets)} long, and the skin may be ${reach[0]} there. ${rear} is the other ${formatMm(long - meets)}, with ${reach[1]}. At ${plan.stretches[0]?.between[1]} it has to be in both zones.`
}
