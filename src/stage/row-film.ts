import type { MadeLink, ReleaseStep, WorstRoom } from '../engine'
import type { Fate } from '../parts/machines/kit'
import { perchOn, type RowDrawn, type RowMade, type RowPlan, type RowShape, topOfPerch } from './row-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** Which of the player's parts is thrown away in the end, and how it is drawn there. */
export type Thrown = { part: 'cell'; thick: number } | { part: 'plate'; reach: number }

export type RowPose = {
  row: RowDrawn
  /** How far above their places the two plates, and every part of the row, still are. In mm on the stage. */
  plates: readonly [number, number]
  cells: readonly number[]
  /** How far above its perch the part is that does not go in. */
  out: number
  machine: { aside: number }
  crate: { aside: number }
  thrown: Thrown | undefined
  drop: number
  start: number
  run: number
  fate: Fate
  /** Whether the room that is allowed is shown, and how strongly what is wrong with it. */
  band: number
  clash: number
  cut: boolean
  view: number
}

export type RowScript = { steps: readonly ReleaseStep[]; shape: RowShape; worst: WorstRoom; thrown: Thrown | undefined }

/** How high each part starts, above where it belongs. */
const HIGH = 74
/** The time between one part of the row and the next. */
const EACH = 0.3

const lengthOf = (links: readonly MadeLink[], of: (link: MadeLink['link']) => boolean): MadeLink => {
  const found = links.find((l) => of(l.link))
  if (!found) throw new Error('This row has no such part')
  return found
}

/** The row as the engine made it. Whatever gives the room is what the plates stand on, and what goes across is what stands between them. */
export function madeRow(links: readonly MadeLink[]): RowMade {
  const [under, plate, cell] = [lengthOf(links, (l) => l.gives), lengthOf(links, (l) => !l.gives && 'from' in l), lengthOf(links, (l) => 'across' in l)]
  return { span: under.length, reach: [plate.length, plate.length], cells: Array.from({ length: cell.link.times }, () => cell.length) }
}

/** How the part stands that does not go in, and the highest corner of it. */
export function perched(plan: RowPlan, { cells, inside, left, out }: RowDrawn) {
  if (out === undefined) return undefined
  const { scale, floor, cell, plate } = plan
  const [low, high] = [floor + scale * cell.high, floor + scale * plate.high]
  // What stands out on top is as far from the side as the outermost piece of it.
  const far = Math.max(0, ...cell.pieces.slice(1).map((p) => p.along[1]))
  const perch = perchOn({ from: cells.at(-1)?.[1] ?? inside[0], left, low, high, tip: scale * (cell.tip - cell.high), inset: far ? (1 - far) * out : 0 }, out)
  return { perch, top: topOfPerch(perch, out, scale * cell.high) }
}

/** Turns the engine's release steps for a row of parts into poses. */
export function makeRowFilm({ steps, shape, worst, thrown }: RowScript): Timeline<RowPose> {
  const row = shape.draw(madeRow(worst.links))
  const fate: Fate = worst.margin > -1e-6 ? 'works' : worst.why
  const { count } = shape.plan
  const names = Array.from({ length: count }, (_, i) => `cell${i}`)
  const { go, steady, jump, at: valueAt } = makeTracks<string>({
    first: HIGH, second: HIGH, ...Object.fromEntries(names.map((n) => [n, 4 * HIGH])), out: 4 * HIGH, machine: 0, crate: -1, drop: 60, start: 0, run: 0, band: 0, clash: 0, view: 0,
  })
  const stops: Stop[] = []
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  let t = 0.3

  for (const step of steps) {
    switch (step.kind) {
      case 'stand':
        go('first', t, 0.9, 0)
        go('second', t + 0.35, 0.9, 0)
        t += 1.6
        break
      case 'fill': {
        row.cells.forEach((_, i) => {
          jump(`cell${i}`, t + EACH * i, HIGH)
          go(`cell${i}`, t + EACH * i, 0.5, 0)
        })
        t += EACH * row.cells.length + 0.35
        if (row.out !== undefined) {
          jump('out', t, HIGH)
          go('out', t, 0.6, 0)
          // It is tried again, and springs back again.
          for (const again of [0.75, 1.25]) { go('out', t + again, 0.2, 9); go('out', t + again + 0.2, 0.2, 0) }
          go('clash', t + 1.2, 0.3, 1)
          t += 2
        }
        t += 0.3
        break
      }
      case 'shut-lid':
        steady('start', t, 1.3, 1)
        if (fate === 'tight') { steady('run', t + 1.4, 2, 1); t += 3.6 } else t += 1.6
        break
      case 'work':
        steady('run', t, 4.2, 1)
        t += 4.4
        break
      case 'shut-lid-section':
        cuts.push([t + 0.05, true])
        go('view', t + 0.05, 1.1, 1)
        go('band', t + 1.1, 0.4, 1)
        if (fate !== 'works') go('clash', t + 1.3, 0.4, 1)
        t += 3
        break
      case 'scrap':
        cuts.push([t, false])
        go('band', t, 0.3, 0)
        go('view', t, 0.8, 0)
        go('machine', t + 0.6, 0.9, 1)
        swapAt = t + 1.5
        go('crate', swapAt, 0.9, 0)
        go('drop', swapAt + 0.9, 0.7, 0)
        t += 4
        break
      default:
        throw new Error(`A row of parts has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: string) => valueAt(track, time)
      return {
        row, plates: [at('first'), at('second')], cells: row.cells.map((_, i) => at(`cell${i}`)), out: at('out'),
        machine: { aside: at('machine') }, crate: { aside: at('crate') }, thrown: time >= swapAt ? thrown : undefined, drop: at('drop'),
        start: at('start'), run: at('run'), fate, band: at('band'), clash: at('clash'), cut: latest(cuts, time), view: at('view'),
      }
    },
  }
}
