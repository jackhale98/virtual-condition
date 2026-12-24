import type { Fault, Part, ReleaseStep, Trial, Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { offOf } from '../../stage/rail-shape'
import { mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { railLimits, type RailMade, type RailView, readBore } from './rail-live'
import type { RailPlan } from './types'

/** What to write on the paper tags beside the rail. `passes` is what inspection says about this one. */
export function railNotes(part: Part, feature: string, made: RailMade, plan: RailPlan, view: RailView, passes: boolean | undefined): Note[] {
  const { letters } = plan
  const limits = railLimits(part, plan)
  switch (view) {
    case 'outside': return [
      { head: `⌀${formatMm(limits.round.min)} to ⌀${formatMm(limits.round.max)}`, body: `Axis ${letters.axis} is the middle of this outside, whatever its size turns out to be.`, about: 'outline' },
      { head: `${formatMm(limits.long.min)} to ${formatMm(limits.long.max)} long`, body: 'The other end is between these two planes.', about: 'lengths' },
    ]
    case 'end': return [{ head: `Square within ${formatMm(limits.end)}`, body: `End ${letters.end} stays between two flat planes this far apart, square to axis ${letters.axis}.`, about: 'face' }]
    case 'feet': return [{ head: `Within ${formatMm(limits.feet)}`, body: `The undersides of both feet stay between two planes this far apart. They lie evenly around a plane ${formatMm(plan.body.feet.down)} from axis ${letters.axis}.`, about: 'sides' }]
    case 'outlets': return [{ head: `Within ${formatMm(limits.outlets)}`, body: `The general note holds every surface without a callout of its own. It can be ${formatMm(limits.outlets / 2)} out or in.`, about: 'outline' }]
    case 'bore': break
  }
  const { held, zone = 0, wall, any } = readBore(part, feature, made, plan)
  if (!held) return [any ? { head: 'Not held in place', body: `This frame does not keep the bore on axis ${letters.axis}, so the drill can drift anywhere.`, about: 'loose' } : { head: 'Loose bore', body: 'Nothing says where the bore is yet, so the drill can drift anywhere.', about: 'loose' }]
  const extra = zone - held.value
  const sum = !held.modifier ? `${formatMm(held.value)} at every bore size.` : extra < 5e-4 ? `${formatMm(held.value)} stated, and no bonus at this size.` : `${formatMm(held.value)} stated + ${formatMm(extra)} bonus at this size.`
  const off = made.off < 5e-4 ? 'The bore is where it should be' : `The bore is ${mm(made.off)} off at the far end`
  return [
    { head: `⌀${formatMm(zone)} zone`, body: `${sum} The axis has to stay in the blue pin.`, about: 'zone' },
    { head: passes ? 'Passes inspection' : 'Fails inspection', body: `${off}, and ${formatMm(zone / 2)} is allowed. That leaves a wall of ${mm(Number(wall.toFixed(3)))}.`, about: passes ? 'lean' : 'loose' },
  ]
}

/** What the shop writes back about the worst rail that the drawing allows. */
export function railVerdict(verdict: Verdict, { part }: Names, { machine }: RailPlan): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'min-wall') throw new Error(`A rail has no words for "${worst?.type ?? 'nothing'}"`)
  const [limit, off] = [worst.limit, mm(offOf(worst.state))]
  const made = `The worst ${part} that this drawing lets through: the smallest outside, and a ⌀${mm(worst.state.size)} bore that has drifted ${off}.`
  if (outcome === 'jams') return { title: machine.says.leaks?.title ?? '', tone: 'bad', lines: [made, `Its wall is ${mm(limit + margin)}, and it needs ${mm(limit)}.`] }
  if (outcome === 'wasteful') {
    const bad = rejected?.kind === 'cylinders' ? rejected.cylinders[0] : undefined
    return {
      title: 'They hold, but it is wasteful', tone: 'fair',
      lines: [`Every ${part} that passes holds the pressure.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${bad ? ` This one has a ⌀${mm(bad.size)} bore that is ${mm(offOf(bad))} off, and it holds too.` : ''}`],
    }
  }
  return { title: machine.says.works?.title ?? '', tone: 'good', lines: [made, margin < 5e-4 ? `Its wall is ${mm(limit)}, exactly what is needed, and no good ${part} is wasted.` : `Its wall is ${mm(limit + margin)}, so there is ${mm(margin)} to spare.`] }
}

/** Why a rail does not show that a shop's drawing has a fault. */
export function railNot(shop: string, fault: Fault, { passes, works }: Trial, wall: number): string {
  const thick = mm(Number(wall.toFixed(3)))
  if (fault === 'unsafe') {
    if (passes) return `Your rail gets past ${shop}, but its wall is ${thick}, and that holds.`
    return works ? `${shop} turns your rail down, and with a wall of ${thick} it would hold anyway.` : `${shop} turns your rail down, so it never reaches the engine.`
  }
  if (!passes) return `Your rail would burst, so ${shop} is right to turn it down.`
  return works ? `${shop} accepts your rail, so it is not scrapped.` : `${shop} accepts your rail, and it would burst. It is not a good one.`
}

/** One line under the picture for each step of the release. */
export function railStepWords(step: ReleaseStep, { part }: Names, { letters, machine }: RailPlan): string {
  switch (step.kind) {
    case 'seat': {
      const stopped = `${6 - step.left} of its 6 movements`
      if (step.datum === letters.axis) return `The ${part} lies down in two V-blocks, which find axis ${step.datum}. That stops ${stopped}.`
      if (step.datum === letters.end) return `Its end comes up against the stop, datum ${step.datum}. That makes ${stopped} stopped.`
      return `It rolls until its feet are level on the bar, datum ${step.datum}. That makes ${stopped} stopped.`
    }
    case 'wall': return `Inspection passes this one, because its bore just stays in the zone. The wall is ${mm(step.wall)} at the thinnest.`
    case 'work': return machine.says[step.margin < -1e-6 ? 'leaks' : 'works']?.line ?? ''
    case 'wall-section': return step.margin < -1e-6 ? `Cut open. Where the bore has drifted furthest, the wall is ${mm(-step.margin)} too thin.`
      : step.margin < 5e-4 ? 'Cut open. Where the bore has drifted furthest, the wall is exactly as thick as it must be.'
      : `Cut open. Where the bore has drifted furthest, the wall still has ${mm(step.margin)} to spare.`
    case 'scrap': return 'This one would hold too. But its bore is outside the zone, so inspection scraps it.'
    default: throw new Error(`There are no words for "${step.kind}" on a rail`)
  }
}
