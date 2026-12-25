import { type CylinderPattern, type Edge, featureBounds, firstSegment, type Part, patternHold, releaseSteps, requireFeature, sectionLine, threadDepth } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Puzzle } from '../../puzzle/load'
import { axisFrames, leanRoom } from '../../stage/example'
import { chooseFactor, exaggerate } from '../../stage/exaggerate'
import { makeScrewFilm, turnedLine } from '../../stage/screw-film'
import { type ScrewBody, screwShape } from '../../stage/screw-shape'
import { type PlateLetters, plateScale, plateSliders, plateViewOf, plateViews, USUAL_PLATE } from './plate-body'
import { mostOff, screwHold, type ScrewMade, type ScrewView } from './screws-live'
import { screwNotes, screwStepWords, screwVerdict } from './screws-words'
import type { Act, ScrewPlan, Slider } from './types'

const round = (part: Part | undefined) => part?.features.find((f): f is CylinderPattern => f.kind === 'cylinders')

/** The plate with the tapped holes and what goes on it, read from both drawings. */
export function screwPlan(part: Part, feature: string, over: Part | undefined): ScrewPlan {
  const edge = part.features.find((f): f is Edge => f.kind === 'edge')
  const size = edge?.stations[1]
  if (!size || !part.thickness) throw new Error(`${part.id} is not a part this act can show`)
  const letters: { -readonly [K in keyof PlateLetters]: PlateLetters[K] } = {}
  for (const { letter, feature: id } of part.datumFeatures) {
    const on = part.features.find((f) => f.id === id)
    if (on?.kind === 'plane') letters[on.normal === 'x' ? 'end' : on.normal === 'y' ? 'long' : 'face'] = letter
  }
  const hole = round(over)
  const frame = over && hole && over.controls.find((c) => c.target.feature === hole.id && c.characteristic === 'position')
  const depth = threadDepth(part, feature)
  const body: ScrewBody = { size, centers: requireFeature(part, feature, 'cylinders').centers, thickness: (part.thickness.min + part.thickness.max) / 2, depth, cover: over?.thickness?.max ?? 12 }
  return { feature, body, letters, cover: over?.id ?? 'cover', ...(hole && { hole: hole.size, ...(frame && { opening: featureBounds(hole, firstSegment(frame)).inner.diameter }) }) }
}

/** One factor for the screws, their zones and the holes that they go through. */
export function screwShapeFor(part: Part, feature: string, { body, hole }: ScrewPlan, widest = 0) {
  const { size } = requireFeature(part, feature, 'cylinders')
  const { position } = axisFrames(part, feature)
  const off = Math.max(widest, position ? 2 * mostOff(position, body.depth, body.cover) : 0)
  return screwShape(body, exaggerate(chooseFactor({ reference: size.max, size: hole ?? size, zone: Math.max(off, 0.6), room: 16 }), size.max))
}

export const usualScrews = (part: Part, feature: string): ScrewMade => ({ ...USUAL_PLATE, reach: 1, lean: patternHold(part, feature).square === 'no' ? 1 : 0.6 })

/** The as-made rules for one view. A screw has no size to change, since it is as large as it can be. */
export function screwSliders(view: ScrewView, part: Part, feature: string, made: ScrewMade, { letters }: ScrewPlan, small: boolean): Slider[] {
  if (view !== 'screws') return plateSliders(view, part, made, letters, small)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const none = 'Nothing on the drawing limits this'
  const pattern = requireFeature(part, feature, 'cylinders')
  const hold = screwHold(part, feature)
  const { position } = axisFrames(part, feature)
  const off = position ? (made.reach * position.value) / 2 : undefined
  const room = position && hold.square !== 'no' ? leanRoom(part, feature, pattern, hold, { size: pattern.size.max, reach: made.reach }) : undefined
  return [
    { key: 'reach', label: name('Thread position'), value: made.reach, min: 0, max: 1, step: 0.02, ends: [small ? 'true' : 'true position', off === undefined ? 'no limit' : small ? 'edge' : 'edge of zone'],
      spoken: off === undefined ? none : `${formatMm(off)} millimetres off`, readout: off === undefined ? 'no limit' : `${formatMm(off)} off` },
    { key: 'lean', label: name('Thread lean'), value: made.lean, min: 0, max: 1, step: 0.02, ends: ['upright', room === undefined ? 'no limit' : small ? 'most' : 'most allowed'],
      spoken: room === undefined ? none : `${formatMm(made.lean * room)} millimetres from one end of the zone to the other`, readout: room === undefined ? 'no limit' : `${formatMm(made.lean * room)}${small ? '' : ' lean'}` },
  ]
}

/** The player controls tapped holes, and screws have to go through another part into them. */
export function screwsAct({ problem, names }: Puzzle): Act {
  const [feature] = problem.player.features
  const plan = screwPlan(problem.reference, feature, problem.parts.find((p) => p.id !== problem.player.part))
  const { letters } = plan

  return {
    views: [{ id: 'screws', label: 'Screws', own: true }, ...plateViews(letters).map(([id, label]) => ({ id, label, own: false }))],
    viewOf: (frame, locked) => (locked ? plateViewOf(frame) : 'screws'),
    counted: true,
    whereTo: 'Now pick where it goes: the thread, or the surface of a hole.',
    placeName: (attach) => (attach === 'size' ? 'thread' : 'surface'),
    verdict: (verdict, drawing) => screwVerdict(verdict, drawing, feature, names, plan),
    step: (step) => screwStepWords(step, names, plan),

    desk(part, viewId, chosen, small) {
      const view = viewId as ScrewView
      const made: ScrewMade = { ...usualScrews(part, feature), ...chosen }
      const shape = screwShapeFor(part, feature, plan)
      return {
        sliders: screwSliders(view, part, feature, made, plan, small),
        notes: screwNotes(part, feature, plan, view),
        scene: { kind: 'screws', plan, shape, mode: 'live', part, feature, made, view },
        scale: view === 'screws' ? `Errors drawn ${shape.factor}× larger, and screws without heads.` : plateScale(part, view),
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || worst?.type !== 'screws-through') return undefined
      const shape = screwShapeFor(drawing, feature, plan)
      const timeline = makeScrewFilm({ steps, shape, worst })
      const focus = worst.contacts[0]?.index ?? 0
      const line = turnedLine(shape, sectionLine(plan.body.centers, worst.contacts), focus)
      return {
        ...timeline,
        leftAt: () => undefined,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? 'section' : 'screws')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'screws', plan, shape, mode: 'release', timeline, line, worst, drawing, focus, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
