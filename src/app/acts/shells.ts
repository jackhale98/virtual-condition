import { type Part, releaseSteps, shellWorks } from '../../engine'
import { formatMm } from '../../drawing/format'
import { halfOf } from '../../parts/halves'
import type { Puzzle } from '../../puzzle/load'
import { makeShellsFilm } from '../../stage/shells-film'
import { edgeZone } from '../../stage/edge-example'
import { surfaceSliders } from './edge'
import { plateScaleOf, shareSlider } from './plate-body'
import { halfLimits, holesFactor, readShellsLive, shapeFor, type ShellsMade, type ShellsView, takenBack, USUAL_SHELLS } from './shells-live'
import { depthWords, palletCount, shellsNotes, shellsStepWords, shellsVerdict } from './shells-words'
import { thicknessSlider } from './thickness'
import type { Act, ActView, ShellsPlan, Slider } from './types'

/** One half, and which letters hold it. */
export function shellsPlan(part: Part): ShellsPlan {
  const body = halfOf(part)
  if (!body) throw new Error(`${part.id} is not half of a housing`)
  const on = (feature: string | undefined) => part.datumFeatures.find((d) => d.feature === feature)?.letter ?? ''
  return { body, letters: { face: on(part.features.find((f) => f.kind === 'plane')?.id), first: on(body.holes[0]?.id), second: on(body.holes[1]?.id) } }
}

/** The as-made sliders for one view of a half. */
export function shellsSliders(view: ShellsView, part: Part, feature: string, made: ShellsMade, plan: ShellsPlan, small: boolean, mate: string): Slider[] {
  const { letters, motor, rejects = [] } = plan
  const limits = halfLimits(part, plan)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const most = small ? 'most' : 'most allowed'
  switch (view) {
    case 'pallet': {
      const readout = depthWords(rejects[made.half - 1] ?? 0)
      return [{ key: 'half', label: 'Half on the pallet', value: made.half, min: 1, max: rejects.length, step: 1, ends: ['first', 'last'], spoken: `half ${made.half}, ${readout}`, readout }]
    }
    case 'groove':
    case 'closed': {
      const [place, ripple] = surfaceSliders(part, feature, { place: made.place, ripple: view === 'closed' ? 0 : made.ripple }, small)
      const words = (text: string) => text.replace(/ out$/, ' shallower').replace(/ in$/, ' deeper')
      const depth: Slider = { ...place, label: name(view === 'closed' ? 'Both grooves' : 'Groove'), ends: small ? ['deep', 'shallow'] : ['deepest', 'shallowest'], spoken: words(place.spoken), readout: words(place.readout) }
      if (view === 'groove') return [depth, ripple]
      if (!motor) return [depth]
      const size = (motor.min + made.motor * (motor.max - motor.min)).toFixed(3).replace(/0$/, '')
      return [depth, { key: 'motor', label: name(mate.charAt(0).toUpperCase() + mate.slice(1)), value: made.motor, min: 0, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: `${size} millimetres`, readout: `⌀${size}` }]
    }
    case 'face': return [
      shareSlider('face', name(`Face ${letters.face}`), made.face, limits.face, ['flat', small ? 'bowed' : most], 'from flat'),
      ...thicknessSlider(part, made.thick, made.face * limits.face, name('Thickness'), small),
    ]
    case 'holes': {
      const { min, max } = limits.size
      const size = formatMm(Number((min + made.size * (max - min)).toFixed(3)))
      return [
        shareSlider('square', name(`Hole ${letters.first} lean`), made.square, limits.square, ['square', most], 'from square'),
        shareSlider('apart', name(`Hole ${letters.second} place`), made.apart, limits.apart / 2, ['true', 'edge'], 'from its place'),
        { key: 'size', label: name('Hole size'), value: made.size, min: 0, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: `${size} millimetres`, readout: `⌀${size}` },
      ]
    }
    case 'outline': {
      const out = made.outline * limits.outline
      const words = Math.abs(out) < 5e-3 ? 'as drawn' : `${Math.abs(out).toFixed(2)} ${out > 0 ? 'out' : 'in'}`
      return [{ key: 'outline', label: name('Outside'), value: made.outline, min: -1, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: words, readout: words }]
    }
  }
}

/** The player controls the groove in one half of a housing, which closes with its mirror image around something round. */
export function shellsAct({ problem, names, rejects = [] }: Puzzle): Act {
  const [feature] = problem.player.features
  const need = problem.requirements.find((r) => r.type === 'closes-on')
  if (!need) throw new Error('Two halves need something to close around')
  const { size: motor, play } = need
  const plan: ShellsPlan = { ...shellsPlan(problem.reference), motor, play, rejects }
  const { letters, body: { cradle: { radius } } } = plan
  const works = (offset: number) => shellWorks({ radius, holds: motor, play }, [offset], 1e-9)
  const views: ActView[] = [
    ...(rejects.length ? [{ id: 'pallet', label: 'Pallet', own: true }] : []),
    { id: 'groove', label: 'Groove', own: true }, { id: 'closed', label: 'Closed', own: true },
    { id: 'face', label: `Face ${letters.face}`, own: false }, { id: 'holes', label: `Holes ${letters.first}, ${letters.second}`, own: false }, { id: 'outline', label: 'Outside', own: false },
  ]

  return {
    views,
    viewOf: (frame, locked) => (!locked ? 'groove' : frame === 'flatness' ? 'face' : frame === 'profile-of-a-surface' ? 'outline' : 'holes'),
    counted: false,
    whereTo: 'Now pick the surface it controls: the groove, where the half is cut open.',
    placeName: () => 'groove',
    verdict: (verdict, drawing) => shellsVerdict(verdict, names, motor, palletCount(drawing, feature, plan, works)),
    step: (step) => shellsStepWords(step, names, plan),

    desk(part, id, chosen, small) {
      const view = id as ShellsView
      // Closed around the motor, it starts where the two halves are most likely not to meet.
      const made: ShellsMade = { ...USUAL_SHELLS, ...(view === 'closed' && { place: 1 }), ...chosen }
      const shape = shapeFor(part, feature, plan)
      const limits = halfLimits(part, plan)
      return {
        sliders: shellsSliders(view, part, feature, made, plan, small, names.mate),
        notes: shellsNotes(part, feature, made, view, plan, readShellsLive(part, feature, made, view, plan, shape, 0), names.mate),
        scene: { kind: 'shells', plan, shape, mode: 'live', part, feature, made, view },
        scale: view === 'face' || view === 'outline' ? plateScaleOf(view, { ...limits, outside: limits.outline, inside: limits.outline }, part)
          : view === 'holes' ? `Holes drawn ${holesFactor(part, plan)}× larger.` : `Errors drawn ${shape.factor}× larger.`,
      }
    },

    film(drawing, verdict) {
      // The search may go a millionth past the limit, so whatever is said goes by the exact margin.
      const { worst, margin = 0, outcome } = verdict
      if (worst?.type !== 'closes-on') return undefined
      const passes = takenBack(drawing, feature, plan)
      const steps = releaseSteps(drawing, feature, verdict).filter((s) => s.kind !== 'scrap')
      if (!steps.length) return undefined
      // Halves that stay apart never get to run, and only a drawing that works gets to sort the pallet.
      if (outcome !== 'jams' || worst.why === 'loose') steps.splice(steps.findIndex((s) => s.kind === 'shut') + 1, 0, { kind: 'work', margin })
      const count = palletCount(drawing, feature, plan, works)
      if (outcome !== 'jams' && count.of) steps.push({ kind: 'sort', back: count.back, fine: count.fine, of: count.of })
      const shape = shapeFor(drawing, feature, plan)
      const timeline = makeShellsFilm({ steps, shape, worst, margin })
      const tells = outcome !== 'jams' ? 'sort' : worst.why === 'tight' ? 'shut' : 'work'
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === tells) ?? timeline.stops.at(-1),
        sceneAt: (time, playing, scrapping) => ({ kind: 'shells', plan, shape, mode: 'release', timeline, worst: { ...worst, margin }, zone: edgeZone(drawing, feature), passes, focus: 0, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
