import {
  bonus, controlsOn, featureBounds, firstSegment, outsideZone, type Part, patternHold, type ReleaseStep, requireFeature, type Verdict, zoneDiameter,
} from '../engine'
import { formatMm } from '../drawing/format'
import type { Names } from '../puzzle/load'
import { axisFrames, bodyLimits } from '../stage/example'

export type Note = { head: string; body: string; about: 'zone' | 'boundary' | 'loose' | 'lean' | 'outline' | 'face' }

/** What the as-made rules are varying: size and place, size and lean, or the rest of the part. */
export type View = 'place' | 'lean' | 'body'

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function bodyNotes(part: Part): Note[] {
  const { face, outside, inside } = bodyLimits(part)
  const notes: Note[] = []
  if (outside + inside > 0) {
    notes.push({
      head: outside === inside ? `${formatMm(outside)} in or out` : `${formatMm(outside)} out, ${formatMm(inside)} in`,
      body: `Profile ${formatMm(outside + inside)} is the whole band${outside === inside ? ', half on each side of the true outline' : ''}.`,
      about: 'outline',
    })
  }
  if (face > 0) notes.push({ head: `Flat within ${formatMm(face)}`, body: 'The face can bow, dip or ripple between two flat planes this far apart.', about: 'face' })
  return notes
}

/** What to write on the paper tags beside the part while the player edits. */
export function boundsNotes(part: Part, featureId: string, size: number, view: View = 'place'): Note[] {
  if (view === 'body') return bodyNotes(part)
  const pattern = requireFeature(part, featureId, 'cylinders')
  const hold = patternHold(part, featureId)
  const controls = controlsOn(part, featureId)
  const position = controls.find((c) => c.characteristic === 'position' && c.target.attach === 'size')
  const { perpendicularity } = axisFrames(part, featureId)
  const upright = perpendicularity && zoneDiameter(pattern, perpendicularity, size)
  const [total, stated] = [pattern.centers.length, pattern.statedCount]
  const notes: Note[] = []
  const loose = (head: string, body: string) => { notes.push({ head, body, about: 'loose' }) }

  if (position) {
    const segment = firstSegment(position)
    const extra = bonus(pattern, segment, size)
    const sum = !segment.modifier ? `${formatMm(segment.value)} at every hole size.`
      : extra < 5e-4 ? `${formatMm(segment.value)} stated, and no bonus at this size.`
      : `${formatMm(segment.value)} stated + ${formatMm(extra)} bonus.`
    notes.push({
      head: `${hold.located === 'round' ? '⌀' : ''}${formatMm(zoneDiameter(pattern, segment, size))} zone`,
      body: `${sum} ${hold.located === 'round' ? 'Each axis stays in its blue pin.' : ''}`.trim(),
      about: 'zone',
    })
    if (hold.located === 'round') {
      const { inner } = featureBounds(pattern, segment)
      const from = [pattern.size.min, pattern.size.max].find((s) => Math.abs(s - zoneDiameter(pattern, segment, s) - inner.diameter) < 1e-9) ?? pattern.size.min
      if (inner.diameter > 0) {
        notes.push({
          head: `⌀${formatMm(inner.diameter)} always clear`,
          body: `${capital(inner.name)}: ⌀${formatMm(from)} less ${formatMm(zoneDiameter(pattern, segment, from))}.`,
          about: 'boundary',
        })
      }
    }
  }

  if (stated > total) loose('Too many holes', `The callout says ${stated}, but the ${part.id.replaceAll('-', ' ')} has ${total} holes.`)
  else if (controls.length && stated < total) loose(`Only ${stated} of ${total} held`, 'The callout reaches no further, so the shop can put the rest anywhere.')
  else if (!controls.length) loose('Loose holes', 'Nothing holds the holes yet, so the shop can put them anywhere.')
  else if (controls.some((c) => c.target.attach === 'surface')) loose('On the surface', 'This frame points at the wall of a hole, so it does not control the axis.')
  else if (hold.located === 'no' && hold.square === 'no') loose('Nothing to be square to', 'The frame names no face as a datum, so each hole can lean, and it can be anywhere.')
  else if (hold.located === 'no' && hold.square === 'one-way') loose('Held one way only', 'Without ⌀ the zone is two flat planes. Each hole can lean along them, and it can be anywhere.')
  else if (hold.located === 'no') loose('Square, not placed', `Each hole is square to the face within ⌀${formatMm(upright ?? 0)}, but it can be anywhere.`)
  else if (hold.located === 'one-way') loose('Held one way only', 'The zone is two flat planes. Each axis can slide along them.')
  if (controls.length && stated >= total && hold.located !== 'no' && hold.square === 'no') loose('Free to lean', 'Nothing holds the holes square to the face.')
  // What is loose matters most, so it is never crowded out by the numbers.
  const wrong = notes.filter((n) => n.about === 'loose')
  if (view === 'lean' && !wrong.length) {
    const lean: Note = upright !== undefined
      ? { head: `Lean of ${formatMm(upright)} at most`, body: 'Perpendicularity keeps the two ends of each axis this close, seen from above.', about: 'lean' }
      : { head: 'Free to lean inside', body: 'Both ends of each axis stay in the blue pin, so it can lean from one side to the other.', about: 'lean' }
    return [...notes.filter((n) => n.about === 'zone'), lean]
  }
  return wrong.length ? [...notes.filter((n) => n.about === 'zone'), ...wrong].slice(0, 2) : notes
}

export type ShopNote = { title: string; tone: 'good' | 'fair' | 'bad'; lines: string[] }

/** The most places a small number needs, so that a miss of 0.001 is not rounded away. */
const mm = (value: number) => formatMm(Math.abs(value) < 5e-4 ? 0 : value)

/** What the shop writes back after making the worst part the drawing allows. */
export function verdictNote(verdict: Verdict, drawing: Part, featureId: string, { part, mate }: Names): ShopNote {
  const { outcome, rules, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') {
    const [first] = rules
    if (!first) throw new Error('A drawing was sent back without a reason')
    const lines = [...new Map(rules.map((r) => [r.rule, [r.message, r.detail].filter(Boolean).join(' ')])).values()]
    return first.kind === 'unsupported'
      ? { title: 'The game can’t judge this yet', tone: 'fair', lines: [...lines, 'It may well be good practice. Try another way for now.'] }
      : { title: 'Sent back', tone: 'bad', lines: lines.slice(0, 2) }
  }
  if (worst?.type !== 'assembles') throw new Error(`There are no words for "${worst?.type ?? 'nothing'}" yet`)
  const [hole, pin] = [worst.holes[0], worst.pins[0]]
  const off = (state = hole) => mm(Math.hypot(...(state?.ends[0] ?? [0, 0])))
  const made = `Its holes are ⌀${mm(hole?.size ?? 0)}, each ${off()} off true position.`

  if (outcome === 'jams') {
    return {
      title: `Fails by ${mm(-margin)}`, tone: 'bad',
      lines: [`We made this ${part} to your drawing. ${made}`, `The ${mate}s are ⌀${mm(pin?.size ?? 0)} and ${off(pin)} off the other way, as their drawing allows. The ${part} stops on top of them.`],
    }
  }
  if (outcome === 'wasteful') {
    const scrapped = Math.max(1, Math.round((1 - score) * 100))
    const pattern = requireFeature(drawing, featureId, 'cylinders')
    const position = controlsOn(drawing, featureId).find((c) => c.characteristic === 'position')
    const outside = rejected?.kind === 'cylinders' && position ? outsideZone(pattern, firstSegment(position), rejected.cylinders) : 0
    return {
      title: 'Fits, but wasteful', tone: 'fair',
      lines: [
        `Every ${part} you accept drops on.`,
        `But inspection scrapped ${scrapped} of every 100 good ones.${outside > 5e-4 ? ` This one fits, yet a hole is ${mm(outside)} outside your zone.` : ''}`,
      ],
    }
  }
  return {
    title: 'They all fit', tone: 'good',
    lines: [
      `We made the worst ${part} you allow. ${made}`,
      margin < 5e-4 ? `It just touches the worst ${mate}s and still drops on. No good ${part} is wasted.` : `It drops on with ${mm(margin)} to spare.`,
    ],
  }
}

/** One line under the picture for each step of the release. */
export function stepWords(step: ReleaseStep, { part, mate }: Names): string {
  switch (step.kind) {
    case 'seat': return `The ${part} settles on datum ${step.datum}. That stops ${6 - step.left} of its 6 movements.`
    case 'gauge': return `Fixed pins at your virtual condition, ⌀${mm(step.diameter)}, still enter every hole.`
    case 'assemble': return `The worst ${mate}s their drawing allows. The ${part} goes all the way down.`
    case 'clash': return `The worst ${mate}s their drawing allows. The ${part} stops on top of them.`
    case 'section': return step.margin < -5e-4 ? `Cut open where it is tightest. The overlap is ${mm(-step.margin)} on diameter.`
      : step.margin < 5e-4 ? `Cut open where it is tightest. Hole and ${mate} just touch.`
      : `Cut open where it is tightest. There is ${mm(step.margin)} to spare on diameter.`
    case 'scrap': return 'This one fits too, but it does not meet your drawing, so it is scrapped.'
  }
}

/** One line under the plate in the handbook, with the numbers for where its rule is now. */
export function exampleWords(slide: 'place' | 'lean' | 'size' | 'count', part: Part, featureId: string, size: number): string {
  const pattern = requireFeature(part, featureId, 'cylinders')
  const { position, perpendicularity } = axisFrames(part, featureId)
  if (slide === 'count') return `The callout covers ${pattern.statedCount} of ${pattern.centers.length} holes.`
  if (!position) throw new Error('This example needs a position frame')
  const zone = zoneDiameter(pattern, position, size)
  if (slide === 'place') return `The zone is ⌀${formatMm(zone)}, so the axis can be up to ${formatMm(zone / 2)} off, any way.`
  if (slide === 'lean') return `Position alone would allow a lean of ${formatMm(zone)}. Perpendicularity allows ${formatMm(perpendicularity ? zoneDiameter(pattern, perpendicularity, size) : zone)}.`
  const { inner } = featureBounds(pattern, position)
  const sum = position.modifier ? `${formatMm(position.value)} stated + ${formatMm(bonus(pattern, position, size))} bonus = ⌀${formatMm(zone)} zone.` : `⌀${formatMm(zone)} zone at every size.`
  return `${sum} Always clear: ⌀${formatMm(inner.diameter)}.`
}
