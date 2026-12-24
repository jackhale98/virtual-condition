import { type Part, releaseSteps } from '../../engine'
import type { Puzzle } from '../../puzzle/load'
import { layersOf, openingsOf } from '../../parts/built'
import { type GearPair, isKit } from '../../parts/machines'
import { type BuiltSeat, makeBuiltFilm } from '../../stage/built-film'
import { boreSliders } from './bore'
import { type BuiltMade, builtShapeFor, type BuiltView, foundBy, isOwn, middle, usualBuilt, zoneOf } from './built-live'
import { builtNotes, builtStepWords, builtVerdict } from './built-words'
import { plateScale, plateSliders, plateViewOf, plateViews } from './plate-body'
import type { Act, ActView, BuiltPlan, Slider } from './types'

/** Everything the bench needs to know about a part made from pieces, read from its drawing. */
export function builtPlan(part: Part, feature: string, machine?: GearPair): BuiltPlan {
  const { thickness } = part
  const layers = layersOf(part)
  const side = (normal: 'x' | 'y') => part.features.flatMap((f) => (f.kind === 'plane' && f.normal === normal && f.length !== undefined ? [f.length] : []))[0]
  const [w, h] = [side('y'), side('x')]
  if (!layers || !thickness || w === undefined || h === undefined) throw new Error(`${part.id} is not made from pieces`)
  const bores = part.features.flatMap((f) => (f.kind === 'cylinders' && f.centers[0] ? [{ id: f.id, at: f.centers[0], size: f.size }] : []))
  const letterOf = (id: string) => part.datumFeatures.find((d) => d.feature === id)?.letter
  const [face = '', long = '', end = ''] = part.seating
  const own = bores.findIndex((b) => b.id === feature)
  const from = bores.findIndex((b) => b.id !== feature && letterOf(b.id) !== undefined)
  const datum = bores[from]
  const axis = datum && letterOf(datum.id)
  const at = (id: string) => bores.findIndex((b) => b.id === id)
  return {
    body: { layers, size: [w, h], thickness: middle(thickness), bores, openings: openingsOf(part) }, own, from: datum && from,
    letters: { face, long, end, ...(axis !== undefined && { axis }) },
    pair: machine && { machine, from: at(machine.bores[0]), to: at(machine.bores[1]) },
  }
}

/** The as-made rules for one view. */
export function builtSliders(view: BuiltView, part: Part, feature: string, made: BuiltMade, plan: BuiltPlan, small: boolean): Slider[] {
  const { letters, body, from } = plan
  if (!isOwn(view) && view !== 'datum') return plateSliders(view, part, made, letters, small)
  const datum = from === undefined ? undefined : body.bores[from]
  const housing = (at: readonly [number, number]) => ({ letters, body: { form: 'housing' as const, size: body.size, at, thickness: body.thickness } })
  const rules = (which: 'place' | 'lean', id: string, of: { size: number; reach: number; lean: number }) => boreSliders(which, part, id, { ...of, ...plateOf(made), boss: 0, height: 0, flange: 0, off: 0 }, housing([0, 0]), small)
  const keys: Readonly<Record<string, string>> = { size: 'first', reach: 'off', lean: 'tilt' }
  /** The same rules for the bore that is a datum. */
  const first = datum ? (['place', 'lean'] as const).flatMap((which) => rules(which, datum.id, { size: made.first, reach: made.off, lean: made.tilt }).slice(which === 'lean' ? 1 : 0))
    .map((s): Slider => ({ ...s, key: keys[s.key] ?? s.key, label: s.label.replace('Bore', `Bore ${letters.axis ?? ''}`) })) : []
  if (view === 'datum') return first
  const own = rules(view, feature, made)
  return view === 'place' ? [...own, ...first.filter((s) => s.key === 'off')] : [...own.slice(1), ...first.filter((s) => s.key === 'tilt')]
}
const plateOf = ({ face, thick, long, end, outline }: BuiltMade) => ({ face, thick, long, end, outline })

/** The player controls one bore of a part made from pieces, which another bore can be a datum for. */
export function builtAct({ problem, names, machine: runs }: Puzzle): Act {
  const machine = runs && !isKit(runs) && runs.use === 'gear-pair' ? runs : undefined
  const [feature] = problem.player.features
  const plan = builtPlan(problem.reference, feature, machine)
  const { letters, body, own, from } = plan
  const datum = from === undefined ? undefined : body.bores[from]
  const views: ActView[] = [
    { id: 'place', label: 'Place', own: true }, { id: 'lean', label: 'Lean', own: true },
    ...(datum ? [{ id: 'datum', label: `Bore ${letters.axis ?? ''}`, own: false }] : []),
    ...plateViews(letters).map(([id, label]) => ({ id, label, own: false })),
  ]
  const seats: Record<string, BuiltSeat> = {}
  for (const seat of ['face', 'long', 'end', 'axis'] as const) {
    const letter = letters[seat]
    if (letter) seats[letter] = seat
  }

  return {
    views,
    viewOf: (frame, locked, on) => (!locked ? (frame === 'perpendicularity' ? 'lean' : 'place') : datum && on === datum.id ? 'datum' : plateViewOf(frame)),
    counted: false,
    whereTo: 'Now pick where it goes: the size, or the surface of the bore.',
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict) => builtVerdict(verdict, names),
    step: (step) => builtStepWords(step, names, plan),

    desk(part, id, chosen, small) {
      const view = id as BuiltView
      const made: BuiltMade = { ...usualBuilt(part, feature, plan), ...chosen }
      const shape = builtShapeFor(part, feature, plan)
      return {
        sliders: builtSliders(view, part, feature, made, plan, small),
        notes: builtNotes(part, feature, made, plan, view),
        scene: { kind: 'built', plan, shape, mode: 'live', part, feature, made, view },
        scale: isOwn(view) || view === 'datum' ? `Errors drawn ${shape.factor}× larger.` : plateScale(part, view),
      }
    },

    film(drawing, verdict) {
      // The search may go a millionth past the limit, so whatever is said goes by the exact margin.
      const { worst, outcome, margin = 0 } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || worst?.type !== 'center-distance' || !machine || from === undefined) return undefined
      const shape = builtShapeFor(drawing, feature, plan)
      const timeline = makeBuiltFilm({ steps, shape, own, from, worst, seats, ratio: machine.teeth[0] / machine.teeth[1] })
      const { from: first, state } = worst
      const turned = worst.end ? { ...first, ends: [first.ends[1], first.ends[0]] as const } : first
      const zone = zoneOf(drawing, feature, plan, shape, foundBy(drawing, feature, plan).how, state.size, turned)
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? 'distance' : 'run')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'built', plan, shape, mode: 'release', timeline, worst: { ...worst, margin }, zone, focus: 0, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
