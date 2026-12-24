import type { ReleaseStep, WorstWall } from '../engine'
import type { Fate, Kit } from '../parts/machines/kit'
import { type Drilled, offOf, type RailShape } from './rail-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** What finds each datum on the bench: two V-blocks the axis, a stop the end, and a bar the feet. */
export type RailSeat = 'axis' | 'end' | 'feet'
/** How high the feet are on that bar, and how far the rail has rolled over before the bar comes up under them. */
export const BAR = 14
export const ROLLED = 0.3

export type RailPose = {
  /** `foot` is how high its feet are, `slide` how far it is along its axis from where it belongs, and `roll` how far it has turned about that. */
  rail: { bore: Drilled; foot: number; slide: number; roll: number; aside: number; tip: number }
  fixture: { aside: number }
  machine: { aside: number }
  crate: { aside: number }
  /** Marking blue where the rail touches what finds each datum. */
  marks: Record<RailSeat, number>
  /** How clearly the zone of the bore is drawn, and how strongly whatever is missing is shown. From 0 to 1. */
  zone: number
  clash: number
  /** What the machine does before it runs, and while it does. */
  start: number
  run: number
  fate: Fate
  cut: boolean
  /** From the usual view, 0, to looking straight at the cut, 1. */
  view: number
  /** From as much of the bench as the rail takes, 0, to as much as the machine does, 1. */
  wide: number
  left: number
}

export type RailScript = { steps: readonly ReleaseStep[]; shape: RailShape; worst: WorstWall; seats: Readonly<Record<string, RailSeat>>; machine: Kit }

const TRACKS = { foot: BAR + 44, slide: 16, roll: ROLLED, aside: 0, tip: 0, fixture: 0, machine: 1, crate: -1, axis: 0, end: 0, feet: 0, zone: 0, clash: 0, start: 0, run: 0, view: 0, wide: 0 }

/** Turns the engine's release steps for a rail into poses: checked on its datums, then on the machine, and then cut open. */
export function makeRailFilm({ steps, shape, worst, seats, machine }: RailScript): Timeline<RailPose> {
  const { go, steady, jump, at: valueAt } = makeTracks(TRACKS)
  const { foot: deck, waits } = machine.holds
  const fate: Fate = worst.margin < -1e-6 ? 'leaks' : 'works'
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  const drawn = (state: WorstWall['state']) => shape.drilled(state.size, offOf(state))
  let scrapped = worst.state
  let swapAt = Infinity
  let t = 0.2

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const seat = seats[step.datum]
        if (!seat) throw new Error(`Nothing on this bench finds datum ${step.datum}`)
        if (seat === 'axis') go('foot', t, 1.1, BAR)
        else go(seat === 'end' ? 'slide' : 'roll', t, 0.8, 0)
        const seated = t + (seat === 'axis' ? 1 : 0.7)
        go(seat, seated, 0.3, 1)
        counts.push([seated + 0.1, step.left])
        t = seated + 1
        break
      }
      case 'wall':
        for (const seat of ['axis', 'end', 'feet'] as const) go(seat, t, 0.3, 0)
        go('zone', t + 0.2, 0.4, 1)
        t += 2.6
        break
      case 'work':
        // Up out of the V-blocks, and down on the engine that comes in under it.
        go('zone', t, 0.3, 0)
        go('foot', t + 0.2, 0.9, deck + waits)
        go('wide', t + 0.3, 1.3, 1)
        go('fixture', t + 0.8, 0.9, -1)
        go('machine', t + 1.3, 1.1, 0)
        go('foot', t + 2.4, 0.8, deck)
        go('start', t + 3.2, 2.2, 1)
        steady('run', t + 5.2, 6.4, 1)
        t += 12
        break
      case 'wall-section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        if (step.margin < -1e-6) go('clash', t + 0.6, 0.4, 1)
        t += 2.4
        break
      case 'scrap': {
        if (step.state.kind !== 'cylinders' || !step.state.cylinders[0]) throw new Error('Only a rail can be scrapped on this stage')
        scrapped = step.state.cylinders[0]
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('start', t + 0.3, 1, 0)
        go('foot', t + 1.3, 0.6, deck + waits)
        go('machine', t + 1.8, 1, 1)
        go('wide', t + 1.8, 1.2, 0)
        go('aside', t + 2.5, 0.8, 1)
        swapAt = t + 3.3
        jump('aside', swapAt, -1)
        jump('foot', swapAt, BAR)
        // The next one is already on its datums, where it turns out to be off by more than it may.
        go('fixture', swapAt, 0.9, 0)
        go('aside', swapAt, 0.9, 0)
        go('zone', t + 4.3, 0.4, 1)
        go('zone', t + 6.6, 0.3, 0)
        go('foot', t + 6.7, 0.6, 50)
        go('fixture', t + 7.1, 0.9, 1)
        go('crate', t + 7.8, 0.9, 0)
        go('foot', t + 8.7, 0.8, 11)
        go('tip', t + 8.7, 0.8, 1)
        t += 10
        break
      }
      default:
        throw new Error(`A rail has no "${step.kind}"`)
    }
    stops.push({ at: t, label: step.kind === 'wall' ? 'Inspect it' : step.kind === 'work' ? 'On the engine' : labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const scrapping = time >= swapAt
      return {
        rail: { bore: drawn(scrapping ? scrapped : worst.state), foot: at('foot'), slide: at('slide'), roll: at('roll'), aside: at('aside'), tip: at('tip') },
        fixture: { aside: at('fixture') }, machine: { aside: at('machine') }, crate: { aside: at('crate') },
        marks: { axis: at('axis'), end: at('end'), feet: at('feet') },
        zone: at('zone'), clash: scrapping ? 0 : at('clash'), start: at('start'), run: at('run'), fate, wide: at('wide'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
