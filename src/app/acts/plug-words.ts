import { bonus, controlsOn, leanOf, type Part, type ReleaseStep, requireFeature, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import type { Kit } from '../../parts/machines'
import type { PlugBody } from '../../stage/plug-shape'
import { capital, mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { plugHold, plugLimits, type PlugView } from './plug-live'
import { thicknessWords } from './thickness'

/** What the round part is called, and whether the letters on it are known. */
export type PlugPlan = {
  body: PlugBody
  letters: Readonly<{ axis?: string; face?: string }>
  /** Such as rod or boss. */
  called: string
  /** What the part works in, if that stands on the bench too. */
  machine?: Kit | undefined
}

/** What the locked frames and sizes allow on the rest of the part. */
function restNotes(part: Part, feature: string, { called, letters }: PlugPlan, view: PlugView): Note[] {
  const limits = plugLimits(part, feature)
  const { min, max } = limits.length
  if (view === 'ends') {
    return [{ head: `${formatMm(min)} to ${formatMm(max)} long`, about: 'lengths', body: `Each end stays between two flat planes ${formatMm(limits.end)} apart, square to axis ${letters.axis ?? ''}.` }]
  }
  if (view === 'height') return [{ head: `${formatMm(min)} to ${formatMm(max)} tall`, about: 'lengths', body: `Measured from face ${letters.face ?? ''} to the top of the ${called}.` }]
  if (view === 'plate' && limits.plate) {
    return [{ head: `⌀${formatMm(limits.plate.min)} to ⌀${formatMm(limits.plate.max)}`, about: 'outline', body: `The middle of the plate stays within ${formatMm(limits.off / 2)} of the axis of the ${called}, any way.` }]
  }
  return [{ head: `Flat within ${formatMm(limits.face)}`, about: 'face', body: `Face ${letters.face ?? ''} stays between two flat planes this far apart.${thicknessWords(part)}` }]
}

/** What to write on the paper tags beside the part while the player edits. */
export function plugNotes(part: Part, feature: string, size: number, plan: PlugPlan, view: PlugView): Note[] {
  if (view !== 'shape' && view !== 'lean') return restNotes(part, feature, plan, view)
  const { called, letters, body } = plan
  const boss = body.form === 'boss'
  const pattern = requireFeature(part, feature, 'cylinders')
  const { straight, bend, upright, zone, outer } = plugHold(part, feature, size, boss)
  const loose = (head: string, says: string): Note => ({ head, body: says, about: 'loose' })
  const most = formatMm(pattern.size.max)

  const inside = (segment: Parameters<typeof bonus>[1], keeps: string): Note => {
    const extra = bonus(pattern, segment, size)
    const sum = !segment.modifier ? `${formatMm(segment.value)} at every size.` : extra < 5e-4 ? `${formatMm(segment.value)} stated, and no bonus at this size.` : `${formatMm(segment.value)} stated + ${formatMm(extra)} bonus.`
    return { head: `${segment.diameter ? '⌀' : ''}${formatMm(zone ?? 0)} zone`, body: `${sum} ${keeps}`, about: 'zone' }
  }
  const never = (by: string): Note[] => (outer ? [{ head: `Never past ⌀${formatMm(outer.diameter)}`, body: by, about: 'boundary' }] : [])

  if (!boss) {
    if (straight.by === 'axis') {
      return [inside(straight.segment, 'The axis stays in the blue pin.'), ...never(`${capital(outer?.name ?? '')}: ${straight.segment.modifier === 'M' ? `⌀${most} plus ${formatMm(straight.segment.value)}` : 'the size plus its zone'}. Rule #1 no longer keeps it inside ⌀${most}.`)]
    }
    const bends = bend < 5e-4 ? `At ⌀${formatMm(size)} it has to be perfectly straight.` : `At ⌀${formatMm(size)} it may bend by ${formatMm(bend)}.`
    if (straight.by === 'surface') {
      return [
        { head: `Straight within ${formatMm(straight.segment.value)}`, body: `Each line along the surface stays between two lines this far apart. ${bends}`, about: 'zone' },
        ...never(`This frame does not switch off Rule #1, so every ${called} still fits in a perfect ⌀${most}.`),
      ]
    }
    return [...never(`Rule #1: every ${called} fits in a perfect ⌀${most}, so the size limits its shape too.`), { head: bend < 5e-4 ? 'Perfectly straight' : `May bend by ${formatMm(bend)}`, body: bend < 5e-4 ? `${bends} A thinner one may bend a little.` : bends, about: 'lean' }]
  }

  const controls = controlsOn(part, feature)
  if (!controls.length) return [loose('Loose boss', 'Nothing on the drawing holds the boss upright, so it can lean any way.')]
  if (controls.every((c) => c.target.attach === 'surface')) return [loose('On the surface', 'This frame points at the side of the boss, so it does not hold the axis.')]
  if (!upright) return [loose('Nothing to be square to', 'The frame names no other face that the boss could be square to, so it can lean any way.')]
  const zoned = inside(upright.segment, upright.round ? 'The axis stays in the blue pin.' : 'The axis stays between two planes.')
  if (!upright.round) return [zoned, loose('Held one way only', 'The boss can still lean along the two planes.')]
  if (!controls.some((c) => c.characteristic === 'perpendicularity')) return [zoned, loose('Placed from nothing', `The rest of the plate is measured from the boss, and face ${letters.face ?? ''} does not say where it stands.`)]
  const at = outer && Math.abs(outer.diameter - pattern.size.max - upright.segment.value) < 1e-9 ? `⌀${most} plus ${formatMm(upright.segment.value)}` : 'the size plus its zone'
  return [zoned, ...never(`${capital(outer?.name ?? '')}: ${at}. All of the boss stays inside it, standing straight up from ${letters.face ?? ''}.`)]
}

/** The shape of one that was made, such as "⌀9.9 and bent by 0.2". */
function shaped({ size, bow = 0, lean }: { size: number; bow?: number | undefined; lean: number }): string {
  const off = [...(lean > 5e-4 ? [`leans by ${mm(lean)}`] : []), ...(bow > 5e-4 ? [`bent by ${mm(bow)}`] : [])]
  return `⌀${mm(size)}${off.length ? ` and ${off.join(', ')}` : ''}`
}

/** What the shop writes back after making the worst part the drawing allows. */
/** How it turned out for the machine that the part is in. */
const fateOf = (margin: number, play: boolean) => (margin > -1e-6 ? 'works' : play ? 'loose' : 'tight')

export function plugVerdict(verdict: Verdict, { part, mate }: Names, { called, body, machine }: PlugPlan): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  const title = (plain: string) => machine?.says[fateOf(margin, worst?.type === 'max-clearance')]?.title ?? plain
  const boss = body.form === 'boss'
  const its = boss ? `Its ${called} is` : 'It is'
  const exact = margin < 5e-4
  if (outcome === 'wasteful') {
    const bad = rejected?.kind === 'cylinders' ? rejected.cylinders[0] : undefined
    return {
      title: 'Fits, but wasteful', tone: 'fair',
      lines: [
        boss ? `The ${mate} goes down over every ${part} you accept.` : `Every ${part} you accept goes in.`,
        `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${bad ? ` This one is ${shaped({ ...bad, lean: boss ? leanOf(bad) : 0 })}. It fits, yet your drawing does not allow it.` : ''}`,
      ],
    }
  }
  if (worst?.type === 'max-clearance') {
    const [pin, hole] = [worst.pins[0]?.size ?? 0, worst.holes[0]?.size ?? 0]
    return outcome === 'jams'
      ? { title: title(`Too loose by ${mm(-margin)}`), tone: 'bad', lines: [`We made this ${part} ⌀${mm(pin)}, the smallest you allow.`, `The largest ${mate} has a ⌀${mm(hole)} hole, so there is ${mm(worst.clearance)} of play. Only ${mm(worst.limit)} is allowed.`] }
      : { title: title('They all fit'), tone: 'good', lines: [`Every ${part} you allow goes into every ${mate}.`, `None has more than ${mm(worst.clearance)} of play, and ${mm(worst.limit)} is allowed.`] }
  }
  if (worst?.type !== 'passes-through') throw new Error(`A pin or a boss has no words for "${worst?.type ?? 'nothing'}"`)
  const made = shaped({ ...worst.state, lean: boss ? leanOf(worst.state) : 0 })
  if (outcome === 'jams') {
    return {
      title: title(`Too tight by ${mm(-margin)}`), tone: 'bad',
      lines: [`We made this ${part} to your drawing. ${its} ${made}.`, `It needs an opening of ⌀${mm(worst.needs)}, and the ${mate} gives it ⌀${mm(worst.opening)}.`],
    }
  }
  return {
    title: title('They all fit'), tone: 'good',
    lines: [`We made the worst ${part} you allow. ${its} ${made}.`, exact ? `It needs exactly the ⌀${mm(worst.opening)} it gets, and no good ${part} is wasted.` : `It fits with ${mm(margin)} to spare.`],
  }
}

/** One line under the live example on a page of the handbook. */
export function plugExampleWords(part: Part, feature: string, size: number, { body, called }: PlugPlan, opening?: number): string {
  if (opening !== undefined) return `A ⌀${formatMm(size)} ${called} in a ⌀${formatMm(opening)} hole can move ${formatMm(opening - size)} from side to side.`
  const boss = body.form === 'boss'
  const { bend, upright, outer } = plugHold(part, feature, size, boss)
  const off = boss ? upright?.lean ?? 0 : bend
  const worst = outer?.diameter ?? size + off
  const does = off < 5e-4 ? `has to be perfectly ${boss ? 'upright' : 'straight'}` : `may ${boss ? 'lean' : 'bend'} by ${formatMm(off)}`
  return `At ⌀${formatMm(size)} it ${does}, so it needs a hole of ⌀${formatMm(size + off)}. ${worst - size - off < 5e-4 ? 'No other size needs more.' : `The worst one needs ⌀${formatMm(worst)}.`}`
}

/** One line under the picture for each step of the release. */
export function plugStepWords(step: ReleaseStep, { part, mate }: Names, { body, machine }: PlugPlan): string {
  const boss = body.form === 'boss'
  switch (step.kind) {
    case 'work': return machine?.says[fateOf(step.margin, true)]?.line ?? ''
    case 'enter': return machine && (step.margin < -1e-6 || machine.runs === 'entering') ? machine.says[fateOf(step.margin, false)]?.line ?? '' : step.margin < -1e-6
      ? boss ? `The worst ${part} you allow. The ${mate} stops before it reaches the face.` : `The worst ${part} you allow. It stops before it is all the way in.`
      : boss ? `The worst ${part} you allow. The ${mate} goes all the way down and sits flat.` : `The worst ${part} you allow. It goes all the way in.`
    case 'enter-section': return `Cut open. It needs ⌀${mm(step.needs)}, and the ${mate} gives it ⌀${mm(step.opening)}.`
    case 'assemble': return `The smallest ${part} you allow goes into the largest ${mate}.`
    case 'play': return `The ${part} can move ${mm(step.clearance)} from side to side, and ${mm(step.limit)} is allowed.`
    case 'play-section': return step.margin < -1e-6 ? `Cut open. There is ${mm(-step.margin)} too much room.` : step.margin < 5e-4 ? 'Cut open. This is all the room that is allowed.' : `Cut open. There could be ${mm(step.margin)} more room.`
    case 'scrap': return 'This one fits too, but it does not meet your drawing, so it is scrapped.'
    default: throw new Error(`There are no words for "${step.kind}" on a pin or a boss`)
  }
}
