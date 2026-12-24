import {
  bonus, boreHold, controlsOn, featureBounds, type Part, type ReleaseStep, requireFeature, type Verdict, zoneDiameter,
} from '../../engine'
import { formatLimits, formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { axisFrames } from '../../stage/example'
import { capital, mm, type Note, scrapShare, seatWords, sentBack, type ShopNote } from '../words'
import { type BoreView, restLimits } from './bore-live'
import { sidesNote } from './edge-words'
import { bodyNotes } from './holes-words'
import { thicknessWords } from './thickness'
import type { BorePlan } from './types'

/** What the locked frames and sizes allow on the rest of the part. */
function restNotes(part: Part, { body, letters }: BorePlan, view: Exclude<BoreView, 'place' | 'lean'>): Note[] {
  const limits = restLimits(part)
  if (view === 'boss' && limits.boss) {
    const { size, height } = limits.boss
    return [{
      head: `⌀${formatMm(size.min)} to ⌀${formatMm(size.max)}`, about: 'lengths',
      body: `At ⌀${formatMm(size.max)} the boss has to be perfectly round and straight.${height ? ` It is ${formatMm(height.min)} to ${formatMm(height.max)} tall.` : ''}`,
    }]
  }
  if (view === 'flange' && limits.flange) {
    const { size } = limits.flange
    return [{ head: `⌀${formatMm(size.min)} to ⌀${formatMm(size.max)}`, body: `The middle of the flange stays within ${formatMm(limits.off / 2)} of axis ${letters.axis ?? ''}, any way.`, about: 'outline' }]
  }
  if (view === 'sides') return [sidesNote(limits, { x: letters.end ?? '', y: letters.long ?? '', z: letters.face ?? '' })]
  if (body.form === 'housing') return bodyNotes(part, view === 'face' ? 'face' : 'outline')
  return [{ head: `Square within ${formatMm(limits.square)}`, body: `The shoulder stays between two flat planes this far apart, square to axis ${letters.axis ?? ''}.${thicknessWords(part)}`, about: 'face' }]
}

/** What to write on the paper tags beside the part while the player edits. */
export function boreNotes(part: Part, feature: string, size: number, plan: BorePlan, view: BoreView = 'place'): Note[] {
  if (view !== 'place' && view !== 'lean') return restNotes(part, plan, view)
  const pattern = requireFeature(part, feature, 'cylinders')
  const controls = controlsOn(part, feature)
  const hold = boreHold(part, feature)
  const { position, perpendicularity } = axisFrames(part, feature)
  const { letters } = plan
  const loose = (head: string, body: string): Note => ({ head, body, about: 'loose' })
  if (!controls.length) return [loose('Loose bore', 'Nothing says where the bore is yet, so the shop can put it anywhere.')]
  if (controls.every((c) => c.target.attach === 'surface')) return [loose('On the surface', 'This frame points at the wall of the bore, so it does not control the axis.')]
  if (!position) {
    if (!perpendicularity) return [loose('Holds nothing', 'The standard dropped this control in 2018, so the bore can still be anywhere.')]
    return [hold.square
      ? loose('Square, not placed', `The bore is square to ${perpendicularity.datums.map((d) => d.letter).join('')} within ⌀${formatMm(zoneDiameter(pattern, perpendicularity, size))}, but it can be anywhere.`)
      : loose('Nothing to be square to', 'The frame names no datum that the bore could be square to, so it can lean and be anywhere.')]
  }

  const extra = bonus(pattern, position, size)
  const round = hold.zone === 'round'
  const sum = !position.modifier ? `${formatMm(position.value)} at every bore size.`
    : extra < 5e-4 ? `${formatMm(position.value)} stated, and no bonus at this size.`
    : `${formatMm(position.value)} stated + ${formatMm(extra)} bonus.`
  const zone: Note = { head: `${round ? '⌀' : ''}${formatMm(zoneDiameter(pattern, position, size))} zone`, body: `${sum} ${round ? 'The axis stays in the blue pin.' : ''}`.trim(), about: 'zone' }

  const named = [...new Set(position.datums.map((d) => d.letter))]
  const { free } = hold
  const wrong = !named.length ? loose('Held to nothing', 'With no datum the zone can be anywhere, and the bore goes with it.')
    : free.length > 1 ? loose('Zone not placed', `Nothing in the frame says how far ${letters.axis ? `the bore is from axis ${letters.axis}` : 'in the bore is'}, so the zone can slide any way.`)
    : free.length === 1 ? loose(`Can slide along ${(free[0] === 'x' ? letters.long : letters.end) ?? ''}`, `Nothing in the frame stops the zone from moving along ${(free[0] === 'x' ? letters.long : letters.end) ?? ''}, so the bore can too.`)
    : !round ? loose('Held one way only', 'The zone is two flat planes. The axis can slide along them.')
    : !hold.square ? loose('Free to lean', 'Nothing holds the bore square.') : undefined
  if (wrong) return [zone, wrong]
  if (view === 'lean') {
    return [zone, perpendicularity
      ? { head: `Lean of ${formatMm(zoneDiameter(pattern, perpendicularity, size))} at most`, body: 'Perpendicularity keeps the two ends of the axis this close, seen from above.', about: 'lean' }
      : { head: 'Free to lean inside', body: 'Both ends of the axis stay in the blue pin, so it can lean from one side to the other.', about: 'lean' }]
  }
  if (plan.body.form === 'housing') return [zone, { head: 'Held in place', body: `${named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1) ?? ''} say` : `${named.join('')} says`} where the zone is. The axis can be ${formatMm(zoneDiameter(pattern, position, size) / 2)} off, any way.`, about: 'held' }]

  const { outer } = featureBounds(pattern, position)
  const at = [pattern.size.max, pattern.size.min].find((s) => Math.abs(s + zoneDiameter(pattern, position, s) - outer.diameter) < 1e-9) ?? pattern.size.max
  return [zone, { head: `Never past ⌀${formatMm(outer.diameter)}`, body: `${capital(outer.name)}: ⌀${formatMm(at)} plus ${formatMm(zoneDiameter(pattern, position, at))}. All metal outside it is safe.`, about: 'boundary' }]
}

const furthest = (ends: readonly (readonly [number, number])[]) => Math.max(...ends.map((e) => Math.hypot(...e)))

/** What the shop writes back after making the worst part the drawing allows. */
export function boreVerdict(verdict: Verdict, { part }: Names): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'max-offset' && worst?.type !== 'min-wall') throw new Error(`A bore has no words for "${worst?.type ?? 'nothing'}"`)
  const { size, ends } = worst.state
  const off = mm(furthest(ends))
  const exact = margin < 5e-4
  const walled = worst.type === 'min-wall'

  if (outcome === 'jams') {
    return {
      title: `Fails by ${mm(-margin)}`, tone: 'bad',
      lines: walled
        ? [`We made this ${part} to your drawing: the smallest boss, and a ⌀${mm(size)} bore that is ${off} off its axis.`, `That leaves a wall of ${mm(worst.limit + margin)}, and it must be ${mm(worst.limit)}.`]
        : [`We made this ${part} to your drawing. Its bore is ⌀${mm(size)}, and the axis is ${mm(worst.limit - margin)} off.`, `Only ${mm(worst.limit)} is allowed.`],
    }
  }
  if (outcome === 'wasteful') {
    const bad = rejected?.kind === 'cylinders' ? rejected.cylinders[0] : undefined
    return {
      title: 'Good, but wasteful', tone: 'fair',
      lines: [`Every ${part} you accept works.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${bad ? ` This one is only ${mm(furthest(bad.ends))} off, yet that is outside your zone.` : ''}`],
    }
  }
  return {
    title: 'They all work', tone: 'good',
    lines: walled
      ? [`We made the worst ${part} you allow: the smallest boss, and a ⌀${mm(size)} bore that is ${off} off.`, exact ? `Its wall is ${mm(worst.limit)}, exactly what is needed, and no good ${part} is wasted.` : `Its wall is ${mm(worst.limit + margin)}, so there is ${mm(margin)} to spare.`]
      : [`We made the worst ${part} you allow. Its axis is ${mm(worst.limit - margin)} off.`, exact ? `That is all that is allowed, and no good ${part} is wasted.` : `That leaves ${mm(margin)} to spare.`],
  }
}

/** One line under the picture for each step of the release. */
export function boreStepWords(step: ReleaseStep, names: Names, { letters }: BorePlan): string {
  const { part } = names
  switch (step.kind) {
    case 'seat': {
      const stopped = `${6 - step.left} of its 6 movements`
      if (step.datum === letters.axis) return `A collet closes on the boss and finds axis ${step.datum}. That stops ${stopped}.`
      if (step.datum === letters.shoulder) return `The collet comes to rest on the shoulder, datum ${step.datum}. That makes ${stopped} stopped.`
      return step.datum === letters.face ? seatWords(step, names) : `The ${part} slides against datum ${step.datum}. That makes ${stopped} stopped.`
    }
    case 'offset': return `The worst ${part} you allow. Its axis is ${mm(step.offset)} from true position, and ${mm(step.limit)} is allowed.`
    case 'offset-section': return step.margin < -1e-6 ? `Cut open through the bore. The axis is ${mm(-step.margin)} outside the blue pin.`
      : step.margin < 5e-4 ? 'Cut open through the bore. The axis runs right along the edge of the blue pin.'
      : `Cut open through the bore. The axis is inside the blue pin, with ${mm(step.margin)} to spare.`
    case 'wall': return `The worst ${part} you allow. Its wall is ${mm(step.wall)} at the thinnest, and ${mm(step.limit)} is needed.`
    case 'wall-section': return step.margin < -1e-6 ? `Cut open where the wall is thinnest. It is ${mm(-step.margin)} too thin.`
      : step.margin < 5e-4 ? 'Cut open where the wall is thinnest. It is exactly as thick as it must be.'
      : `Cut open where the wall is thinnest. There is ${mm(step.margin)} to spare.`
    case 'scrap': return 'This one works too, but it does not meet your drawing, so it is scrapped.'
    default: throw new Error(`There are no words for "${step.kind}" on a bore`)
  }
}

/** One sentence under the example in the handbook. */
export function boreExampleWords(part: Part, feature: string, size: number, plan: BorePlan): string {
  const [zone, second] = boreNotes(part, feature, size, plan)
  const reaches = requireFeature(part, feature, 'cylinders')
  const { position } = axisFrames(part, feature)
  if (plan.body.form === 'housing' || !position) return `${zone?.head ?? ''}. ${zone?.body ?? ''}`
  const reach = size + zoneDiameter(reaches, position, size)
  return `A ⌀${formatMm(size)} bore can reach out to ⌀${formatMm(Number(reach.toFixed(3)))}. ${second?.head ?? ''}, at any size from ${formatLimits(reaches.size)}.`
}
