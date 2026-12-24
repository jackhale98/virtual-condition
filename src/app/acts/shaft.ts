import { indicatorMovement, type Part, releaseSteps, requireFeature } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Puzzle } from '../../puzzle/load'
import { exampleShaft, lengthOf, LOOSE, type ShaftMade, shaftParts, shaftPlan } from '../../stage/shaft-example'
import { makeShaftFilm } from '../../stage/shaft-film'
import { extremes, shaftFactor, shaftShape } from '../../stage/shaft-shape'
import { partFactor, type ShaftView } from './shaft-live'
import { shaftNotes, shaftStepWords, shaftVerdict } from './shaft-words'
import type { Act, ShaftScenePlan, Slider } from './types'

/** The as-made sliders for one view of a shaft. */
export function shaftSliders(view: ShaftView, part: Part, feature: string, made: ShaftMade, small: boolean): Slider[] {
  const share = (key: keyof ShaftMade, label: string, ends: readonly [string, string], spoken: string, readout: string): Slider =>
    ({ key, label, value: made[key], min: 0, max: 1, step: 0.02, ends, spoken, readout })
  const { size: journal, runout, lengths } = shaftParts(part, feature)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const most = small ? 'most' : 'most allowed'
  if (view === 'journals') {
    const [size, moves] = [lengthOf(journal, made.journal), made.wobble * runout]
    return [
      share('journal', name('Journal size'), ['smallest', 'largest'], `${formatMm(size)} millimetres`, `⌀${size.toFixed(3)}`),
      share('wobble', name('Journal wobble'), ['true', most], `moves ${formatMm(moves)} millimetres`, moves.toFixed(3)),
    ]
  }
  if (view === 'lengths') {
    const [long, ends] = [lengthOf(lengths.surface, made.long), lengthOf(lengths.journal, made.ends)]
    return [
      share('long', small ? 'Surface' : 'Surface length, as made', ['shortest', 'longest'], `${formatMm(long)} millimetres`, long.toFixed(2)),
      share('ends', small ? 'Journals' : 'Journal length, as made', ['shortest', 'longest'], `${formatMm(ends)} millimetres`, ends.toFixed(2)),
    ]
  }
  const { size: limits } = requireFeature(part, feature, 'turned')
  const { hold, movement, taper } = exampleShaft(part, feature, made)
  const limited = hold.ring !== undefined || hold.whole !== undefined
  // There are three of these, so they get short names even on a wide screen.
  const none = 'Nothing on the drawing limits this'
  return [
    { key: 'size', label: 'Size', value: made.size, ...limits, step: 0.005, spoken: `${formatMm(made.size)} millimetres`, readout: `⌀${formatMm(made.size)}` },
    share('off', 'Wobble', ['true', limited ? 'most' : 'no limit'], limited ? `moves ${formatMm(movement)} millimetres` : none, limited ? movement.toFixed(3) : 'no limit'),
    share('taper', 'Taper', ['even', 'most'], `${formatMm(taper)} millimetres on radius from end to end`, taper.toFixed(3)),
  ]
}

export const usualShaft = (part: Part, feature: string): ShaftMade => {
  const { size } = requireFeature(part, feature, 'turned')
  return { size: (size.min + size.max) / 2, off: 0.6, taper: 0.6, journal: 0.5, wobble: 0.6, long: 0.5, ends: 0.5 }
}

/** The factor for the live view, chosen for the most the drawing lets the surface move and taper. */
export function liveFactor(part: Part, feature: string): number {
  const { size } = requireFeature(part, feature, 'turned')
  const { ring, whole } = exampleShaft(part, feature, { size: size.max, off: 0, taper: 0 }).hold
  return shaftFactor((whole ?? ring ?? LOOSE) + (size.max - size.min) / 2)
}

export function lettersOnShaft(part: Part, feature: string): [string, string] {
  const { first, last } = shaftParts(part, feature)
  const letter = (id: string) => part.datumFeatures.find((d) => d.feature === id)?.letter ?? ''
  return [letter(first.id), letter(last.id)]
}

/** The player controls a surface that turns about the axis of two journals. */
export function shaftAct({ problem, names }: Puzzle): Act {
  const [feature] = problem.player.features
  const { reference } = problem
  const requirement = problem.requirements.find((r) => r.type === 'max-fim')
  const plan: ShaftScenePlan = { ...shaftPlan(reference, feature, requirement?.over === 'any-one-section' ? 'lip' : 'blade'), letters: lettersOnShaft(reference, feature) }
  const [a, b] = plan.letters

  return {
    views: [{ id: 'surface', label: 'Surface', own: true }, { id: 'journals', label: `Journals ${a}, ${b}`, own: false }, { id: 'lengths', label: 'Lengths', own: false }],
    viewOf: (_frame, locked) => (locked ? 'journals' : 'surface'),
    counted: false,
    whereTo: 'Now pick what it controls: the size, or the surface between the journals.',
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict, drawing) => shaftVerdict(verdict, drawing, feature, names),
    step: (step) => shaftStepWords(step, names),

    desk(part, viewId, chosen, small) {
      const view = viewId as ShaftView
      const made: ShaftMade = { ...usualShaft(part, feature), ...chosen }
      const shape = shaftShape(plan, liveFactor(part, feature))
      const { size, runout, lengths } = shaftParts(part, feature)
      return {
        sliders: shaftSliders(view, part, feature, made, small),
        notes: shaftNotes(part, feature, view),
        scene: { kind: 'shaft', plan, shape, mode: 'live', part, feature, made, view },
        scale: view === 'journals' ? `Journals drawn ${partFactor(runout + (size.max - size.min) / 2)}× larger.` : view === 'lengths' ? `Lengths drawn ${partFactor(lengths.room.surface)}× larger.` : `Errors drawn ${shape.factor}× larger.`,
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || worst?.type !== 'max-fim') return undefined
      const { size } = requireFeature(drawing, feature, 'turned')
      const shape = shaftShape(plan, shaftFactor(Math.max(worst.limit, indicatorMovement(worst.sections, worst.over)) + (size.max - size.min) / 2))
      const timeline = makeShaftFilm({ steps, worst })
      // The end that sits lowest is the one that falls short.
      const [left, right] = worst.sections.map((s) => extremes([s]).low) as [number, number]
      const focus = worst.over === 'any-one-section' ? 1 : left <= right ? 0 : 2
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? 'turn-section' : 'turn')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'shaft', plan, shape, mode: 'release', timeline, worst, focus, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
