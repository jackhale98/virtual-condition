import { type Part, releaseEach, requireFeature, type Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import { isKit } from '../../parts/machines'
import { LEFT, RIGHT, steppedOf } from '../../parts/shafts'
import type { Puzzle } from '../../puzzle/load'
import { makeRotorFilm } from '../../stage/rotor-film'
import { rotorFactor, type RotorMade, type RotorPlan, rotorShape, type RotorSurface } from '../../stage/rotor-shape'
import { lengthOf } from '../../stage/shaft-example'
import { exampleOf, journalsOf, JOURNALS, keyOf, REST, usualRotor, viewFactor } from './rotor-live'
import { called, rotorNotes, rotorStepWords, rotorVerdict } from './rotor-words'
import { spotsOf, worstSpot } from './rotor-spots'
import { capital } from '../words'
import type { Act, Chosen, Slider } from './types'

/** Everything the bench needs to know about a shaft with several lengths and the machine that it is for. */
export function rotorPlan({ problem: { reference, player, requirements }, machine }: Pick<Puzzle, 'problem' | 'machine'>): RotorPlan {
  const body = steppedOf(reference)
  if (!body) throw new Error(`${reference.id} is not a shaft with steps`)
  if (!machine || !isKit(machine)) throw new Error('A shaft with steps needs a machine that it turns in')
  const scale = machine.holds.long / body.steps.reduce((sum, s) => sum + s.long, 0)
  let at = -machine.holds.long / 2
  const steps = body.steps.map(({ long, across, feature }) => {
    const u = [at, at + long * scale] as const
    at = u[1]
    return { u, radius: (across * scale) / 2, ...(feature && { feature }) }
  })
  const surfaces = player.features.map((feature): RotorSurface => {
    const [step, need, against] = [steps.find((s) => s.feature === feature), requirements.find((r) => r.type === 'max-fim' && r.feature === feature), machine.runsIn?.[feature]]
    if (!step || need?.type !== 'max-fim' || !against) throw new Error(`Nothing says what the ${feature} of ${reference.id} runs in, or how true it has to run there`)
    const { size } = requireFeature(reference, feature, 'turned')
    return { feature, u: step.u, over: need.over, limit: need.limit, largest: size.max, loosest: size.min, touch: against.touch, opening: against.opening, called: against.called }
  })
  const letter = (feature: string) => reference.datumFeatures.find((d) => d.feature === feature)?.letter ?? ''
  return { scale, steps, surfaces, general: body.general, letters: [letter(LEFT), letter(RIGHT)], axis: reference.seating[0] ?? '', machine }
}

/** The as-made rules for one view. */
export function rotorSliders(view: string, part: Part, made: Chosen, plan: RotorPlan, small: boolean): Slider[] {
  const at = (key: string) => made[key] ?? 0
  const share = (key: string, label: string, ends: readonly [string, string], spoken: string, readout: string): Slider => ({ key, label, value: at(key), min: 0, max: 1, step: 0.02, ends, spoken, readout })
  const most = small ? 'most' : 'most allowed'
  const name = (short: string) => (small ? short : `${short}, as made`)
  if (view === JOURNALS) {
    const { size, runout } = journalsOf(part)
    const [now, moves] = [lengthOf(size, at('journal')), at('wobble') * runout]
    return [
      share('journal', name('Journal size'), ['smallest', 'largest'], `${formatMm(now)} millimetres`, `⌀${now.toFixed(3)}`),
      share('wobble', name('Journal wobble'), ['true', most], `moves ${formatMm(moves)} millimetres`, moves.toFixed(3)),
    ]
  }
  if (view === REST) {
    const either = (key: string, label: string, ends: readonly [string, string]): Slider => {
      const by = (at(key) * plan.general) / 2
      const now = Math.abs(by) < 5e-4 ? 'as drawn' : `${Math.abs(by).toFixed(2)} ${by > 0 ? 'out' : 'in'}`
      return { key, label: name(label), value: at(key), min: -1, max: 1, step: 0.02, ends, spoken: now, readout: now }
    }
    return [either('hub', small ? 'Middle' : 'Middle length', ['thinnest', 'thickest']), either('long', small ? 'Shoulders' : 'Both shoulders', ['closest', 'widest'])]
  }
  const { size: limits } = requireFeature(part, view, 'turned')
  const { hold, movement, taper } = exampleOf(part, view, made)
  const limited = hold.ring !== undefined || hold.whole !== undefined
  const [size, none] = [at(keyOf('size', view)), 'Nothing on the drawing limits this']
  return [
    { key: keyOf('size', view), label: 'Size', value: size, ...limits, step: 0.005, spoken: `${formatMm(size)} millimetres`, readout: `⌀${formatMm(size)}` },
    share(keyOf('off', view), 'Wobble', ['true', limited ? 'most' : 'no limit'], limited ? `moves ${formatMm(movement)} millimetres` : none, limited ? movement.toFixed(3) : 'no limit'),
    share(keyOf('taper', view), 'Taper', ['even', 'most'], `${formatMm(taper)} millimetres on radius from end to end`, taper.toFixed(3)),
  ]
}

/** A shaft with several lengths, two or more of which are the player's. Each runs close to something of its own in one machine. */
export function rotorAct(puzzle: Puzzle): Act {
  const { problem, names } = puzzle
  const { features } = problem.player
  const plan = rotorPlan(puzzle)
  const { letters, machine } = plan
  const madeOf = (part: Part, chosen: Chosen): Chosen => ({ ...usualRotor(part, plan), ...chosen })

  return {
    views: [
      ...features.map((f) => ({ id: f, label: capital(called(f)), own: true, on: f })),
      { id: JOURNALS, label: `Journals ${letters.join(', ')}`, own: false }, { id: REST, label: 'The rest', own: false },
    ],
    viewOf: (_frame, locked, on) => (!locked ? on ?? features[0] : on === LEFT || on === RIGHT ? JOURNALS : REST),
    counted: false,
    whereTo: features.length > 1 ? 'Now pick what it controls: the size or the surface of either one.' : 'Now pick what it controls: the size or the surface.',
    placeName: (attach, on) => `${attach === 'size' ? 'size' : 'surface'}${on ? ` of the ${called(on)}` : ''}`,
    verdict: (verdict, drawing) => rotorVerdict(verdict, drawing, names, plan),
    step: (step) => rotorStepWords(step, names, plan),

    desk(part, view, chosen, small) {
      const made = madeOf(part, chosen)
      const factor = viewFactor(part, plan, view)
      return {
        sliders: rotorSliders(view, part, made, plan, small),
        notes: rotorNotes(part, view, plan, made),
        scene: { kind: 'rotor', plan, mode: 'live', part, feature: view, made, view },
        scale: view === JOURNALS ? `Journals drawn ${factor}× larger.` : `Errors drawn ${factor}× larger.`,
      }
    },

    film(drawing, verdict) {
      const { outcome, margin = 0 } = verdict
      const steps = releaseEach(drawing, verdict)
      const last = steps.find((s) => s.kind === 'turn-each')
      if (last?.kind !== 'turn-each') return undefined
      steps.splice(steps.indexOf(last), 0, { kind: 'work', margin, needs: last.needs })
      const made: RotorMade = madeIn(verdict)
      const shape = rotorShape(plan, rotorFactor(Math.max(...last.needs.map((n) => {
        const { size } = requireFeature(drawing, n.feature, 'turned')
        return Math.max(n.limit, n.movement) + (size.max - size.min) / 2
      }))))
      const timeline = makeRotorFilm({ steps, made, plan, machine })
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? 'turn-each' : 'work')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'rotor', plan, shape, mode: 'release', timeline, needs: last.needs, focus: worstSpot(spotsOf(plan), verdict), time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}

/** The one shaft that is the worst in every way at once. */
const madeIn = ({ needs = [] }: Verdict): RotorMade => Object.fromEntries(needs.map(({ feature, worst }) => {
  if (worst.type !== 'max-fim') throw new Error(`A shaft cannot show "${worst.type}"`)
  return [feature, worst.sections]
}))
