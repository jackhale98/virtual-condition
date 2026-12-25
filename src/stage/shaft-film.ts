import type { ReleaseStep, Section, WorstFim } from '../engine'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** Heights on the stage in mm, measured from the bench mat. The axis is where the bearings hold it. */
export const SHAFT_HEIGHTS = { axis: 36, float: 24, crate: -15 } as const

export type ShaftPose = {
  /** The surface between the journals. `lift` is how far the shaft is above its bearings, and `turn` is in radians. */
  shaft: { sections: readonly Section[]; lift: number; turn: number; aside: number; tip: number }
  base: { aside: number }
  crate: { aside: number }
  /** Marking blue where the journals meet the bearings, from 0 to 1. */
  mark: number
  /** `at` is a share of the way along the surface. `raised` runs from touching it, 0, to clear of it, 1. */
  probe: { aside: number; raised: number; at: number; check: Extract<ReleaseStep, { kind: 'indicate' }> | undefined }
  /** The blade or the seal. */
  touch: { aside: number; raised: number }
  /** How clearly the space the surface must stay in is drawn, and how strongly a miss is shown, from 0 to 1. */
  band: number
  clash: number
  cut: boolean
  view: number
  left: number
}

export type ShaftScript = { steps: readonly ReleaseStep[]; worst: WorstFim }

const ROUND = 2 * Math.PI
const TRACKS = { lift: SHAFT_HEIGHTS.float, turn: 0, shaftAside: 0, baseAside: 0, crateAside: -1, tip: 0, mark: 0, probeAside: 1, raised: 1, at: 0, touchAside: -1, touchRaised: 1, band: 0, clash: 0, view: 0 }

/** Turns the engine's release steps for a surface that turns into poses. Every step leaves the shaft a whole number of turns round. */
export function makeShaftFilm({ steps, worst }: ShaftScript): Timeline<ShaftPose> {
  const tracks = makeTracks(TRACKS)
  const { go, jump } = tracks
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  const checks: [number, ShaftPose['probe']['check']][] = [[0, undefined]]
  let scrapped: readonly Section[] = worst.sections
  let swapAt = Infinity
  let turns = 0
  let probing = false
  let t = 0
  const spin = (from: number, seconds: number, times: number) => {
    turns += times
    go('turn', from, seconds, turns * ROUND)
  }

  for (const step of steps) {
    switch (step.kind) {
      case 'seat':
        go('lift', t + 0.3, 1, 0)
        go('mark', t + 1.25, 0.25, 1)
        go('mark', t + 1.9, 0.3, 0)
        counts.push([t + 1.3, step.left])
        t += 2.6
        break
      case 'indicate': {
        checks.push([t, step])
        // It comes from the side the first time. After that it only has to go back to where it starts.
        if (!probing) go('probeAside', t, 0.8, 0)
        else go('at', t + 0.2, 0.6, 0)
        probing = true
        go('raised', t + 0.8, 0.3, 0)
        if (step.over !== 'any-one-section') {
          go('at', t + 1.2, 3, 1)
          // The shape by itself is read along the surface, which stands still for that.
          if (step.over === 'whole-surface') spin(t + 1.2, 3, 3)
          go('raised', t + 4.3, 0.3, 1)
          t += 4.7
        } else {
          spin(t + 1.1, 1.4, 1)
          go('raised', t + 2.5, 0.25, 1)
          go('at', t + 2.7, 0.7, 1)
          go('raised', t + 3.4, 0.25, 0)
          spin(t + 3.6, 1.4, 1)
          go('raised', t + 5, 0.25, 1)
          t += 5.3
        }
        break
      }
      case 'turn':
        go('probeAside', t, 0.8, 1)
        go('touchAside', t + 0.2, 0.9, 0)
        go('touchRaised', t + 1.1, 0.5, 0)
        go('band', t + 1.5, 0.4, 1)
        // The judge's own limit. The smallest miss there can be is 0.0005, and it must still show red.
        if (step.margin < -1e-6) go('clash', t + 1.8, 0.4, 1)
        spin(t + 1.8, 3.2, 2)
        t += 5.4
        break
      case 'turn-section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2.2
        break
      case 'scrap':
        if (step.state.kind !== 'turned') throw new Error('Only a shaft can be scrapped on this stage')
        scrapped = step.state.sections
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('band', t, 0.4, 0)
        go('touchRaised', t + 0.5, 0.5, 1)
        go('lift', t + 0.8, 0.6, SHAFT_HEIGHTS.float)
        go('shaftAside', t + 1.4, 0.8, 1)
        swapAt = t + 2.2
        jump('shaftAside', swapAt, -1)
        go('shaftAside', swapAt, 0.9, 0)
        go('lift', t + 3.1, 0.7, 0)
        go('touchRaised', t + 3.7, 0.5, 0)
        go('band', t + 4, 0.4, 1)
        spin(t + 4.3, 1.8, 1)
        go('band', t + 6.2, 0.2, 0)
        go('touchRaised', t + 6.2, 0.4, 1)
        go('lift', t + 6.5, 0.6, SHAFT_HEIGHTS.float)
        go('touchAside', t + 6.6, 0.9, -1)
        go('baseAside', t + 7.1, 0.9, 1)
        go('crateAside', t + 7.1, 0.9, 0)
        go('lift', t + 8, 0.6, SHAFT_HEIGHTS.crate)
        go('tip', t + 8, 0.6, 1)
        t += 9.2
        break
      default:
        throw new Error(`A shaft in two bearings has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => tracks.at(track, time)
      const scrapping = time >= swapAt
      return {
        shaft: { sections: scrapping ? scrapped : worst.sections, lift: at('lift'), turn: at('turn'), aside: at('shaftAside'), tip: at('tip') },
        base: { aside: at('baseAside') }, crate: { aside: at('crateAside') },
        mark: at('mark'),
        probe: { aside: at('probeAside'), raised: at('raised'), at: at('at'), check: latest(checks, time) },
        touch: { aside: at('touchAside'), raised: at('touchRaised') },
        band: at('band'), clash: scrapping ? 0 : at('clash'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
