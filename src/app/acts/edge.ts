import { releaseSteps, requireFeature, type Part } from '../../engine'
import type { Puzzle } from '../../puzzle/load'
import { edgeLines, makeEdgeFilm } from '../../stage/edge-film'
import { edgeFactor, edgeShape } from '../../stage/edge-shape'
import { type EdgeAsMade, edgeMiddle, edgeZone, plateLimits } from '../../stage/edge-example'
import { type EdgeMade, type EdgeView, plateFactor } from './edge-live'
import { edgeNotes, edgeStepWords, edgeVerdict, type Letters } from './edge-words'
import { thicknessSlider } from './thickness'
import type { Act, EdgePlan, Slider } from './types'

/** The letters on the seating face and on the two sides that meet the stops. */
export function lettersOn(part: Part): Letters {
  const on = (normal: 'x' | 'y' | 'z') => {
    const face = part.features.find((f) => f.kind === 'plane' && f.normal === normal)
    const letter = part.datumFeatures.find((d) => d.feature === face?.id)?.letter
    if (!letter) throw new Error(`${part.id} has no datum facing ${normal}`)
    return letter
  }
  return { x: on('x'), y: on('y'), z: on('z') }
}

/** The as-made sliders for one view of an edge. */
export function edgeSliders(view: EdgeView, part: Part, feature: string, made: EdgeMade, letters: Letters, small: boolean): Slider[] {
  const name = (short: string) => (small ? short : `${short}, as made`)
  const share = (key: 'face' | 'long' | 'end', label: string, limit: number, ends: [string, string], unit: string): Slider => ({
    key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends,
    spoken: `${(made[key] * limit).toFixed(3)} millimetres ${unit}`, readout: (made[key] * limit).toFixed(3),
  })
  const limits = plateLimits(part, feature)
  const most = small ? 'most' : 'most allowed'
  if (view === 'face') return [share('face', `Face ${letters.z}`, limits.face, ['flat', small ? 'bowed' : 'most allowed'], 'from flat'), ...thicknessSlider(part, made.thick, made.face * limits.face, name('Thickness'), small)]
  if (view === 'sides') return [share('long', `Side ${letters.y}`, limits.long, ['square', most], 'from square'), share('end', `Side ${letters.x}`, limits.end, ['square', most], 'from square')]
  return surfaceSliders(part, feature, made, small)
}

/** Where a surface with a profile zone is, and how much it goes in and out along its length. */
export function surfaceSliders(part: Part, feature: string, made: EdgeAsMade, small: boolean): [Slider, Slider] {
  const name = (short: string) => (small ? short : `${short}, as made`)
  const most = small ? 'most' : 'most allowed'
  const zone = edgeZone(part, feature)
  const middle = edgeMiddle(zone, made)
  const none = 'Nothing on the drawing limits this'
  const where = Math.abs(middle) < 5e-3 ? 'as drawn' : `${Math.abs(middle).toFixed(2)} ${middle > 0 ? 'out' : 'in'}`
  const wide = (made.ripple * (zone.outside + zone.inside)).toFixed(2)
  return [
    { key: 'place', label: name('Edge'), value: made.place, min: -1, max: 1, step: 0.02, ends: small ? ['in', 'out'] : ['furthest in', 'furthest out'], spoken: zone.limited ? where : none, readout: zone.limited ? where : 'no limit' },
    { key: 'ripple', label: name('Ripple'), value: made.ripple, min: 0, max: 1, step: 0.02, ends: ['smooth', zone.limited ? most : 'no limit'], spoken: zone.limited ? `${wide} millimetres from side to side` : none, readout: zone.limited ? wide : 'no limit' },
  ]
}

export const usualEdge: EdgeMade = { place: 0, ripple: 0.5, face: 1, thick: 0.5, long: 1, end: 1 }

/** The player controls the edge of a plate that must match the part it sits on. */
export function edgeAct({ problem, names }: Puzzle): Act {
  const [feature] = problem.player.features
  const edge = requireFeature(problem.reference, feature, 'edge')
  const letters = lettersOn(problem.reference)
  const plan: EdgePlan = { shape: edgeShape(edge, 1), letters, ends: edge.between ?? ['one end', 'the other end'] }
  const [from, to] = plan.ends
  const others = problem.parts.filter((p) => p.id !== problem.player.part)

  /** One factor for every edge in the picture, chosen for the widest zone among them. */
  const shapeFor = (part: Part) => {
    const reach = [part, ...others].flatMap((p) => { const zone = edgeZone(p, feature); return [zone.outside, zone.inside] })
    return edgeShape(edge, edgeFactor(Math.max(...reach)))
  }

  return {
    views: [{ id: 'edge', label: 'Edge', own: true }, { id: 'face', label: `Face ${letters.z}`, own: false }, { id: 'sides', label: `Sides ${letters.y}, ${letters.x}`, own: false }],
    viewOf: (frame, locked) => (!locked ? 'edge' : frame === 'flatness' ? 'face' : frame === 'perpendicularity' ? 'sides' : 'edge'),
    counted: false,
    whereTo: `Now pick the edge it controls, from ${from} to ${to}.`,
    placeName: () => 'edge',
    verdict: (verdict, drawing) => edgeVerdict(verdict, drawing, feature, names),
    step: (step) => edgeStepWords(step, names),

    desk(part, viewId, chosen, small) {
      const view = viewId as EdgeView
      const made: EdgeMade = { ...usualEdge, ...chosen }
      const shape = shapeFor(part)
      const limits = plateLimits(part, feature)
      return {
        sliders: edgeSliders(view, part, feature, made, letters, small),
        notes: edgeNotes(part, feature, letters, view),
        scene: { kind: 'edge', plan, shape, mode: 'live', part, feature, made, view },
        scale: view === 'face' ? `Face drawn ${plateFactor(limits.face)}× larger, thickness ${plateFactor(part.thickness ? part.thickness.max - part.thickness.min : 0)}×.` : view === 'sides' ? `Sides drawn ${plateFactor(Math.max(limits.long, limits.end))}× larger.` : `Errors drawn ${shape.factor}× larger.`,
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || worst?.type !== 'max-step') return undefined
      const shape = shapeFor(drawing)
      const lines = edgeLines({ steps, worst, edge, factor: shape.factor })
      const timeline = makeEdgeFilm({ steps, worst, edge, factor: shape.factor, normals: { [letters.x]: 'x', [letters.y]: 'y', [letters.z]: 'z' } }, lines)
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? 'step-section' : 'step')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'edge', plan, shape, mode: 'release', timeline, lines, worst, focus: 1, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
