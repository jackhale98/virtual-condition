import { type Part, releaseSteps, requireFeature, sidesOf, zoneDiameter } from '../../engine'
import { isKit } from '../../parts/machines'
import type { Puzzle } from '../../puzzle/load'
import { axisFrames } from '../../stage/example'
import { makeMountFilm, type MountSeat } from '../../stage/mount-film'
import { mountShape } from '../../stage/mount-shape'
import { boreSliders } from './bore'
import { builtPlan } from './built'
import { isLying, type MountMade, type MountView, readMountLive, usualMount } from './mount-live'
import { type MountedPlan, mountNotes, mountStepWords, mountVerdict } from './mount-words'
import { plateScale, plateSliders, plateViewOf, plateViews } from './plate-body'
import type { Act, ActView, MountPlan, Slider } from './types'

/** Everything the bench needs to know about a bracket and the machine that three of them go on. */
export function mountPlan({ problem, machine }: Pick<Puzzle, 'problem' | 'machine'>): MountedPlan {
  const { reference, player: { features: [feature] }, requirements } = problem
  const row = requirements.find((r) => r.type === 'lines-up')
  if (!row || !machine || !isKit(machine) || !machine.feet) throw new Error('A row needs a machine with places for its parts')
  return { ...pushedPlan(reference, feature, row.pin), machine }
}

/** A part with one bore that is pushed against its stops, and how large a round thing in that bore is drawn as it is. */
export function pushedPlan(part: Part, feature: string, size: number): Pick<MountPlan, 'shape' | 'letters'> {
  const { body, letters } = builtPlan(part, feature)
  const sides = sidesOf(part)
  if (!sides || body.bores.length !== 1) throw new Error(`${part.id} cannot be pushed against stops here, or has more than one bore`)
  const pattern = requireFeature(part, feature, 'cylinders')
  const { position } = axisFrames(part, feature)
  return { shape: mountShape(body, sides, size, position ? zoneDiameter(pattern, position, pattern.size.max) : 0), letters }
}

function mountSliders(view: MountView, part: Part, feature: string, made: MountMade, { shape: { body }, letters }: MountPlan, small: boolean): Slider[] {
  if (!isLying(view)) return plateSliders(view, part, made, letters, small)
  const housing = { letters, body: { form: 'housing' as const, size: body.size, at: body.bores[0]?.at ?? [0, 0] as const, thickness: body.thickness } }
  const rules = (which: 'place' | 'lean') => boreSliders(which, part, feature, { ...made, boss: 0, height: 0, flange: 0, off: 0 }, housing, small)
  const [size, reach, lean] = [...rules('place').slice(0, 2), ...rules('lean').slice(1, 2)]
  return [...plateSliders('sides', part, made, letters, small), reach, view === 'measured' ? size : lean].flatMap((s) => (s ? [s] : []))
}

/** The player controls the one hole of a bracket, and three of those have to stand in line. */
export function mountAct(puzzle: Puzzle): Act {
  const { problem, names } = puzzle
  const [feature] = problem.player.features
  const plan = mountPlan(puzzle)
  const { shape, machine, letters } = plan
  const views: ActView[] = [
    { id: 'measured', label: 'Measured', own: true }, { id: 'wing', label: `On the ${machine.name}`, own: true },
    ...plateViews(letters).map(([id, label]) => ({ id, label, own: false })),
  ]
  const seats: Record<string, MountSeat> = {}
  for (const seat of ['face', 'long', 'end'] as const) {
    const letter = letters[seat]
    if (letter) seats[letter] = seat
  }
  const scale = `Errors drawn ${shape.factor}× larger.`

  return {
    views,
    viewOf: (frame, locked) => (locked ? plateViewOf(frame) : 'measured'),
    counted: false,
    whereTo: 'Now pick where it goes: the size, or the surface of the hole.',
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict) => mountVerdict(verdict, names, plan),
    step: (step) => mountStepWords(step, names, plan),

    desk(part, id, chosen, small) {
      const view = id as MountView
      const made: MountMade = { ...usualMount(part, feature), ...chosen }
      return {
        sliders: mountSliders(view, part, feature, made, plan, small),
        notes: mountNotes(part, feature, made, plan, view, readMountLive(part, feature, made, view, plan, shape, 0)),
        scene: { kind: 'mount', plan, shape, mode: 'live', part, feature, made, view },
        scale: isLying(view) ? scale : plateScale(part, view),
      }
    },

    film(drawing, verdict) {
      // The search may go a millionth past the limit, so whatever is said goes by the exact margin.
      const { worst, outcome, margin = 0 } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || worst?.type !== 'lines-up') return undefined
      const into = steps.findIndex((s) => s.kind === 'line-up' && s.margin > -1e-6)
      if (into >= 0) steps.splice(into + 1, 0, { kind: 'work', margin })
      const exact = { ...worst, margin }
      const timeline = makeMountFilm({ steps, shape, worst: exact, seats, machine })
      const { position } = axisFrames(drawing, feature)
      const zone = position ? shape.factor * zoneDiameter(requireFeature(drawing, feature, 'cylinders'), position, worst.brackets[1].state.size) / 2 : 0
      const told = outcome === 'wasteful' ? 'line-section' : into >= 0 ? 'work' : 'line-up'
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === told),
        sceneAt: (time, playing, scrapping) => ({ kind: 'mount', plan, shape, mode: 'release', timeline, worst: exact, zone, focus: 0, time, playing, scrapping }),
        scale,
      }
    },
  }
}
