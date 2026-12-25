import { indicatorMovement, type Part, readingFor, type ReleaseStep, type Section, turnedFrames, type TurnResult, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Kit } from '../../parts/machines/kit'
import type { Names } from '../../puzzle/load'
import { fateOf, type Moved } from '../../stage/rotor-film'
import type { RotorPlan, RotorSurface } from '../../stage/rotor-shape'
import { capital, listed, mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { exampleOf, journalsOf, JOURNALS, REST } from './rotor-live'
import { surfaceNotes } from './shaft-words'
import type { Chosen } from './types'

export const called = (feature: string) => feature.replaceAll('-', ' ')

/** What to write on the paper tags beside the shaft while the player edits. */
export function rotorNotes(part: Part, view: string, plan: RotorPlan, made: Chosen): Note[] {
  const { general, axis, machine } = plan
  if (view === JOURNALS) {
    const { size, runout } = journalsOf(part)
    return [{ head: `Journals within ${formatMm(runout)}`, body: `Each one runs true to the axis that the two make together, ${axis}. They are ⌀${formatMm(size.min)} to ⌀${formatMm(size.max)}.`, about: 'journals' }]
  }
  if (view === REST) return [{ head: `Within ${formatMm(general)}`, body: `The general note holds every surface without a frame of its own, and so it holds the lengths too. Each one can be ${formatMm(general / 2)} out or in.`, about: 'lengths' }]
  const notes = surfaceNotes(part, view)
  const surface = plan.surfaces.find((s) => s.feature === view)
  // What a printer prints says the most about its drum, so that takes the place of any second note.
  return machine.prints && surface ? [...notes.slice(0, 1), pageNote(part, surface, made, plan)] : notes
}

/** What the page in front of a drum shows, and why. */
function pageNote(part: Part, surface: RotorSurface, made: Chosen, { machine }: RotorPlan): Note {
  const { hold, movement: ring, taper } = exampleOf(part, surface.feature, made)
  const it = called(surface.feature)
  if (hold.free.length) return { head: 'Its page has bands', body: `Nothing holds this ${it} to the axis of its journals. It is off that axis as it turns, and every turn prints that again.`, about: 'print' }
  const movement = ring + taper
  const all = `This ${it} moves ${formatMm(Number(ring.toFixed(3)))} at every ring, and its radius changes by ${formatMm(Number(taper.toFixed(3)))} from end to end.`
  switch (fateOf([{ feature: surface.feature, margin: surface.limit - movement, movement, ring, limit: surface.limit }], machine)) {
    case 'works': return { head: 'Its page is clean', body: `${all} The page doesn’t show that.`, about: 'print' }
    case 'pale': return { head: 'Its page is pale on one side', body: `${all} The thinner end prints paler.`, about: 'print' }
    default: return { head: 'Its page has bands', body: `${all} Every turn prints that again.`, about: 'print' }
  }
}

/** What each of the player's surfaces did, on the worst shaft that was made. */
type Need = Moved & { over: TurnResult['over']; sections: readonly Section[] }
const needsOf = ({ needs = [] }: Verdict): Need[] => needs.map(({ feature, margin, worst }) => {
  if (worst.type !== 'max-fim') throw new Error(`A shaft has no words for "${worst.type}"`)
  return { feature, margin, limit: worst.limit, movement: indicatorMovement(worst.sections, worst.over), ring: indicatorMovement(worst.sections, 'any-one-section'), over: worst.over, sections: worst.sections }
})

/** Why one surface did not do its job. */
function missed({ feature, limit, over, ring, movement: moves }: Need, { runsIn = {} }: Kit): string {
  const against = runsIn[feature]?.called ?? 'part around it'
  if (runsIn[feature]?.touch === 'roller' && ring <= limit + 1e-6) return ring < 5e-4
    ? `The ${called(feature)} turns about its own axis, but its radius changes by ${mm(moves)} from end to end. The ${against} allows ${mm(limit)}.`
    : `The ${called(feature)} moves ${mm(ring)} at every ring, and its radius changes by ${mm(moves - ring)} from end to end. Together that makes ${mm(moves)}, and the ${against} allows ${mm(limit)}.`
  // When no ring moves too far, the change in size from end to end is what does it.
  return over === 'whole-surface' && ring <= limit + 1e-6
    ? `No ring of the ${called(feature)} moves more than ${mm(ring)}. But one end is larger than the other, so along all of it that makes ${mm(moves)}. The ${against} allows ${mm(limit)}.`
    : `The ${called(feature)} moves ${mm(moves)} ${{ lip: 'under', sleeve: 'in', roller: 'against' }[runsIn[feature]?.touch ?? 'sleeve']} the ${against}, which allows ${mm(limit)}.`
}

/** Why inspection turned down a surface that would have done its job. */
function turnedDown(drawing: Part, { feature, over }: Need, sections: readonly Section[], { runsIn = {} }: Kit): string {
  const own = indicatorMovement(sections, over)
  const broken = turnedFrames(drawing, feature).flatMap(({ kind, value }) => {
    const reading = readingFor(kind, sections)
    return reading > value + 5e-4 ? [{ kind, value, reading }] : []
  })[0]
  if (!broken) return ''
  const against = runsIn[feature]?.called ?? 'part around it'
  return Math.abs(broken.reading - own) < 5e-4
    ? ` On this one the ${called(feature)} moves ${mm(own)}, which is fine for the ${against}, but you allow only ${mm(broken.value)}.`
    : broken.reading > own
    ? ` On this one the ${called(feature)} moves ${mm(own)} under the ${against}, but ${mm(broken.reading)} over its whole length, and you allow ${mm(broken.value)}.`
    : ` On this one the ${called(feature)} moves ${mm(own)} in all, which is fine for the ${against}. But ${broken.kind === 'circular' ? 'one ring of it moves' : 'its size alone changes the radius by'} ${mm(broken.reading)}, and you allow ${mm(broken.value)}.`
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
      title: machine.wasteful ?? `The ${machine.name} is safe, but it is wasteful`, tone: 'fair',
      lines: [`Every ${part} you accept runs as it should.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${state?.kind === 'turned' ? turnedDown(drawing, need as Need, state.sections, machine) : ''}`],
    }
  }
  return {
    title: machine.says.works?.title ?? '', tone: 'good',
    lines: [
      `On the worst ${part} you allow, ${listed(needs.map((n) => `the ${called(n.feature)} moves ${mm(indicatorMovement(n.sections, n.over))}`))}.`,
      margin < 5e-4 ? `That is no more than ${needs.length > 1 ? 'each can take' : 'it may'}, and no good ${part} is wasted.` : `That leaves ${mm(margin)} to spare.`,
    ],
  }
}

/** One line under the picture for each step of the release. */
export function rotorStepWords(step: ReleaseStep, { part }: Names, { machine }: Pick<RotorPlan, 'machine'>): string {
  switch (step.kind) {
    case 'seat': return `The ${part} settles in its bearings, which find the axis ${step.datum}. That stops ${6 - step.left} of its 6 movements, and it can still turn.`
    case 'indicate': return step.over === 'itself'
      ? `Turned about its own axis, the whole ${called(step.feature ?? 'surface')} is even within ${mm(step.reading)}. You allow ${mm(step.allowed)}.`
      : step.over === 'whole-surface'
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
