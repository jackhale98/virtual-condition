import { type CylinderPattern, type Part, releaseSteps, requireFeature, type SizeLimits, type Requirement } from '../../engine'
import { formatMm } from '../../drawing/format'
import { isKit, type Kit } from '../../parts/machines'
import type { Puzzle } from '../../puzzle/load'
import { makePlugFilm } from '../../stage/plug-film'
import { type PlugBody, plugFactor, type PlugMate, plugShape, sizeReach } from '../../stage/plug-shape'
import { plugHold, plugLimits, type PlugMade, type PlugView, restFactors } from './plug-live'
import { plugNotes, type PlugPlan, plugStepWords, plugVerdict } from './plug-words'
import { thicknessSlider } from './thickness'
import type { Act, ActView, Slider } from './types'

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
const round = (part: Part, id: string) => part.features.find((f): f is CylinderPattern => f.id === id && f.kind === 'cylinders')

/** The round part, and what it goes into. Without another part to look at, the opening is in a plain block or a cap. */
export function plugPlan(part: Part, feature: string, into?: Part, machine?: Kit): PlugPlan {
  const own = requireFeature(part, feature, 'cylinders')
  const [plate, boss, flange] = [round(part, 'plate'), into && round(into, 'boss'), into && round(into, 'flange')]
  const holds = machine?.holds
  const length = holds?.long ?? (own.height ? middle(own.height) : 50)
  const letter = (id: string | undefined) => part.datumFeatures.find((d) => d.feature === id)?.letter
  const [axis, face] = [letter(feature), letter(part.features.find((f) => f.kind === 'plane')?.id)]
  const letters = { ...(axis && { axis }), ...(face && { face }) }
  const thick = into?.thickness ? middle(into.thickness) : 8
  const mate: PlugMate = boss?.height && flange
    ? { outer: middle(boss.size) / 2, depth: middle(boss.height) + thick, flange: { radius: middle(flange.size) / 2, thickness: thick } }
    : { outer: middle(own.size) / 2 + (plate ? 11 : holds?.wall ?? 8), depth: length }
  const body: PlugBody = plate
    ? { form: 'boss', length, plate: middle(plate.size) / 2, thickness: part.thickness ? middle(part.thickness) : 12, into: mate }
    : { form: 'pin', length, into: { ...mate, ...(holds && { low: holds.low }) }, ...(holds && { foot: holds.foot, waits: holds.waits }), ...(part.looks && 'ends' in part.looks && { ends: part.looks.ends }) }
  return { body, letters, machine, called: plate ? feature : part.id.replaceAll('-', ' ') }
}

/** One factor for the part, its zone, and the opening it goes into. */
export function plugShapeFor(part: Part, feature: string, { body }: PlugPlan, opening: SizeLimits) {
  const { size } = requireFeature(part, feature, 'cylinders')
  const boss = body.form === 'boss'
  // The most it can bend or lean is at one of the two size limits, whichever way the bonus runs.
  const off = Math.max(...[size.min, size.max].map((s) => { const { bend, upright } = plugHold(part, feature, s, boss); return boss ? upright?.lean ?? 0 : bend }))
  return plugShape(body, plugFactor(Math.max(off, sizeReach(size, opening)), opening.min), opening.min)
}

export function usualPlug(part: Part, feature: string): PlugMade {
  return { size: middle(requireFeature(part, feature, 'cylinders').size), bend: 1, lean: 1, length: 0.5, end: 1, plate: 0.5, thick: 0.5, off: 1, face: 1 }
}

/** The as-made rules for one view of a pin, a rod or a boss. */
export function plugSliders(view: PlugView, part: Part, feature: string, made: PlugMade, { called, letters, body }: PlugPlan, small: boolean): Slider[] {
  const pattern = requireFeature(part, feature, 'cylinders')
  const limits = plugLimits(part, feature)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const most = small ? 'most' : 'most allowed'
  const share = (key: 'end' | 'face' | 'off', label: string, limit: number, ends: [string, string], unit: string): Slider => ({
    key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends, spoken: `${(made[key] * limit).toFixed(3)} millimetres ${unit}`, readout: (made[key] * limit).toFixed(3),
  })
  const between = (key: 'length' | 'plate', label: string, range: SizeLimits, ends: [string, string], sign = ''): Slider => {
    const now = range.min + made[key] * (range.max - range.min)
    return { key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends, spoken: `${now.toFixed(2)} millimetres`, readout: `${sign}${now.toFixed(2)}` }
  }
  switch (view) {
    case 'ends': return [between('length', 'Length', limits.length, ['shortest', 'longest']), share('end', 'Ends', limits.end, ['square', most], 'from square')]
    case 'height': return [between('length', `${called.charAt(0).toUpperCase()}${called.slice(1)} height`, limits.length, small ? ['short', 'tall'] : ['shortest', 'tallest'])]
    case 'plate': return [...(limits.plate ? [between('plate', 'Plate size', limits.plate, ['smallest', 'largest'], '⌀')] : []), share('off', 'Plate position', limits.off / 2, [small ? 'true' : 'true position', small ? 'edge' : 'edge of zone'], 'off')]
    case 'face': return [share('face', `Face ${letters.face ?? ''}`, limits.face, ['flat', small ? 'dished' : most], 'from flat'), ...thicknessSlider(part, made.thick, made.face * limits.face, name('Thickness'), small)]
    default: {
      const boss = body.form === 'boss'
      const word = `${called.charAt(0).toUpperCase()}${called.slice(1)}`
      const { bend, upright } = plugHold(part, feature, made.size, boss)
      const room = boss ? upright?.lean : bend
      const [key, off] = boss ? ['lean', 'lean'] as const : ['bend', 'bend'] as const
      const now = made[key] * (room ?? 0)
      return [
        { key: 'size', label: name(`${word} size`), value: made.size, ...pattern.size, step: (pattern.size.max - pattern.size.min) / 40, spoken: `${formatMm(made.size)} millimetres`, readout: `⌀${formatMm(made.size)}` },
        { key, label: name(`${word} ${off}`), value: made[key], min: 0, max: 1, step: 0.02, ends: [boss ? 'upright' : 'straight', room === undefined ? 'no limit' : most],
          spoken: room === undefined ? 'Nothing on the drawing limits this' : `${formatMm(now)} millimetres`, readout: room === undefined ? 'no limit' : now.toFixed(3) },
      ]
    }
  }
}

/** What the player's round part has to go into, and between which sizes its opening can be. */
function openingOf(requirements: readonly Requirement[], parts: readonly Part[], feature: string): { opening: SizeLimits; into: Part | undefined } {
  const need = requirements.find((r) => r.type === 'passes-through')
  if (need?.type !== 'passes-through' || need.feature !== feature) throw new Error('A pin or a boss needs something to go into')
  if (typeof need.opening === 'number') return { opening: { min: need.opening, max: need.opening }, into: undefined }
  const into = parts.find((p) => p.id === need.opening)
  const hole = into?.features.find((f): f is CylinderPattern => f.kind === 'cylinders' && f.material === 'internal')
  if (!into || !hole) throw new Error(`There is no hole in ${need.opening}`)
  return { opening: hole.size, into }
}

/** The player controls one pin, rod or boss that has to go into something round. */
export function plugAct({ problem, names, machine: runs }: Puzzle): Act {
  const [feature] = problem.player.features
  const { opening, into } = openingOf(problem.requirements, problem.parts, feature)
  const machine = runs && isKit(runs) ? runs : undefined
  const plan = plugPlan(problem.reference, feature, into, machine)
  const { body, letters, called } = plan
  const boss = body.form === 'boss'
  const views: (ActView & { id: PlugView })[] = boss
    ? [{ id: 'lean', label: 'Lean', own: true }, { id: 'face', label: `Face ${letters.face ?? ''}`, own: false }, { id: 'height', label: 'Height', own: false }, { id: 'plate', label: 'Plate', own: false }]
    : [{ id: 'shape', label: 'Shape', own: true }, { id: 'ends', label: 'Ends', own: false }]

  // A rod much longer than it is thick would be a hair on the bench.
  const real = requireFeature(problem.reference, feature, 'cylinders').height
  const short = real && body.length < 0.9 * middle(real) ? ` The ${called} is drawn shorter than it is.` : ''

  const scaleWords = (part: Part, view: PlugView, factor: number) => {
    const k = restFactors(part, feature)
    switch (view) {
      case 'ends': return `Ends drawn ${k.end}× larger, length ${k.length}×.`
      case 'height': return `Height drawn ${k.length}× larger.`
      case 'plate': return `Errors drawn ${k.plate}× larger.`
      case 'face': return `Face drawn ${k.face}× larger, thickness ${k.thick}×.`
      default: return `Errors drawn ${factor}× larger.${short}`
    }
  }

  return {
    views,
    viewOf: (frame, locked) => (!locked ? boss ? 'lean' : 'shape' : boss ? (frame === 'flatness' ? 'face' : 'plate') : 'ends'),
    counted: false,
    whereTo: `Now pick where it goes: the size, or the surface of the ${called}.`,
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict) => plugVerdict(verdict, names, plan),
    step: (step) => plugStepWords(step, names, plan),

    desk(part, viewId, chosen, small) {
      const view = viewId as PlugView
      const { size: { min, max } } = requireFeature(part, feature, 'cylinders')
      const set = { ...usualPlug(part, feature), ...chosen }
      // Where the player sets the size limits, the size that was made has to stay between them.
      const made: PlugMade = { ...set, size: Math.min(max, Math.max(min, set.size)) }
      const shape = plugShapeFor(part, feature, plan, opening)
      return {
        sliders: plugSliders(view, part, feature, made, plan, small),
        notes: plugNotes(part, feature, made.size, plan, view),
        scene: { kind: 'plug', plan, shape, mode: 'live', part, feature, made, view },
        scale: scaleWords(part, view, shape.factor),
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      // Once the pin is in, the machine shows what that is worth. Where the part going in is all that it does, there is nothing to add.
      const into = steps.findIndex((s) => s.kind === 'assemble' || (s.kind === 'enter' && s.margin > -1e-6))
      if (machine?.runs === 'after' && into >= 0) steps.splice(into + 1, 0, { kind: 'work', margin: verdict.margin ?? 0 })
      if (!steps.length || (worst?.type !== 'passes-through' && worst?.type !== 'max-clearance')) return undefined
      const shape = plugShapeFor(drawing, feature, plan, opening)
      const timeline = makePlugFilm({ steps, shape, worst, machine })
      const told = steps.some((s) => s.kind === 'work') ? 'work' : worst.type === 'passes-through' ? 'enter' : 'play'
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => (outcome === 'wasteful' ? kind.endsWith('-section') : kind === told)),
        sceneAt: (time, playing, scrapping) => ({ kind: 'plug', plan, shape, mode: 'release', timeline, worst, focus: 0, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.${short}`,
      }
    },
  }
}
