import { indicatorMovement, type Part, type ReleaseStep, runoutFrames, type Section, type TurnResult, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Kit } from '../../parts/machines/kit'
import type { Names } from '../../puzzle/load'
import { fateOf } from '../../stage/rotor-film'
import type { RotorPlan } from '../../stage/rotor-shape'
import { capital, listed, mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { journalsOf, JOURNALS, REST } from './rotor-live'
import { surfaceNotes } from './shaft-words'

export const called = (feature: string) => feature.replaceAll('-', ' ')

/** What to write on the paper tags beside the shaft while the player edits. */
export function rotorNotes(part: Part, view: string, { general, axis }: RotorPlan): Note[] {
  if (view === JOURNALS) {
    const { size, runout } = journalsOf(part)
    return [{ head: `Journals within ${formatMm(runout)}`, body: `Each one runs true to the axis that the two make together, ${axis}. They are ⌀${formatMm(size.min)} to ⌀${formatMm(size.max)}.`, about: 'journals' }]
  }
  if (view === REST) return [{ head: `Within ${formatMm(general)}`, body: `The general note holds every surface without a frame of its own, and so it holds the lengths too. Each one can be ${formatMm(general / 2)} out or in.`, about: 'lengths' }]
  return surfaceNotes(part, view)
}

/** What each of the player's surfaces did, on the worst shaft that was made. */
type Need = { feature: string; margin: number; limit: number; over: TurnResult['over']; sections: readonly Section[] }
const needsOf = ({ needs = [] }: Verdict): Need[] => needs.map(({ feature, margin, worst }) => {
  if (worst.type !== 'max-fim') throw new Error(`A shaft has no words for "${worst.type}"`)
  return { feature, margin, limit: worst.limit, over: worst.over, sections: worst.sections }
})

/** Why one surface did not do its job. */
function missed({ feature, limit, over, sections }: Need, { runsIn = {} }: Kit): string {
  const against = runsIn[feature]?.called ?? 'part around it'
  const moves = indicatorMovement(sections, over)
  const ring = indicatorMovement(sections, 'any-one-section')
  // When no ring moves too far, the change in size from end to end is what does it.
  return over === 'whole-surface' && ring <= limit + 1e-6
    ? `No ring of the ${called(feature)} moves more than ${mm(ring)}. But one end is larger than the other, so along all of it that makes ${mm(moves)}. The ${against} allows ${mm(limit)}.`
    : `The ${called(feature)} moves ${mm(moves)} ${over === 'any-one-section' ? 'under' : 'in'} the ${against}, which allows ${mm(limit)}.`
}

/** Why inspection turned down a surface that would have done its job. */
function turnedDown(drawing: Part, { feature, over }: Need, sections: readonly Section[], { runsIn = {} }: Kit): string {
  const own = indicatorMovement(sections, over)
  const broken = runoutFrames(drawing, feature).flatMap(({ kind, value }) => {
    const reading = indicatorMovement(sections, kind === 'circular' ? 'any-one-section' : 'whole-surface')
    return reading > value + 5e-4 ? [{ value, reading }] : []
  })[0]
  if (!broken) return ''
  const against = runsIn[feature]?.called ?? 'part around it'
  return Math.abs(broken.reading - own) < 5e-4
    ? ` On this one the ${called(feature)} moves ${mm(own)}, which is fine for the ${against}, but you allow only ${mm(broken.value)}.`
    : ` On this one the ${called(feature)} moves ${mm(own)} under the ${against}, but ${mm(broken.reading)} over its whole length, and you allow ${mm(broken.value)}.`
}

/** What the shop writes back after making the worst shaft the drawing allows. */
export function rotorVerdict(verdict: Verdict, drawing: Part, { part }: Names, { machine }: Pick<RotorPlan, 'machine'>): ShopNote {
  const { outcome, margin = 0, score = 0, rejectedPart } = verdict
  if (outcome === 'sent-back') return sentBack(verdict, (hit) => {
    const on = hit.feature ?? drawing.controls.find((c) => c.id === hit.control)?.target.feature
    return on && called(on)
  })
  const needs = needsOf(verdict)
  if (outcome === 'jams') {
    const { title = '' } = machine.says[fateOf(needs, machine)] ?? {}
    return { title, tone: 'bad', lines: [`We made this ${part} to your drawing, and inspection passed it.`, ...needs.filter((n) => n.margin < -1e-6).map((n) => missed(n, machine))] }
  }
  if (outcome === 'wasteful') {
    const need = needs.find((n) => n.feature === rejectedPart?.feature)
    const state = need && rejectedPart?.made[need.feature]
    return {
      title: 'The pump is safe, but it is wasteful'.replace('pump', machine.name), tone: 'fair',
      lines: [`Every ${part} you accept runs as it should.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${state?.kind === 'turned' ? turnedDown(drawing, need as Need, state.sections, machine) : ''}`],
    }
  }
  return {
    title: machine.says.works?.title ?? '', tone: 'good',
    lines: [
      `On the worst ${part} you allow, ${listed(needs.map((n) => `the ${called(n.feature)} moves ${mm(indicatorMovement(n.sections, n.over))}`))}.`,
      margin < 5e-4 ? `That is no more than each can take, and no good ${part} is wasted.` : `That leaves ${mm(margin)} to spare.`,
    ],
  }
}

/** One line under the picture for each step of the release. */
export function rotorStepWords(step: ReleaseStep, { part }: Names, { machine }: Pick<RotorPlan, 'machine'>): string {
  switch (step.kind) {
    case 'seat': return `The ${part} settles in its bearings, which find the axis ${step.datum}. That stops ${6 - step.left} of its 6 movements, and it can still turn.`
    case 'indicate': return step.over === 'whole-surface'
      ? `The indicator travels along the whole ${called(step.feature ?? 'surface')} and moves ${mm(step.reading)}. You allow ${mm(step.allowed)}.`
      : `The indicator stands on one ring of the ${called(step.feature ?? 'surface')} and moves ${mm(step.reading)}. You allow ${mm(step.allowed)}, and it starts again at every ring.`
    case 'work': return machine.says[fateOf(step.needs ?? [], machine)]?.line ?? ''
    case 'turn-each': {
      const bad = step.needs.filter((n) => n.margin < -1e-6)
      if (bad.length) return `Cut open along the axis. ${capital(listed(bad.map((n) => `the ${called(n.feature)} moves ${mm(-n.margin)} too much`)))}.`
      return step.margin < 5e-4 ? 'Cut open along the axis. No surface moves more than it may.' : `Cut open along the axis. Every surface has at least ${mm(step.margin)} to spare.`
    }
    case 'scrap': return `This one would run just as well, but it does not meet your drawing, so it is scrapped.`
    default: throw new Error(`There are no words for "${step.kind}" on this shaft`)
  }
}
