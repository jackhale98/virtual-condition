import { type CylinderState, lineUp, type ReleaseStep, type Vec2, type WorstPair } from '../engine'
import { exaggerate, move, type ShownCylinder } from './exaggerate'

/** Heights on the stage in mm, measured from the bench mat. */
export const HEIGHTS = { base: 16, pin: 26, pinTop: 42, cover: 14, float: 58, crate: 4 } as const

/** `aside` is how far a thing has slid off to the right, or to the left when negative. 1 is out of sight. */
export type Pose = {
  cover: { holes: ShownCylinder[]; lift: number; aside: number; shift: Vec2; turn: number; tip: number }
  base: { pins: ShownCylinder[]; aside: number }
  gauge: { radius: number; rise: number; aside: number }
  crate: { aside: number }
  /** Marking blue where the cover meets the flat face, from 0 to 1. */
  mark: number
  /** Whether the parts are cut open. */
  cut: boolean
  /** From the usual view, 0, to looking straight at the cut, 1. */
  view: number
  /** How strongly the overlap is shown, from 0 to 1. */
  clash: number
  /** Movements still free, out of six. */
  left: number
}

export type Stop = { at: number; label: string; step: ReleaseStep }
export type Timeline = { duration: number; stops: Stop[]; poseAt: (t: number) => Pose }

const TRACKS = { lift: HEIGHTS.float, coverAside: 0, baseAside: 0, gaugeAside: -1, crateAside: -1, rise: 0, align: 0, tip: 0, mark: 0, view: 0, clash: 0 }
type Track = keyof typeof TRACKS

const ease = (u: number) => u * u * (3 - 2 * u)

/** Keeps a list of (time, value) keys for each thing that moves, and eases between them. */
function makeTracks() {
  const keys = Object.fromEntries(Object.entries(TRACKS).map(([k, v]) => [k, [[0, v]]])) as Record<Track, [number, number][]>
  const last = (track: Track) => keys[track].at(-1)?.[1] ?? 0
  return {
    go(track: Track, from: number, seconds: number, to: number) {
      keys[track].push([from, last(track)], [from + seconds, to])
    },
    jump(track: Track, at: number, to: number) {
      keys[track].push([at, last(track)], [at, to])
    },
    at(track: Track, t: number): number {
      const list = keys[track]
      const next = list.findIndex(([time]) => time > t)
      if (next < 0) return last(track)
      const [[t0, v0], [t1, v1]] = [list[next - 1] ?? [0, 0], list[next] ?? [0, 0]]
      return v0 === v1 ? v0 : v0 + (v1 - v0) * ease((t - t0) / (t1 - t0))
    },
  }
}

const LABELS: Record<ReleaseStep['kind'], (step: ReleaseStep) => string> = {
  seat: (s) => (s.kind === 'seat' ? `Seat on ${s.datum}` : ''),
  gauge: () => 'Gauge it',
  assemble: () => 'Drop it on',
  clash: () => 'Drop it on',
  section: () => 'Cut through',
  scrap: () => 'Scrap bin',
}

export type Script = { steps: ReleaseStep[]; worst: WorstPair; centers: readonly Vec2[]; factor: number; reference: number }

/** Turns the engine's release steps into poses. Nothing here is specific to one puzzle. */
export function makeTimeline({ steps, worst, centers, factor, reference }: Script): Timeline {
  const show = exaggerate(factor, reference)
  const draw = (states: readonly CylinderState[]) => states.map((s, i) => show.cylinder(centers[i] as Vec2, s))
  const pins = draw(worst.pins)
  const tracks = makeTracks()
  const { go, jump } = tracks
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let gauge = 0
  let swapAt = Infinity
  let scrapped: CylinderState[] = []
  let t = 0

  for (const step of steps) {
    switch (step.kind) {
      case 'seat':
        go('baseAside', t + 0.2, 0.9, 1)
        go('gaugeAside', t + 0.3, 0.9, 0)
        go('lift', t + 1.1, 1.1, HEIGHTS.base)
        go('mark', t + 2.15, 0.3, 1)
        counts.push([t + 2.2, step.left])
        t += 3
        break
      case 'gauge':
        gauge = show.radius(step.diameter)
        go('rise', t + 0.1, 0.9, 1)
        counts.push([t + 1, step.left])
        t += 1.8
        break
      case 'assemble':
      case 'clash': {
        const jams = step.kind === 'clash'
        go('rise', t, 0.5, 0)
        go('mark', t + 0.4, 0.3, 0)
        go('lift', t + 0.5, 0.8, HEIGHTS.float)
        go('gaugeAside', t + 1.2, 0.9, -1)
        go('baseAside', t + 1.2, 0.9, 0)
        go('align', t + 1.2, 0.9, 1)
        go('lift', t + 2.2, jams ? 0.6 : 1, jams ? HEIGHTS.pinTop : HEIGHTS.base)
        if (jams) {
          go('lift', t + 2.8, 0.14, HEIGHTS.pinTop + 2.5)
          go('lift', t + 2.94, 0.14, HEIGHTS.pinTop)
          go('clash', t + 2.9, 0.4, 1)
        } else counts.push([t + 2.8, 0])
        t += 3.9
        break
      }
      case 'section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2
        break
      case 'scrap':
        if (step.state.kind !== 'cylinders') throw new Error('Only a cover with holes can be scrapped on this stage')
        scrapped = move(centers, step.state.cylinders, lineUp(centers, step.state.cylinders, worst.pins))
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('lift', t + 0.6, 0.6, HEIGHTS.float)
        go('coverAside', t + 1.2, 0.8, 1)
        swapAt = t + 2
        jump('coverAside', swapAt, -1)
        go('coverAside', swapAt, 0.9, 0)
        go('lift', t + 2.9, 0.9, HEIGHTS.base)
        go('lift', t + 4.5, 0.6, HEIGHTS.float)
        go('baseAside', t + 5.1, 0.9, 1)
        go('crateAside', t + 5.1, 0.9, 0)
        go('lift', t + 6, 0.6, HEIGHTS.crate)
        go('tip', t + 6, 0.6, 1)
        t += 7.4
        break
    }
    stops.push({ at: t, label: LABELS[step.kind](step), step })
  }

  const latest = <T>(list: [number, T][], time: number): T => {
    // A change at the very moment a step ends belongs to the next step.
    const found = list.filter(([at]) => at < time).at(-1) ?? list[0]
    if (!found) throw new Error('The timeline has no start')
    return found[1]
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: Track) => tracks.at(track, time)
      const scrapping = time >= swapAt
      const align = at('align')
      const { x, y, rotation } = worst.movement
      const by = { x: x * align, y: y * align, rotation: rotation * align }
      return {
        cover: {
          holes: scrapping ? draw(scrapped) : draw(move(centers, worst.holes, by)),
          lift: at('lift'), aside: at('coverAside'), tip: at('tip'),
          shift: scrapping ? [0, 0] : [show.length(by.x), show.length(by.y)],
          turn: scrapping ? 0 : show.length(by.rotation),
        },
        base: { pins, aside: at('baseAside') },
        gauge: { radius: gauge, rise: at('rise'), aside: at('gaugeAside') },
        crate: { aside: at('crateAside') },
        mark: at('mark'), view: at('view'), clash: at('clash'),
        cut: latest(cuts, time), left: latest(counts, time),
      }
    },
  }
}
