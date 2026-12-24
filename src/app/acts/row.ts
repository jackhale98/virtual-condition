import { releaseSteps, type Part } from '../../engine'
import type { Puzzle } from '../../puzzle/load'
import { isKit } from '../../parts/machines'
import { makeRowFilm, type Thrown } from '../../stage/row-film'
import { CELLS } from '../../stage/row-shape'
import { capital } from '../words'
import { fromBehind, behindRoom } from './mount-live'
import { pushedDesk, pushedPlan } from './mount'
import { rowLinks, rowMade, rowPlan, rowShares, rowSliders, shapeFor, TOGETHER, USUAL_ROW } from './row-live'
import { behindNote, type RowNames, rowNotes, rowStepWords, rowVerdict, sizeOfReject } from './row-words'
import { slabAct, slabPlan } from './slab'
import type { Act, ActView, Chosen, Desk, RowBenchPlan, Scene } from './types'

const spoken = (id: string) => id.replaceAll('-', ' ')
/** Names inside the view of one part, so that two parts can each have a size of their own. */
const SEPARATOR = '/'
export const inside = (feature: string, name: string) => `${feature}${SEPARATOR}${name}`

/**
 * The player controls two parts: the ones that stand in a row, and the plates at both ends of it. Each part by itself is
 * shown just as in a puzzle of its own. Only the view of all of them, and what happens after, belong to this act.
 */
export function rowAct(puzzle: Puzzle): Act {
  const { problem, machine } = puzzle
  if (!machine || !isKit(machine)) throw new Error('A row of parts needs a machine')
  const links = rowLinks(problem)
  const plan = rowPlan(puzzle, links)
  const owned = [{ ...problem.player, reference: problem.reference }, ...problem.also ?? []]
  const own = (id: string) => { const found = owned.find((o) => o.part === id); if (!found) throw new Error(`The ${id} is not the player's`); return found }
  const [cell, plate] = [own(links.cell.part), own(links.plate.part)]
  const [cellFeature, plateFeature] = [cell.features[0], plate.features[0]]
  const fixed = problem.parts.filter((p) => !owned.some((o) => o.part === p.id))
  const usual = rowShares(links, [...fixed, ...owned.map((o) => o.reference)])
  if (!usual.plate) throw new Error('The reference does not hold the plates')
  const usualPlate = usual.plate
  const near = plate.reference.datumFeatures.find((d) => d.feature === links.plate.to)?.letter ?? ''

  const { also: _others, ...rest } = problem
  const { machine: _machine, ...without } = puzzle
  // The machine stays off the bench while one part is looked at by itself.
  const cells = slabAct({ ...without, problem: { ...rest, player: { part: cell.part, features: cell.features }, reference: cell.reference } } as Puzzle)
  const standing = pushedPlan(plate.reference, plateFeature, plan.plate.hole)
  const plates = pushedDesk(standing, plateFeature)
  const one = slabPlan(cell.reference, cellFeature)
  const bench: RowBenchPlan = { row: plan, cell: { ...one, alone: true, body: { ...one.body, color: CELLS[0] } }, plate: standing, letters: { near, behind: standing.letters.behind } }
  const names: RowNames = { cell: spoken(cell.part), plate: spoken(plate.part), under: spoken(links.under.part), near, machine }

  const solo = { [cellFeature]: { act: cells, called: names.cell }, [plateFeature]: { act: plates, called: names.plate } }
  const viewsOf = (feature: string): ActView[] => (solo[feature]?.act.views ?? []).map((v) => ({ ...v, id: inside(feature, v.id), on: feature, label: v.own ? capital(solo[feature]?.called ?? '') : v.label }))
  const every = [...viewsOf(cellFeature), ...viewsOf(plateFeature)]
  const drawn = (parts: readonly Part[]) => [...fixed, ...parts]
  const find = (parts: readonly Part[], id: string): Part => { const found = parts.find((p) => p.id === id); if (!found) throw new Error(`There is no drawing of the ${id}`); return found }

  /** One part by itself, as its own act has it. */
  function alone(parts: readonly Part[], feature: string, view: string, chosen: Chosen, small: boolean): Desk {
    const { act } = solo[feature] ?? { act: cells }
    const part = find(parts, feature === cellFeature ? cell.part : plate.part)
    const mine = Object.fromEntries(Object.entries(chosen).flatMap(([key, value]) => (key.startsWith(inside(feature, '')) ? [[key.slice(feature.length + 1), value]] : [])))
    const desk = act.desk(part, view, mine, small)
    const { scene } = desk
    if (scene.mode !== 'live' || (scene.kind !== 'slab' && scene.kind !== 'mount')) throw new Error('This bench shows one part at a time while the drawing is edited')
    const shown = scene.kind === 'slab' && bench.cell ? { ...scene, plan: bench.cell, alone: true } : scene
    const { behind } = standing.letters
    const away = view === 'measured' && behind !== undefined && fromBehind(part, feature, standing)
    return {
      ...desk,
      sliders: desk.sliders.map((s) => ({ ...s, key: inside(feature, s.key) })),
      notes: away ? [...desk.notes.slice(0, 1), behindNote(behind, near, behindRoom(part), names)] : desk.notes,
      scene: { kind: 'row', plan: bench, mode: 'live', part, feature, made: mine, view, solo: shown } satisfies Scene,
    }
  }

  return {
    views: [...every.filter((v) => v.own), { id: TOGETHER, label: capital(machine.name), own: true }, ...every.filter((v) => !v.own)],
    viewOf: (frame, locked, on) => {
      const feature = on !== undefined && on in solo ? on : cellFeature
      return inside(feature, solo[feature]?.act.viewOf(frame, locked) ?? '')
    },
    counted: false,
    whereTo: plates.whereTo,
    placeName: (attach, on) => (on === undefined ? attach : solo[on]?.act.placeName(attach) ?? attach),
    verdict: (verdict, drawing, ...also) => rowVerdict(verdict, links, rowShares(links, drawn([drawing, ...also])), plan, names, (feature) => solo[feature]?.called),
    step: (step) => rowStepWords(step, names, plan),

    desk(first, id, chosen, small, ...also) {
      const parts = [first, ...also]
      const [feature = '', view] = id.split(SEPARATOR)
      if (view !== undefined) return alone(parts, feature, view, chosen, small)
      const shares = rowShares(links, drawn(parts))
      const shape = shapeFor(plan, shares, usualPlate)
      const made = rowMade(shares, { ...USUAL_ROW, ...chosen }, plan)
      return {
        sliders: rowSliders(shares, chosen, near, small),
        notes: rowNotes(shares, made, plan, names),
        scene: { kind: 'row', plan: bench, mode: 'live', part: find(parts, plate.part), feature: plateFeature, made: { ...USUAL_ROW, ...chosen }, view: id, shape, row: made, loose: !shares.plate },
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },

    film(drawing, verdict, ...also) {
      const { worst, margin = 0, rejectedPart } = verdict
      if (worst?.type !== 'leaves-room') return undefined
      const steps = releaseSteps(drawing, problem.player.features[0], verdict)
      // One that cannot be closed is never used.
      const closed = steps.findIndex((s) => s.kind === 'shut-lid')
      const stuck = worst.why === 'tight' && margin < -1e-6
      if (!stuck) steps.splice(closed + 1, 0, { kind: 'work', margin })
      const shape = shapeFor(plan, rowShares(links, drawn([drawing, ...also])), usualPlate)
      const state = rejectedPart?.made[rejectedPart.feature]
      const size = state && sizeOfReject(state, plan.reach)
      const thrown: Thrown | undefined = size === undefined ? undefined
        : state?.kind === 'slab' ? { part: 'cell', thick: shape.thick(size) } : { part: 'plate', reach: plan.scale * (plan.reach + shape.factor * (size - plan.reach)) }
      const exact = { ...worst, margin }
      const timeline = makeRowFilm({ steps, shape, worst: exact, thrown })
      return {
        ...timeline,
        leftAt: () => undefined,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (stuck ? 'shut-lid' : 'work')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'row', plan: bench, shape, mode: 'release', timeline, worst: exact, focus: 0, time, playing, scrapping }),
        scale: `Errors drawn ${shape.factor}× larger.`,
      }
    },
  }
}
