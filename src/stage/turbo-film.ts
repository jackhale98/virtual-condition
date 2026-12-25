import type { CylinderState, FeatureState, Made, PutOn, ReleaseStep, Vec2, WorstGap } from '../engine'
import type { Fate } from '../parts/machines/kit'
import type { Shown, TurboFit } from '../parts/turbo'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** One of the player's parts as it was made, by itself, in mm. */
export type OnePart = { part: 'rotor'; size: number; offset: Vec2 } | { part: 'housing' | 'cover'; made: Shown }
/** All three put together. What is off is in mm, toward the viewer and up from the axis of the housing. */
export type PutTogether = { wheel: { size: number; offset: Vec2 }; housing: Shown; cover: Shown; at: { rotor: Vec2; cover: Vec2 } }

export type TurboPose = {
  /** How far the turbine with the shaft, the wheel with its nut, and the cover still are from their places, in mm on the stage. */
  hot: number
  cold: number
  cover: number
  /** A slow turn of the rotor besides what the machine does, as a share of one. */
  slow: number
  machine: { aside: number }
  crate: { aside: number }
  thrown: OnePart | undefined
  drop: number
  start: number
  run: number
  fate: Fate
  cut: 'whole' | 'open' | 'section'
  view: number
  /** Whether the room that the tips of the blades have is shown, and how strongly what is wrong with it. */
  band: number
  clash: number
}

/** The parts start this far out along the axis. */
const FAR = 230

export type TurboScript = { steps: readonly ReleaseStep[]; worst: WorstGap; thrown: OnePart | undefined }

/** Turns the engine's release steps for a turbocharger into poses. */
export function makeTurboFilm({ steps, worst, thrown }: TurboScript): Timeline<TurboPose> {
  const fate: Fate = worst.margin > -1e-6 ? 'works' : worst.why
  const { go, steady, at: valueAt } = makeTracks({ hot: -FAR, cold: FAR, cover: FAR, slow: 0, machine: 0, crate: -1, drop: 60, start: 0, run: 0, view: 0, band: 0, clash: 0 })
  const stops: Stop[] = []
  const cuts: [number, TurboPose['cut']][] = [[0, 'whole']]
  let swapAt = Infinity
  let t = 0.3

  for (const step of steps) {
    switch (step.kind) {
      case 'nest':
        go('hot', t, 1.2, 0)
        go('cold', t + 1.2, 1, 0)
        go('cover', t + 2.2, 1.1, 0)
        steady('start', t + 3.3, 1.6, 1)
        t += 5.2
        break
      case 'spin-up':
        // The housings are opened, so that both wheels can be seen while they turn.
        cuts.push([t, 'open'])
        go('view', t, 0.9, 0.4)
        steady('run', t + 0.5, 6, 1)
        t += 6.7
        break
      case 'spin-up-section':
        cuts.push([t, 'section'])
        go('view', t, 1, 1)
        go('band', t + 0.8, 0.4, 1)
        go('slow', t + 1.1, 2.4, 1)
        if (fate !== 'works') go('clash', t + 1.1, 0.4, 1)
        t += 3.9
        break
      case 'scrap':
        cuts.push([t, 'whole'])
        go('band', t, 0.2, 0)
        go('view', t, 0.8, 0)
        go('machine', t + 0.5, 0.9, 1)
        swapAt = t + 1.4
        go('crate', swapAt, 0.9, 0)
        go('drop', swapAt + 0.9, 0.7, 0)
        t += 4
        break
      default:
        throw new Error(`A turbocharger has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: Parameters<typeof valueAt>[0]) => valueAt(track, time)
      return {
        hot: at('hot'), cold: at('cold'), cover: at('cover'), slow: at('slow'), machine: { aside: at('machine') }, crate: { aside: at('crate') },
        thrown: time >= swapAt ? thrown : undefined, drop: at('drop'), start: at('start'), run: at('run'), fate, cut: latest(cuts, time), view: at('view'), band: at('band'), clash: at('clash'),
      }
    },
  }
}

const plus = ([a, b]: Vec2, [c, d]: Vec2): Vec2 => [a + c, b + d]
const minus = ([a, b]: Vec2, [c, d]: Vec2): Vec2 => [a - c, b - d]
type Around = Pick<TurboFit, 'bore' | 'spigot' | 'register' | 'throat'>

/** How one of the housings was made, turned about its axis by `turn`. It is drawn with straight axes, as they are at one `end`. */
export function shownOf(made: Made, own: string, turn: (v: Vec2) => Vec2 = (v) => v, end: 0 | 1 = 0): Shown {
  const state = made[own]
  if (state?.kind !== 'cylinders' || !state.cylinders[0]) throw new Error(`Nobody said how "${own}" was made`)
  const one = ({ size, ends }: CylinderState) => ({ size, off: turn(ends[end]) })
  return { [own]: one(state.cylinders[0]), ...Object.fromEntries(Object.entries(state.others ?? {}).map(([id, other]) => [id, one(other)])) }
}

/** The three as the engine put them together, turned so that the cover is off straight down. Then the gap is narrowest at the top. */
export function putTogether({ links, play, wheel }: Pick<WorstGap, 'links' | 'play' | 'wheel'>, { bore, spigot, register, throat }: Around): PutTogether {
  const [first, last] = [links[0], links.at(-1)] as [PutOn, PutOn]
  const [x, y] = minus(links.reduce<Vec2>((at, l) => plus(at, plus(l.shift, l.carries)), [0, 0]), play)
  const long = Math.hypot(x, y)
  const [dx, dy]: Vec2 = long > 1e-9 ? [x / long, y / long] : [0, -1]
  const turn = ([a, b]: Vec2): Vec2 => [b * dx - a * dy, -(a * dx + b * dy)]
  const housing = { [bore.id]: { size: first.size, off: [0, 0] as Vec2 }, ...shownOf(first.made, spigot.id, turn) }
  const cover = { [register.id]: { size: last.size }, ...shownOf(last.made, throat.id, turn) }
  return {
    wheel: { size: wheel.size, offset: [0, Math.hypot(...wheel.offset)] }, housing, cover,
    at: { rotor: plus(housing[bore.id]?.off ?? [0, 0], turn(play)), cover: plus(housing[spigot.id]?.off ?? [0, 0], turn(last.shift)) },
  }
}

/** Which of the player's parts this is, and how it was made. `by` is the other surface that the player's is measured from, if it is from one. */
export function onePart({ wheel, spigot, throat }: Pick<TurboFit, 'wheel' | 'spigot' | 'throat'>, feature: string, state: FeatureState, by?: string): OnePart {
  if (feature === spigot.id || feature === throat.id) {
    if (state.kind !== 'cylinders') throw new Error(`"${feature}" is not round`)
    const [[own], datum] = [state.cylinders, by === undefined ? undefined : state.others?.[by]]
    const [first, second] = ([0, 1] as const).map((k) => minus(own?.ends[k] ?? [0, 0], datum?.ends[k] ?? [0, 0])) as [Vec2, Vec2]
    // The end that is further off is what it was rejected for. That points up, where it can be seen.
    const end = Math.hypot(...second) > Math.hypot(...first) ? 1 : 0
    const [x, y] = end ? second : first
    const [long, back] = [Math.hypot(x, y) || 1, Math.hypot(x, y) > 1e-9]
    return { part: feature === spigot.id ? 'housing' : 'cover', made: shownOf({ [feature]: state }, feature, (v) => (back ? [(v[0] * y - v[1] * x) / long, (v[0] * x + v[1] * y) / long] : v), end) }
  }
  const sections = state.kind === 'turned' && feature === wheel.id ? state.sections : []
  const worst = sections.reduce<(typeof sections)[number] | undefined>((a, b) => (a && Math.hypot(...a.offset) >= Math.hypot(...b.offset) ? a : b), undefined)
  if (!worst) throw new Error(`Nobody said how "${feature}" was made`)
  return { part: 'rotor', size: worst.size, offset: [0, Math.hypot(...worst.offset)] }
}
