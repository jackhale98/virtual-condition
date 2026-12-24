import { boreHold, createTrial, type Part, releaseSteps, wallAround, zoneDiameter } from '../../engine'
import { formatMm } from '../../drawing/format'
import { isKit } from '../../parts/machines'
import { END, FEET, OUTSIDE, railOf } from '../../parts/rails'
import { answerToPart, type Puzzle } from '../../puzzle/load'
import { axisFrames } from '../../stage/example'
import { makeRailFilm, type RailSeat } from '../../stage/rail-film'
import { drifted, railShape } from '../../stage/rail-shape'
import { shareSlider } from './plate-body'
import { isBoreView, railLimits, type RailMade, type RailView, readBore, usualRail } from './rail-live'
import { railNot, railNotes, railStepWords, railVerdict } from './rail-words'
import type { Act, ActView, Chosen, RailPlan, Slider } from './types'

/** Everything the bench needs to know about a rail and what it feeds. */
export function railPlan({ problem: { reference, player, requirements }, machine }: Pick<Puzzle, 'problem' | 'machine'>): RailPlan {
  const body = railOf(reference)
  const need = requirements.find((r) => r.type === 'min-wall')
  if (!body || !need || player.features[0] !== body.bore.id) throw new Error(`On ${reference.id} only the bore can be the player's, and it needs a wall to keep`)
  if (!machine || !isKit(machine)) throw new Error('A rail needs a machine that it feeds')
  const on = (feature: string) => reference.datumFeatures.find((d) => d.feature === feature)?.letter ?? ''
  return { body, letters: { axis: on(OUTSIDE), end: on(END), feet: on(FEET) }, limit: need.limit, machine }
}

/** The as-made rules for one view of a rail. */
export function railSliders(view: RailView, part: Part, made: RailMade, plan: RailPlan, most: number, small: boolean): Slider[] {
  const { letters, body } = plan
  const limits = railLimits(part, plan)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const furthest = small ? 'most' : 'most allowed'
  const between = (key: 'outside' | 'long', label: string, { min, max }: { min: number; max: number }, sign: string, ends: [string, string]): Slider => {
    const now = (min + made[key] * (max - min)).toFixed(2)
    return { key, label: name(label), value: made[key], min: 0, max: 1, step: 0.02, ends, spoken: `${now} millimetres`, readout: `${sign}${now}` }
  }
  const either = (key: 'feet' | 'outlets', label: string, room: number, words: readonly [string, string], ends: [string, string]): Slider => {
    const by = (made[key] * room) / 2
    const now = Math.abs(by) < 5e-4 ? 'as drawn' : `${Math.abs(by).toFixed(room < 0.5 ? 3 : 2)} ${words[by < 0 ? 0 : 1]}`
    return { key, label: name(label), value: made[key], min: -1, max: 1, step: 0.02, ends, spoken: now, readout: now }
  }
  switch (view) {
    // Both are in mm, and go past what the drawing allows, because a rail that is turned down can be the one to look for.
    case 'bore': return [
      { key: 'size', label: name('Bore size'), value: made.size, min: body.bore.size.min, max: body.bore.size.max, step: 0.01, spoken: `${formatMm(made.size)} millimetres`, readout: `⌀${formatMm(made.size)}` },
      { key: 'off', label: name('Bore drift'), value: made.off, min: 0, max: most, step: 0.01, spoken: `${formatMm(made.off)} millimetres off at the far end`, readout: `${formatMm(made.off)} off` },
    ]
    case 'outside': return [between('outside', `Outside ${letters.axis}`, limits.round, '⌀', ['smallest', 'largest']), between('long', 'Length', limits.long, '', ['shortest', 'longest'])]
    case 'end': return [shareSlider('end', name(`End ${letters.end}`), made.end, limits.end, ['square', furthest], 'from square')]
    case 'feet': return [either('feet', `Feet ${letters.feet}`, limits.feet, ['higher', 'lower'], ['highest', 'lowest'])]
    case 'outlets': return [either('outlets', 'Outlets', limits.outlets, ['in', 'out'], ['smallest', 'largest'])]
  }
}

/** The bore along a rail, which has to leave enough of a wall all the way. */
export function railAct(puzzle: Puzzle): Act {
  const { problem, names, quotes = [], reference } = puzzle
  const [feature] = problem.player.features
  const plan = railPlan(puzzle)
  const { letters, body, limit, machine } = plan
  const trial = createTrial(problem)
  // As far as the loosest of the drawings lets a bore go, and a little more.
  const reach = [reference, ...quotes.map((q) => q.answer)].map((answer) => {
    const { position } = axisFrames(answerToPart(puzzle, answer), feature)
    return position ? Math.max(...[body.bore.size.min, body.bore.size.max].map((size) => zoneDiameter(body.bore, position, size))) / 2 : 0
  })
  const most = Math.ceil((Math.max(...reach) + 0.05) * 20 - 1e-6) / 20
  const shape = railShape(body, limit, most)
  const views: ActView[] = [
    { id: 'bore', label: 'Bore', own: true }, { id: 'outside', label: `Outside ${letters.axis}`, own: false }, { id: 'end', label: `End ${letters.end}`, own: false },
    { id: 'feet', label: `Feet ${letters.feet}`, own: false }, { id: 'outlets', label: 'Outlets', own: false },
  ]
  const seats = Object.fromEntries((Object.entries(letters) as [RailSeat, string][]).map(([seat, letter]) => [letter, seat]))
  const madeOf = (chosen: Chosen): RailMade => ({ ...usualRail(plan), ...chosen })
  const scale = `Errors in the bore drawn ${shape.factor}× larger.`

  return {
    views,
    viewOf: (_frame, locked, on) => (!locked ? 'bore' : on === END ? 'end' : on === FEET ? 'feet' : on === OUTSIDE ? 'outside' : 'outlets'),
    counted: false,
    whereTo: 'Now pick the size of the bore.',
    placeName: (attach) => (attach === 'size' ? 'size' : 'surface'),
    verdict: (verdict) => railVerdict(verdict, names, plan),
    step: (step) => railStepWords(step, names, plan),
    proves: {
      made: (chosen) => { const { size, off } = madeOf(chosen); return { state: { kind: 'cylinders', cylinders: [drifted(size, off)] }, words: `⌀${formatMm(size)}, ${formatMm(off)} off` } },
      not: (shop, fault, trial, chosen) => { const { size, off } = madeOf(chosen); return railNot(shop, fault, trial, wallAround(body.outside.size.min, drifted(size, off))) },
    },

    desk(part, id, chosen, small) {
      const view = id as RailView
      const made = madeOf(chosen)
      const { held, state } = readBore(part, feature, made, plan)
      const passes = held && !boreHold(part, feature).free.length ? trial(part, { kind: 'cylinders', cylinders: [state] }).passes : undefined
      const { shown } = railLimits(part, plan)
      return {
        sliders: railSliders(view, part, made, plan, most, small),
        notes: railNotes(part, feature, made, plan, view, passes),
        scene: { kind: 'rail', plan, shape, mode: 'live', part, feature, made, view, passes },
        scale: isBoreView(view) ? scale : view === 'outside' ? `Size drawn ${shown.round}× larger, length ${shown.long}×.` : `Errors drawn ${shown[view as 'end' | 'feet' | 'outlets']}× larger.`,
      }
    },

    film(drawing, verdict) {
      // The search may go a millionth past the limit, so whatever is said goes by the exact margin.
      const { worst, outcome, margin = 0 } = verdict
      const steps = releaseSteps(drawing, feature, verdict)
      if (!steps.length || worst?.type !== 'min-wall') return undefined
      steps.splice(steps.findIndex((s) => s.kind === 'wall') + 1, 0, { kind: 'work', margin })
      const exact = { ...worst, margin }
      const timeline = makeRailFilm({ steps, shape, worst: exact, seats, machine })
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (outcome === 'wasteful' ? 'wall-section' : 'work')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'rail', plan, shape, mode: 'release', timeline, worst: exact, drawing, focus: 0, time, playing, scrapping }),
        scale,
      }
    },
  }
}
