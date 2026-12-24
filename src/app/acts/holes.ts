import { controlsOn, type Edge, firstSegment, type Part, patternHold, releaseSteps, requireFeature, sectionLine, zoneDiameter } from '../../engine'
import { formatMm, toHundredth } from '../../drawing/format'
import type { Puzzle } from '../../puzzle/load'
import { bodyLimits, leanRoom } from '../../stage/example'
import { chooseFactor, exaggerate } from '../../stage/exaggerate'
import { makeTimeline } from '../../stage/timeline'
import { bodyFactor, type Made, type View } from './holes-live'
import { thicknessSlider } from './thickness'
import { boundsNotes, stepWords, verdictNote } from './holes-words'
import type { Act, HolesPlan, Slider } from './types'

/** The player controls a pattern of holes that goes over pins. */
export function holesAct({ problem, names }: Puzzle): Act {
  const [feature] = problem.player.features
  const mate = problem.parts.find((p) => p.id !== problem.player.part)
  const bolts = problem.requirements.find((r) => r.type === 'bolts-through')
  const pins = mate?.features.find((f) => f.kind === 'cylinders')
  if (!bolts && !pins) throw new Error('Holes need pins to go over, or bolts')
  const play = pins && problem.requirements.find((r) => r.type === 'max-clearance')
  /** Holes are drawn larger or smaller about the size of what goes through them. */
  const reference = bolts?.bolt ?? pins?.size.max ?? 0
  const outline = problem.reference.features.find((f): f is Edge => f.kind === 'edge')?.stations ?? []
  const { centers } = requireFeature(problem.reference, feature, 'cylinders')
  const plan: HolesPlan = { outline, centers, mate: names.mate, ...(bolts && { bolted: true }) }

  const letter = problem.reference.datumFeatures.find((d) => problem.reference.features.some((f) => f.id === d.feature && f.kind === 'plane'))?.letter ?? 'A'

  const scaleFor = (part: Part) => {
    const { size } = requireFeature(part, feature, 'cylinders')
    const position = controlsOn(part, feature).find((c) => c.characteristic === 'position' && c.target.attach === 'size')
    const zone = position ? Math.max(firstSegment(position).value, 0.6) + size.max - size.min : 0.8
    return exaggerate(chooseFactor({ reference, size, zone, room: bolts ? 14 : 20 }), reference)
  }

  return {
    views: [{ id: 'place', label: 'Place', own: true }, { id: 'lean', label: 'Lean', own: true }, { id: 'face', label: `Face ${letter}`, own: false }, { id: 'outline', label: 'Outline', own: false }],
    viewOf: (frame, locked) => (locked ? (frame === 'flatness' ? 'face' : 'outline') : frame === 'perpendicularity' ? 'lean' : 'place'),
    counted: true,
    whereTo: 'Now pick where it goes: the size, or the surface of a hole.',
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict, drawing) => verdictNote(verdict, drawing, feature, names),
    step: (step) => stepWords(step, names, Boolean(bolts)),

    desk(part, viewId, chosen, small) {
      const view = viewId as View
      const pattern = requireFeature(part, feature, 'cylinders')
      const hold = patternHold(part, feature)
      // An upright hole is the plain case, but where nothing stops a hole leaning, it starts by leaning.
      const { min, max } = pattern.size
      const made: Made = { size: (min + max) / 2, reach: 1, face: 1, thick: 0.5, outline: 0, lean: hold.square === 'round' ? 0 : 1, ...chosen }
      // The player may have moved the limits past the size that was chosen before.
      made.size = Math.min(max, Math.max(min, made.size))
      const limits = bodyLimits(part)
      const show = scaleFor(part)
      return {
        sliders: slidersFor(view, part, made, small),
        notes: boundsNotes(part, feature, made.size, view, play && pins ? { size: pins.size.min, limit: play.limit, mate: names.mate } : undefined, bolts?.bolt),
        scene: { kind: 'holes', plan, show, mode: 'live', part, feature, made, view },
        scale: view === 'face' ? `Face drawn ${bodyFactor(limits.face)}× larger, thickness ${bodyFactor(part.thickness ? part.thickness.max - part.thickness.min : 0)}×.`
          : view === 'outline' ? `Outline drawn ${bodyFactor(limits.outside + limits.inside)}× larger.` : `Errors drawn ${show.factor}× larger.`,
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || (worst?.type !== 'assembles' && worst?.type !== 'bolts-through' && worst?.type !== 'max-clearance')) return undefined
      const show = scaleFor(drawing)
      const timeline = makeTimeline({ steps, worst, centers, factor: show.factor, reference })
      const section = sectionLine(centers, worst.contacts)
      const focus = worst.contacts[0]?.index ?? 0
      const play = timeline.stops.findIndex(({ step }) => step.kind === 'play')
      const slides = play < 0 ? Infinity : timeline.stops[play - 1]?.at ?? 0
      return {
        ...timeline,
        // A loose cover can still slide a little. The step says how far, and a count would only confuse that.
        leftAt: (time) => (time > slides ? undefined : timeline.poseAt(time).left),
        tells: timeline.stops.find(({ step: { kind } }) => (outcome === 'wasteful' ? kind === 'section' || kind === 'play-section' : kind === 'clash' || (kind === 'assemble' && worst.type !== 'max-clearance') || kind === 'play')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'holes', plan, show, mode: 'release', timeline, section, focus, time, playing, scrapping }),
        scale: `Errors drawn ${show.factor}× larger.`,
      }
    },
  }

  function slidersFor(view: View, part: Part, made: Made, small: boolean): Slider[] {
    const pattern = requireFeature(part, feature, 'cylinders')
    const hold = patternHold(part, feature)
    const name = (short: string) => (small ? short : `${short}, as made`)
    const none = 'Nothing on the drawing limits this'
    const limits = bodyLimits(part)
    if (view === 'outline') {
      const out = made.outline * (made.outline > 0 ? limits.outside : limits.inside)
      const words = Math.abs(out) < 5e-3 ? 'as drawn' : `${Math.abs(out).toFixed(2)} ${out > 0 ? 'out' : 'in'}`
      return [{ key: 'outline', label: name('Outline'), value: made.outline, min: -1, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: words, readout: words }]
    }
    if (view === 'face') {
      return [
        { key: 'face', label: name(`Face ${letter}`), value: made.face, min: 0, max: 1, step: 0.02, ends: ['flat', small ? 'bowed' : 'most allowed'],
          spoken: `${formatMm(made.face * limits.face)} millimetres from flat`, readout: `${(made.face * limits.face).toFixed(3)}${small ? '' : ' bow'}` },
        ...thicknessSlider(part, made.thick, made.face * limits.face, name('Thickness'), small),
      ]
    }
    const size: Slider = { key: 'size', label: name('Hole size'), value: made.size, ...pattern.size, step: 0.005, spoken: `${formatMm(made.size)} millimetres`, readout: `⌀${formatMm(made.size)}` }
    if (view === 'lean') {
      const most = hold.square === 'round' ? leanRoom(part, feature, pattern, hold, made) : undefined
      return [size, {
        key: 'lean', label: name('Hole lean'), value: made.lean, min: 0, max: 1, step: 0.02, ends: ['upright', most === undefined ? 'no limit' : small ? 'most' : 'most allowed'],
        spoken: most === undefined ? none : `${formatMm(made.lean * most)} millimetres from end to end`,
        readout: most === undefined ? 'no limit' : `${toHundredth(made.lean * most).toFixed(2)}${small ? '' : ' lean'}`,
      }]
    }
    const position = controlsOn(part, feature).find((c) => c.characteristic === 'position' && c.target.attach === 'size')
    const zone = position && hold.located !== 'no' ? zoneDiameter(pattern, firstSegment(position), made.size) : undefined
    return [size, {
      key: 'reach', label: name('Hole position'), value: made.reach, min: 0, max: 1, step: 0.02,
      ends: [small ? 'true' : 'true position', zone === undefined ? 'no limit' : small ? 'edge' : 'edge of zone'],
      spoken: zone === undefined ? none : `${formatMm((made.reach * zone) / 2)} millimetres off`,
      readout: zone === undefined ? 'no limit' : `${toHundredth((made.reach * zone) / 2).toFixed(2)} off`,
    }]
  }
}
