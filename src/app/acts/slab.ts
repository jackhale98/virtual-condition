import { type CylinderPattern, type Part, releaseSteps, requireFeature, slabClosedForm, type SizeLimits, type SlabFrame } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Puzzle } from '../../puzzle/load'
import { makeSlabFilm } from '../../stage/slab-film'
import { type SlabBody, slabFactor, slabShape } from '../../stage/slab-shape'
import { slabHeld, slabLimits, type SlabMade, slabRestFactors, type SlabView } from './slab-live'
import { slabNotes, type SlabPlan, slabStepWords, slabVerdict } from './slab-words'
import type { Act, ActView, Slider } from './types'

const middle = ({ min, max }: SizeLimits) => (min + max) / 2

export function slabPlan(part: Part, feature: string): SlabPlan {
  const { size, from } = requireFeature(part, feature, 'slab')
  const round = part.features.find((f): f is CylinderPattern => f.kind === 'cylinders')
  if (!round) throw new Error(`${part.id} is not round, so it cannot be shown yet`)
  const body: SlabBody = { form: from === undefined ? 'cover' : 'spacer', radius: middle(round.size) / 2, thickness: middle(size) }
  return { body, letter: part.seating[0] ?? 'A', called: part.id.replaceAll('-', ' ') }
}

/** One factor for the thickness and the shape of both faces, so that what fits between two planes also looks like it does. */
export function slabShapeFor(part: Part, feature: string, { body }: SlabPlan) {
  const slab = requireFeature(part, feature, 'slab')
  const frames = part.controls.flatMap((c): SlabFrame[] => (c.target.feature === feature && c.target.attach === 'size' && c.characteristic === 'flatness' ? c.segments.map((segment) => ({ characteristic: 'flatness', surface: false, segment })) : []))
  const half = (slab.size.max - slab.size.min) / 2
  return slabShape(body, slabFactor(Math.max(half, -slabClosedForm(slab, frames, 'gap', 0) / 2)))
}

export function usualSlab(part: Part, feature: string): SlabMade {
  return { size: middle(requireFeature(part, feature, 'slab').size), tilt: 1, bow: 1, round: 0.5, lean: 1, arch: 1 }
}

/** The as-made rules for one view of a cover or a spacer. */
export function slabSliders(view: SlabView, part: Part, feature: string, made: SlabMade, { body, letter }: SlabPlan, small: boolean): Slider[] {
  const { size } = requireFeature(part, feature, 'slab')
  const limits = slabLimits(part, feature)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const most = small ? 'most' : 'most allowed'
  const share = (key: 'tilt' | 'bow' | 'lean' | 'arch', label: string, room: number, straight: string): Slider => ({
    key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends: [straight, most], spoken: `${formatMm(made[key] * room)} millimetres`, readout: (made[key] * room).toFixed(3),
  })
  if (view === 'bottom') return [share('arch', `Face ${letter}`, limits.arch, 'flat')]
  if (view === 'outside') {
    const now = limits.round.min + made.round * (limits.round.max - limits.round.min)
    return [
      { key: 'round', label: name('Diameter'), value: made.round, min: 0, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: `${now.toFixed(2)} millimetres`, readout: `⌀${now.toFixed(2)}` },
      share('lean', small ? 'Lean' : 'Outside lean', limits.lean, 'upright'),
    ]
  }
  const { tilt, bow } = slabHeld(part, feature, made)
  return [
    { key: 'size', label: name('Thickness'), value: made.size, ...size, step: (size.max - size.min) / 40, spoken: `${formatMm(made.size)} millimetres`, readout: formatMm(made.size) },
    ...(body.form === 'spacer' ? [share('tilt', small ? 'Tilt' : 'Tilt of the top', tilt, 'level')] : []),
    share('bow', small ? 'Bow' : 'Bow of the face', bow, 'flat'),
  ]
}

/** The player controls one face of a cover or a spacer, or the thickness behind it. */
export function slabAct({ problem, names }: Puzzle): Act {
  const { feature } = problem.player
  const plan = slabPlan(problem.reference, feature)
  const { body, letter, called } = plan
  const cover = body.form === 'cover'
  const views: (ActView & { id: SlabView })[] = [
    { id: 'face', label: cover ? 'Face' : 'Top', own: true }, { id: 'outside', label: 'Outside', own: false },
    ...(cover ? [] : [{ id: 'bottom' as const, label: `Face ${letter}`, own: false }]),
  ]

  return {
    views,
    viewOf: (frame, locked) => (!locked ? 'face' : frame === 'flatness' ? 'bottom' : 'outside'),
    counted: false,
    whereTo: `Now pick where it goes: the top face of the ${called}, or its thickness.`,
    placeName: (attach) => (attach === 'size' ? 'thickness' : 'top face'),
    verdict: (verdict, drawing) => slabVerdict(verdict, drawing, feature, names),
    step: (step) => slabStepWords(step, names, plan),

    desk(part, viewId, chosen, small) {
      const view = viewId as SlabView
      const made: SlabMade = { ...usualSlab(part, feature), ...chosen }
      const shape = slabShapeFor(part, feature, plan)
      const k = slabRestFactors(part, feature)
      return {
        sliders: slabSliders(view, part, feature, made, plan, small),
        notes: slabNotes(part, feature, made, plan, view),
        scene: { kind: 'slab', plan, shape, mode: 'live', part, feature, made, view },
        scale: `Errors drawn ${view === 'face' ? shape.factor : view === 'outside' ? k.round : k.arch}× larger.`,
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || (worst?.type !== 'max-gap' && worst?.type !== 'max-variation')) return undefined
      const shape = slabShapeFor(drawing, feature, plan)
      const timeline = makeSlabFilm({ steps, shape, worst })
      const told = worst.type === 'max-gap' ? 'gap' : 'sweep'
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? `${told}-section` : told)),
        sceneAt: (time, playing, scrapping) => ({ kind: 'slab', plan, shape, mode: 'release', timeline, worst, focus: 0, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
