import { lowering, type Part, releaseSteps, requireFeature } from '../../engine'
import { formatMm } from '../../drawing/format'
import { flangeOf, vesselOf } from '../../parts/flanges'
import { isKit, type Kit } from '../../parts/machines'
import type { Puzzle } from '../../puzzle/load'
import { axisFrames, leanRoom } from '../../stage/example'
import { cutThrough, makeLowerFilm } from '../../stage/lower-film'
import { lowerFactor, lowerShape } from '../../stage/lower-shape'
import { exampleThickness } from '../../stage/thickness'
import { flangeFactor, type LowerMade, type LowerView, openingOf, OVER, vesselHold, vesselLimits } from './lower-live'
import { lowerNotes, lowerStepWords, lowerVerdict } from './lower-words'
import { shareSlider } from './plate-body'
import { mostOff } from './screws-live'
import { thicknessSlider } from './thickness'
import type { Act, LowerPlan, Slider } from './types'

/** Everything the bench needs to know about a vessel, the studs in it and the head that comes down over them. `base` has a whole frame on its threads. */
export function lowerPlan(base: Part, feature: string, over: Part, studs: Parameters<typeof lowering>[2], machine?: Kit): LowerPlan {
  const [fit, body] = [vesselOf(base, over, studs), flangeOf(base)]
  const at = body?.index.centers[0]
  if (!fit || !body?.index.deep || !at || body.pattern.id !== feature) throw new Error(`${over.id} does not come down over studs in ${base.id}`)
  const lowered = lowering(base, over, studs, true)
  const letter = (id: string) => base.datumFeatures.find((d) => d.feature === id)?.letter
  return {
    feature, lowered, opening: openingOf(lowered), machine,
    body: { fit, centers: body.pattern.centers, index: { at, size: body.index.size.min, deep: (body.index.deep.min + body.index.deep.max) / 2 } },
    letters: { face: letter('face') ?? 'A', middle: letter(body.center.id) ?? 'B', index: letter('index') ?? 'C', outside: letter('outside') },
  }
}

/** The same factor for the studs, their zones and the holes that they go through. */
export function lowerShapeFor(part: Part, { feature, body, lowered: { depth, stands } }: LowerPlan, widest = 0) {
  const { position } = axisFrames(part, feature)
  // Never so large that the outside of the flange would be drawn far away from the rest of it.
  return lowerShape(body, lowerFactor(body.fit, Math.max(widest, position ? mostOff(position, depth, stands) : 0, vesselLimits(part).out / 2)))
}

/** With the head just over the tips of the studs, where most of what goes wrong does so. */
export const usualLower = (part: Part, { feature, lowered: { stands } }: LowerPlan): LowerMade =>
  ({ reach: 1, lean: vesselHold(part, feature).square === 'no' ? 1 : 0.6, head: stands, out: 0.4, wide: 0.5, bore: 0.5, square: 0.6, hole: 0.5, place: 0.6, face: 1, thick: 0.5 })

/** The as-made rules for one view of the vessel. */
export function lowerSliders(view: LowerView, part: Part, made: LowerMade, { feature, letters, lowered: { stands } }: LowerPlan, small: boolean): Slider[] {
  const limits = vesselLimits(part)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const height: Slider = {
    key: 'head', label: small ? 'Head' : 'Head, on its way down', value: made.head, min: 0, max: stands + OVER, step: 2, ends: [small ? 'seated' : 'in its seat', small ? 'above' : 'above the studs'],
    spoken: `${formatMm(made.head)} millimetres above its seat`, readout: made.head > 0 ? `${formatMm(made.head)} up` : 'seated',
  }
  const most = small ? 'most' : 'most allowed'
  const size = (key: 'wide' | 'bore' | 'hole', label: string, { min, max }: { min: number; max: number }): Slider => {
    const now = formatMm(Math.round((min + made[key] * (max - min)) * 1000) / 1000)
    return { key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: `${now} millimetres`, readout: `⌀${now}` }
  }
  const off = (key: 'out' | 'place', label: string, zone: number): Slider => {
    const now = `${((made[key] * zone) / 2).toFixed(zone < 1 ? 3 : 2)} off`
    return { key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends: [small ? 'true' : 'true position', small ? 'edge' : 'edge of zone'], spoken: `${now}, in millimetres`, readout: now }
  }
  switch (view) {
    case 'studs': {
      const none = 'Nothing on the drawing limits this'
      const pattern = requireFeature(part, feature, 'cylinders')
      const hold = vesselHold(part, feature)
      const { position } = axisFrames(part, feature)
      const away = position ? (made.reach * position.value) / 2 : undefined
      const room = position && hold.square !== 'no' ? leanRoom(part, feature, pattern, hold, { size: pattern.size.max, reach: made.reach }) : undefined
      return [
        { key: 'reach', label: small ? 'Position' : name('Thread position'), value: made.reach, min: 0, max: 1, step: 0.02, ends: [small ? 'true' : 'true position', away === undefined ? 'no limit' : small ? 'edge' : 'edge of zone'],
          spoken: away === undefined ? none : `${formatMm(away)} millimetres off`, readout: away === undefined ? 'no limit' : `${formatMm(away)} off` },
        { key: 'lean', label: small ? 'Lean' : name('Thread lean'), value: made.lean, min: 0, max: 1, step: 0.02, ends: ['upright', room === undefined ? 'no limit' : most],
          spoken: room === undefined ? none : `${formatMm(made.lean * room)} millimetres from one end of the zone to the other`, readout: room === undefined ? 'no limit' : `${formatMm(made.lean * room)}${small ? '' : ' lean'}` },
        height,
      ]
    }
    case 'lowering': return [height]
    case 'outside': return [off('out', `Outside ${letters.outside ?? ''}`.trim(), limits.out), size('wide', 'Outside size', limits.outside)]
    case 'middle': return [size('bore', `Bore ${letters.middle}`, limits.bore), shareSlider('square', name('Bore lean'), made.square, limits.square, ['square', most], 'from square')]
    case 'index': return [off('place', `Index ${letters.index}`, limits.place), size('hole', 'Index size', limits.index)]
    case 'face': return [shareSlider('face', name(`Face ${letters.face}`), made.face, limits.face, ['flat', most], 'from flat'), ...thicknessSlider(part, made.thick, made.face * limits.face, name('Thickness'), small)]
  }
}

/** How much larger the errors in this view are drawn, next to a part that is drawn much smaller than it is. */
export function lowerScale(view: LowerView, part: Part, factor: number, scale: number): string {
  const limits = vesselLimits(part)
  switch (view) {
    case 'studs':
    case 'lowering':
    case 'outside': return `Errors drawn ${factor}× larger.`
    case 'middle': return `Size drawn ${flangeFactor(limits.bore.max - limits.bore.min, scale)}× larger, lean ${flangeFactor(limits.square, scale)}×.`
    case 'index': return `Errors drawn ${flangeFactor(limits.place, scale)}× larger.`
    case 'face': return `Face drawn ${flangeFactor(limits.face, scale)}× larger, thickness ${flangeFactor(2 * (exampleThickness(part, 0, 0)?.half ?? 0), scale)}×.`
  }
}

/** The player places the threads that studs stand in, and a head has to come down over those and into its seat. */
export function lowerAct({ problem, names, machine }: Puzzle): Act {
  const [feature] = problem.player.features
  const need = problem.requirements.find((r) => r.type === 'seats-in')
  const over = problem.parts.find((p) => p.id === need?.parts[1])
  if (!need || !over) throw new Error('A head has to come down over the studs and go into its seat')
  if (!machine || !isKit(machine)) throw new Error('A head needs a machine to work in')
  const plan = lowerPlan(problem.reference, feature, over, need.studs, machine)
  const { letters } = plan

  return {
    views: [
      { id: 'studs', label: 'Studs', own: true }, { id: 'outside', label: `Outside ${letters.outside ?? ''}`.trim(), own: false }, { id: 'middle', label: `Bore ${letters.middle}`, own: false },
      { id: 'index', label: `Index ${letters.index}`, own: false }, { id: 'face', label: `Face ${letters.face}`, own: false },
    ],
    viewOf: (frame, locked, on) => (!locked ? 'studs' : on === 'outside' || on === 'index' ? on : frame === 'perpendicularity' ? 'middle' : 'face'),
    counted: true,
    whereTo: 'Now pick where it goes: the thread, or the surface of a hole.',
    placeName: (attach) => (attach === 'size' ? 'thread' : 'surface'),
    verdict: (verdict, drawing) => lowerVerdict(verdict, drawing, feature, names, plan),
    step: (step) => lowerStepWords(step, names, plan),

    desk(part, viewId, chosen, small) {
      const view = viewId as LowerView
      const made: LowerMade = { ...usualLower(part, plan), ...chosen }
      const shape = lowerShapeFor(part, plan)
      return {
        sliders: lowerSliders(view, part, made, plan, small),
        notes: lowerNotes(part, feature, plan, view),
        scene: { kind: 'lower', plan, shape, mode: 'live', part, feature, made, view },
        scale: lowerScale(view, part, shape.factor, shape.scale),
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || (worst?.type !== 'lowers-over' && worst?.type !== 'seats-in')) return undefined
      const shape = lowerShapeFor(drawing, plan)
      const lowered = lowering(drawing, over, need.studs, true)
      const timeline = makeLowerFilm({ steps, shape, worst, lowered, machine })
      const { index, direction } = cutThrough(shape, worst.contacts)
      const fails = worst.type === 'lowers-over' ? 'lower' : 'seat-in'
      return {
        ...timeline,
        leftAt: () => undefined,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'jams' ? fails : outcome === 'wasteful' ? 'section' : 'work')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'lower', plan, shape, mode: 'release', timeline, line: direction, worst, drawing, lowered, focus: index, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
