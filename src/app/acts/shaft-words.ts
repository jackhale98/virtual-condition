import { controlsOn, indicatorMovement, type Part, readingFor, type ReleaseStep, requireFeature, turnedFrames, turnedHold, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { shaftParts } from '../../stage/shaft-example'
import { mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import type { ShaftView } from './shaft-live'

/** What to write on the paper tags beside the shaft while the player edits. */
export function shaftNotes(part: Part, feature: string, view: ShaftView = 'surface'): Note[] {
  const { size, runout, lengths } = shaftParts(part, feature)
  const both = part.seating[0] ?? ''
  if (view === 'journals') return [{ head: `Journals within ${formatMm(runout)}`, body: `Each one runs true to the axis that the two make together, ${both}. They are ⌀${formatMm(size.min)} to ⌀${formatMm(size.max)}.`, about: 'journals' }]
  if (view === 'lengths') return [{ head: 'Lengths', body: `The surface is ${formatMm(lengths.surface.min)} to ${formatMm(lengths.surface.max)} long, and each journal ${formatMm(lengths.journal.min)} to ${formatMm(lengths.journal.max)}.`, about: 'lengths' }]

  return surfaceNotes(part, feature)
}

/** What the player's own frames do to one surface that turns. */
export function surfaceNotes(part: Part, feature: string): Note[] {
  const both = part.seating[0] ?? ''
  const { ring, whole, form, free } = turnedHold(part, feature)
  const limits = requireFeature(part, feature, 'turned').size
  const taper = formatMm(Math.min((limits.max - limits.min) / 2, form ?? Infinity))
  if (ring === undefined && whole === undefined) {
    if (form !== undefined) return [
      { head: `Even within ${formatMm(form)}`, body: `The surface has to fit between two sleeves around one axis, with ${formatMm(form)} between them. They go wherever the surface goes.`, about: 'zone' },
      { head: 'Held to nothing', body: `Its shape is good by itself. Nothing says that it has to turn about ${both}.`, about: 'loose' },
    ]
    return [controlsOn(part, feature).length
      ? { head: 'Nothing to check', body: 'Nobody can measure this frame as the shaft turns, so it holds nothing here.', about: 'loose' }
      : { head: 'Loose surface', body: 'Only its size is controlled, so it can wobble as far as it likes when the shaft turns.', about: 'loose' }]
  }
  const zone: Note = whole !== undefined
    ? { head: `Moves ${formatMm(whole)} at most`, body: `The whole surface stays between two round sleeves. Wobble and taper share that space.${ring !== undefined && ring < whole ? ` One ring by itself may move ${formatMm(ring)}.` : ''}`, about: 'zone' }
    : { head: `Each ring moves ${formatMm(ring ?? 0)}`, body: `Every ring has a space of its own, so the radius may still taper by ${taper}.${form !== undefined ? ' The cylindricity frame allows no more than that.' : ''}`, about: 'zone' }
  return [zone, free.length
    ? { head: 'Held to nothing', body: 'With no datum there is no axis to turn about, so the surface can sit anywhere.', about: 'loose' }
    : { head: `Turns about ${both}`, body: 'Both journals together make this axis.', about: 'held' }]
}

/** What the shop writes back after making the worst shaft the drawing allows. */
export function shaftVerdict(verdict: Verdict, drawing: Part, feature: string, { part, mate }: Names): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'max-fim') throw new Error(`A shaft has no words for "${worst?.type ?? 'nothing'}"`)
  const { over, limit, sections } = worst
  const moves = indicatorMovement(sections, over)
  const ring = indicatorMovement(sections, 'any-one-section')
  if (outcome === 'jams') {
    // When no ring moves too far, the change in size from end to end is what does it.
    const tapered = over === 'whole-surface' && ring <= limit + 1e-6
    return {
      title: `Fails by ${mm(-margin)}`, tone: 'bad',
      lines: [
        tapered ? `We made this ${part} to your drawing. No ring moves more than ${mm(ring)}, but one end is larger than the other.` : `We made this ${part} to your drawing, and turned it in its bearings.`,
        `Its surface moves ${mm(moves)} against the ${mate}, and only ${mm(limit)} is allowed.`,
      ],
    }
  }
  if (outcome === 'wasteful') {
    const broken = rejected?.kind === 'turned' ? turnedFrames(drawing, feature).flatMap(({ kind, value }) => {
      const reading = readingFor(kind, rejected.sections)
      return reading > value + 5e-4 ? [{ kind, value, reading }] : []
    })[0] : undefined
    const own = rejected?.kind === 'turned' ? indicatorMovement(rejected.sections, over) : 0
    const less = broken && Math.abs(broken.reading - own) < 5e-4
    return {
      title: 'Runs true, but wasteful', tone: 'fair',
      lines: [
        `Every ${part} you accept runs true enough for the ${mate}.`,
        `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${!broken ? '' : less
          ? ` This one moves ${mm(own)}, which is fine for the ${mate}, but you allow only ${mm(broken.value)}.`
          : ` This one moves ${mm(own)} at the ${mate}, but ${mm(broken.reading)} over its whole length, and you allow ${mm(broken.value)}.`}`,
      ],
    }
  }
  return {
    title: 'It runs true', tone: 'good',
    lines: [
      `We made the worst ${part} you allow, and its surface moves ${mm(moves)} against the ${mate}.`,
      margin < 5e-4 ? `That is all that is allowed, and no good ${part} is wasted.` : `That leaves ${mm(margin)} to spare.`,
    ],
  }
}

/** One line under the picture for each step of the release. */
export function shaftStepWords(step: ReleaseStep, { part, mate }: Names): string {
  switch (step.kind) {
    case 'seat': return `The ${part} settles in its bearings, which find the axis ${step.datum}. That stops ${6 - step.left} of its 6 movements, and it can still turn.`
    case 'indicate': return step.over === 'itself'
      ? `Checked to your drawing. Turned about its own axis, the whole surface is even within ${mm(step.reading)}. You allow ${mm(step.allowed)}.`
      : step.over === 'whole-surface'
      ? `Checked to your drawing. The indicator travels along the whole surface and moves ${mm(step.reading)}. You allow ${mm(step.allowed)}.`
      : `Checked to your drawing. The indicator starts again at each ring and moves ${mm(step.reading)}. You allow ${mm(step.allowed)}.`
    case 'turn': return `Now it turns against the ${mate}. Its surface moves ${mm(step.movement)}, and ${mm(step.limit)} is allowed.`
    case 'turn-section': return step.margin < -1e-6 ? `Cut open along the axis. It moves ${mm(-step.margin)} too much.`
      : step.margin < 5e-4 ? 'Cut open along the axis. It moves exactly as much as allowed.'
      : `Cut open along the axis. There is ${mm(step.margin)} to spare.`
    case 'scrap': return `This one runs true at the ${mate} too, but it does not meet your drawing, so it is scrapped.`
    default: throw new Error(`There are no words for "${step.kind}" on a shaft`)
  }
}
