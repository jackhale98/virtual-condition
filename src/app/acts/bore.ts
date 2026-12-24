import { boreHold, type CylinderPattern, type Edge, type Part, patternHold, releaseSteps, requireFeature, type SizeLimits, zoneDiameter } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Puzzle } from '../../puzzle/load'
import { type BoreSeat, makeBoreFilm } from '../../stage/bore-film'
import { type BoreBody, boreFactor, type BoreNeed, boreShape } from '../../stage/bore-shape'
import { axisFrames, leanRoom } from '../../stage/example'
import { exampleThickness } from '../../stage/thickness'
import { type BoreMade, type BoreView, restFactor, restLimits } from './bore-live'
import { boreNotes, boreStepWords, boreVerdict } from './bore-words'
import { thicknessSlider } from './thickness'
import type { Act, ActView, BorePlan, Slider } from './types'

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
const round = (part: Part, id: string) => part.features.find((f): f is CylinderPattern => f.id === id && f.kind === 'cylinders')

/** What the bore goes through, read from the drawing. */
export function borePlan(part: Part, feature: string): BorePlan {
  const thickness = part.thickness ? middle(part.thickness) : 14
  const [boss, flange] = [round(part, 'boss'), round(part, 'flange')]
  const letters: Partial<Record<BoreSeat, string>> = {}
  for (const { letter, feature: id } of part.datumFeatures) {
    const on = part.features.find((f) => f.id === id)
    if (on?.kind === 'cylinders') letters.axis = letter
    else if (on?.kind === 'plane') letters[on.normal === 'x' ? 'end' : on.normal === 'y' ? 'long' : boss ? 'shoulder' : 'face'] = letter
  }
  if (boss && flange) return { letters, body: { form: 'nozzle', flange: middle(flange.size) / 2, thickness, height: boss.height ? middle(boss.height) : 26 } }
  const edge = part.features.find((f): f is Edge => f.kind === 'edge')
  const at = requireFeature(part, feature, 'cylinders').centers[0]
  const size = edge?.stations[1]
  if (!at || !size) throw new Error(`${part.id} is not a part this act can show`)
  return { letters, body: { form: 'housing', size, at, thickness } }
}

/** One factor for the bore, its zone and the wall beside it. */
export function boreShapeFor(part: Part, feature: string, body: BoreBody, need: BoreNeed) {
  const pattern = requireFeature(part, feature, 'cylinders')
  const { position } = axisFrames(part, feature)
  const { min, max } = pattern.size
  const zone = position ? Math.max(zoneDiameter(pattern, position, min), zoneDiameter(pattern, position, max)) / 2 : 0
  const housing = body.form === 'housing'
  return boreShape(body, boreFactor(Math.max(zone, need.offset ?? 0.3), pattern.size, housing ? 9 : 6), pattern.size, need)
}

export function usualBore(part: Part, feature: string): BoreMade {
  const boss = round(part, 'boss')
  // An upright bore is the plain case, but where nothing stops it leaning, it starts by leaning.
  return {
    size: middle(requireFeature(part, feature, 'cylinders').size), reach: 1, lean: boreHold(part, feature).square ? 0 : 1, boss: boss ? middle(boss.size) : 0,
    face: 1, thick: 0.5, long: 1, end: 1, outline: 0, height: 0.5, flange: 0.5, off: 1,
  }
}

/** The as-made rules for one view of a part with a bore. */
export function boreSliders(view: BoreView, part: Part, feature: string, made: BoreMade, { body, letters }: BorePlan, small: boolean): Slider[] {
  const pattern = requireFeature(part, feature, 'cylinders')
  const limits = restLimits(part)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const most = small ? 'most' : 'most allowed'
  const none = 'Nothing on the drawing limits this'
  const size = (key: 'size' | 'boss', label: string, range: SizeLimits): Slider =>
    ({ key, label: name(label), value: made[key], ...range, step: (range.max - range.min) / 40, spoken: `${formatMm(made[key])} millimetres`, readout: `⌀${formatMm(made[key])}` })
  const share = (key: 'face' | 'long' | 'end' | 'off', label: string, limit: number, ends: [string, string], unit: string): Slider => ({
    key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends, spoken: `${(made[key] * limit).toFixed(3)} millimetres ${unit}`, readout: (made[key] * limit).toFixed(3),
  })
  /** From one size limit to the other. */
  const between = (key: 'height' | 'flange', label: string, range: SizeLimits, ends: [string, string], sign = ''): Slider => {
    const now = range.min + made[key] * (range.max - range.min)
    return { key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends, spoken: `${now.toFixed(2)} millimetres`, readout: `${sign}${now.toFixed(2)}` }
  }

  switch (view) {
    case 'face': {
      const housing = body.form === 'housing'
      const limit = housing ? limits.face : limits.square
      return [
        share('face', housing ? `Face ${letters.face ?? ''}` : `Shoulder ${letters.shoulder ?? ''}`, limit, housing ? ['flat', small ? 'bowed' : most] : ['square', most], housing ? 'from flat' : 'from square'),
        ...thicknessSlider(part, made.thick, made.face * limit, name(housing ? 'Thickness' : 'Flange thickness'), small),
      ]
    }
    case 'sides': return [share('long', `Side ${letters.long ?? ''}`, limits.long, ['square', most], 'from square'), share('end', `Side ${letters.end ?? ''}`, limits.end, ['square', most], 'from square')]
    case 'outline': {
      const out = made.outline * (made.outline > 0 ? limits.outside : limits.inside)
      const words = Math.abs(out) < 5e-3 ? 'as drawn' : `${Math.abs(out).toFixed(2)} ${out > 0 ? 'out' : 'in'}`
      return [{ key: 'outline', label: name('Outline'), value: made.outline, min: -1, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: words, readout: words }]
    }
    case 'boss': return [
      ...(limits.boss ? [size('boss', 'Boss size', limits.boss.size)] : []),
      ...(limits.boss?.height ? [between('height', 'Boss height', limits.boss.height, small ? ['short', 'tall'] : ['shortest', 'tallest'])] : []),
    ]
    case 'flange': return [...(limits.flange ? [between('flange', 'Flange size', limits.flange.size, ['smallest', 'largest'], '⌀')] : []), share('off', 'Flange position', limits.off / 2, [small ? 'true' : 'true position', small ? 'edge' : 'edge of zone'], 'off')]
    default: {
      const bore = size('size', 'Bore size', pattern.size)
      const hold = boreHold(part, feature)
      const { position } = axisFrames(part, feature)
      const held = position && hold.zone !== 'no'
      if (view === 'lean') {
        const room = hold.square ? leanRoom(part, feature, pattern, patternHold(part, feature), made) : undefined
        return [bore, {
          key: 'lean', label: name('Bore lean'), value: made.lean, min: 0, max: 1, step: 0.02, ends: ['upright', room === undefined ? 'no limit' : most],
          spoken: room === undefined ? none : `${formatMm(made.lean * room)} millimetres from end to end`, readout: room === undefined ? 'no limit' : `${formatMm(made.lean * room)}${small ? '' : ' lean'}`,
        }]
      }
      const off = held ? (made.reach * zoneDiameter(pattern, position, made.size)) / 2 : 0
      return [
        bore,
        { key: 'reach', label: name('Bore position'), value: made.reach, min: 0, max: 1, step: 0.02, ends: [small ? 'true' : 'true position', held ? small ? 'edge' : 'edge of zone' : 'no limit'],
          spoken: held ? `${formatMm(off)} millimetres off` : none, readout: held ? `${formatMm(off)} off` : 'no limit' },
        ...(limits.boss ? [size('boss', 'Boss size', limits.boss.size)] : []),
      ]
    }
  }
}

/** The player controls one bore that is measured from the rest of the part. */
export function boreAct({ problem, names }: Puzzle): Act {
  const { feature } = problem.player
  const plan = borePlan(problem.reference, feature)
  const { letters, body } = plan
  const housing = body.form === 'housing'
  const need: BoreNeed = {
    offset: problem.requirements.find((r) => r.type === 'max-offset')?.limit,
    wall: problem.requirements.find((r) => r.type === 'min-wall')?.limit,
  }
  const own: ActView[] = [{ id: 'place', label: 'Place', own: true }, { id: 'lean', label: 'Lean', own: true }]
  const rest: [BoreView, string][] = housing
    ? [['face', `Face ${letters.face ?? ''}`], ['sides', `Sides ${letters.long ?? ''}, ${letters.end ?? ''}`], ['outline', 'Outline']]
    : [['boss', 'Boss'], ['flange', 'Flange'], ['face', `Face ${letters.shoulder ?? ''}`]]
  const seats = Object.fromEntries((Object.entries(letters) as [BoreSeat, string][]).map(([seat, letter]) => [letter, seat]))

  const scaleWords = (part: Part, view: BoreView, factor: number) => {
    const { face, square, long, end, outside, inside, boss, flange, off } = restLimits(part)
    const span = (s?: SizeLimits) => (s ? s.max - s.min : 0)
    switch (view) {
      case 'face': return `Face drawn ${restFactor(housing ? face : square)}× larger, thickness ${restFactor(2 * (exampleThickness(part, 0, 0)?.half ?? 0))}×.`
      case 'sides': return `Sides drawn ${restFactor(Math.max(long, end))}× larger.`
      case 'outline': return `Outline drawn ${restFactor(outside + inside)}× larger.`
      case 'boss': return `Size drawn ${factor}× larger, height ${restFactor(span(boss?.height))}×.`
      case 'flange': return `Errors drawn ${restFactor(Math.max(span(flange?.size) / 2, off))}× larger.`
      default: return `Errors drawn ${factor}× larger.`
    }
  }

  return {
    views: [...own, ...rest.map(([id, label]) => ({ id, label, own: false }))],
    viewOf: (frame, locked) => (!locked ? (frame === 'perpendicularity' ? 'lean' : 'place')
      : housing ? (frame === 'flatness' ? 'face' : frame === 'perpendicularity' ? 'sides' : 'outline')
      : frame === 'perpendicularity' ? 'face' : 'flange'),
    counted: false,
    whereTo: 'Now pick where it goes: the size, or the surface of the bore.',
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict) => boreVerdict(verdict, names),
    step: (step) => boreStepWords(step, names, plan),

    desk(part, viewId, chosen, small) {
      const view = viewId as BoreView
      const made: BoreMade = { ...usualBore(part, feature), ...chosen }
      const shape = boreShapeFor(part, feature, body, need)
      return {
        sliders: boreSliders(view, part, feature, made, plan, small),
        notes: boreNotes(part, feature, made.size, plan, view),
        scene: { kind: 'bore', plan, shape, mode: 'live', part, feature, made, view },
        scale: scaleWords(part, view, shape.factor),
      }
    },

    film(drawing, verdict) {
      const { worst, outcome } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || (worst?.type !== 'max-offset' && worst?.type !== 'min-wall')) return undefined
      const shape = boreShapeFor(drawing, feature, body, need)
      const timeline = makeBoreFilm({ steps, shape, worst, seats })
      const told = worst.type === 'max-offset' ? 'offset' : 'wall'
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? `${told}-section` : told)),
        sceneAt: (time, playing, scrapping) => ({ kind: 'bore', plan, shape, mode: 'release', timeline, worst, focus: 0, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
