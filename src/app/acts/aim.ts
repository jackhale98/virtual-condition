import { type Part, releaseSteps } from '../../engine'
import { isKit } from '../../parts/machines'
import type { Puzzle } from '../../puzzle/load'
import { makeAimFilm } from '../../stage/aim-film'
import type { BuiltSeat } from '../../stage/built-film'
import { type AimView, readAimLive } from './aim-live'
import { aimNotes, aimStepWords, aimVerdict } from './aim-words'
import { builtPlan, builtSliders } from './built'
import { type BuiltMade, builtShapeFor, isOwn, usualBuilt, zoneOf } from './built-live'
import { plateScale, plateViewOf, plateViews } from './plate-body'
import type { Act, ActView, AimPlan, Slider } from './types'

/** Everything the bench needs to know about the part and the machine that it shines a beam into. */
export function aimPlan({ problem, machine }: Pick<Puzzle, 'problem' | 'machine'>): AimPlan {
  const { reference, player: { features: [feature] }, requirements } = problem
  const need = requirements.find((r) => r.type === 'aims-at')
  if (!need || !machine || !isKit(machine) || !machine.beam || !reference.thickness) throw new Error('A beam needs a machine with a mark in it')
  const plan = builtPlan(reference, feature)
  if (plan.body.bores.length !== 1) throw new Error(`${reference.id} has more than one bore, and this bench can only show one`)
  return { ...plan, machine: { ...machine, beam: machine.beam }, depth: reference.thickness.min, distance: need.distance, limit: need.limit }
}

function aimSliders(view: AimView, part: Part, feature: string, made: BuiltMade, plan: AimPlan, small: boolean): Slider[] {
  if (view !== 'machine') return builtSliders(view, part, feature, made, plan, small)
  const [lean, place] = [builtSliders('lean', part, feature, made, plan, small), builtSliders('place', part, feature, made, plan, small)]
  // Which way it points matters most here, then where it starts, and then the size, which may be what lets it lean.
  return [...lean.filter((s) => s.key === 'lean'), ...place.filter((s) => s.key === 'reach'), ...place.filter((s) => s.key === 'size')]
}

/** The player controls one bore with a beam along it, which has to hit a mark far away. */
export function aimAct(puzzle: Puzzle): Act {
  const { problem, names } = puzzle
  const [feature] = problem.player.features
  const plan = aimPlan(puzzle)
  const { letters, machine } = plan
  const views: ActView[] = [
    { id: 'place', label: 'Place', own: true }, { id: 'lean', label: 'Lean', own: true }, { id: 'machine', label: `In the ${machine.name}`, own: true },
    ...plateViews(letters).map(([id, label]) => ({ id, label, own: false })),
  ]
  const seats: Record<string, BuiltSeat> = {}
  for (const seat of ['face', 'long', 'end'] as const) {
    const letter = letters[seat]
    if (letter) seats[letter] = seat
  }
  const scale = (factor: number) => `Errors drawn ${factor}× larger, the mark ${1 / machine.beam.shown}× smaller.`

  return {
    views,
    viewOf: (frame, locked) => (!locked ? (frame === 'perpendicularity' ? 'lean' : 'place') : plateViewOf(frame)),
    counted: false,
    whereTo: 'Now pick where it goes: the size, or the surface of the bore.',
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict) => aimVerdict(verdict, names, plan),
    step: (step) => aimStepWords(step, names, plan),

    desk(part, id, chosen, small) {
      const view = id as AimView
      // Which way it points is what counts here, so it starts by leaning as far as it can.
      const made: BuiltMade = { ...usualBuilt(part, feature, plan), ...((view === 'machine' || view === 'lean') && { lean: 1 }), ...chosen }
      const shape = builtShapeFor(part, feature, plan)
      return {
        sliders: aimSliders(view, part, feature, made, plan, small),
        notes: aimNotes(part, feature, made, plan, view, readAimLive(part, feature, made, view, plan, shape, 0)),
        scene: { kind: 'aim', plan, shape, mode: 'live', part, feature, made, view },
        scale: view === 'machine' ? scale(shape.factor) : isOwn(view) ? `Errors drawn ${shape.factor}× larger.` : plateScale(part, view),
      }
    },

    film(drawing, verdict) {
      // The search may go a millionth past the limit, so whatever is said goes by the exact margin.
      const { worst, outcome, margin = 0 } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || worst?.type !== 'aims-at') return undefined
      const lit = steps.findIndex((s) => s.kind === 'aim')
      steps.splice(lit + 1, 0, { kind: 'work', margin })
      const shape = builtShapeFor(drawing, feature, plan)
      const timeline = makeAimFilm({ steps, shape, state: worst.state, margin, seats, machine })
      const zone = zoneOf(drawing, feature, plan, shape, 'apart', worst.state.size, undefined)
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? 'aim-section' : 'work')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'aim', plan, shape, mode: 'release', timeline, worst: { ...worst, margin }, zone, focus: 0, time, playing, scrapping }),
        scale: scale(shape.factor),
      }
    },
  }
}
