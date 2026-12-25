import type { ReleaseStep } from '../engine'
import { IN_WING, ON_PLATE, type Stance, STILL } from './skin-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

export type SkinPose = {
  panel: Stance & { /** Whether it is the good one that inspection turns down. */ scrapped: boolean }
  /** What is `aside` is out of sight at 1 and at -1. */
  plate: { aside: number }
  wing: { aside: number }
  crate: { aside: number }
  /** `on` is which of the two edges it measures. `raised` runs from touching the panel, 0, to clear of it, 1. */
  probe: { aside: number; raised: number; on: number }
  /** Marking blue where the panel meets each datum, from 0 to 1. */
  marks: { landing: number; front: number; side: number }
  /** How clearly the zones of the panel are drawn, and later the limits of both steps, and how strongly a miss is shown. */
  zones: number
  steps: number
  clash: number
  /** How far the screws are in, and how much of the yarn is on. */
  screws: number
  yarn: number
  /** How much wind there is, from 0 to 1, and how long it has blown, in seconds. */
  wind: number
  seconds: number
  cut: boolean
  view: number
  /** From as much of the bench as the panel takes, 0, to as much as the wing does, 1. */
  wide: number
  left: number
}

/** Which of the datums the panel meets with each letter. */
export type SkinScript = { steps: readonly ReleaseStep[]; letters: Readonly<Record<'landing' | 'front' | 'side', string>> }

/** How high the panel floats, how far off its two stops it starts, and how high its landing is in the crate. */
const [FLOATS, OFF, IN_CRATE] = [26, 12, 6] as const
/** How long the wind blows, and how far into that a miss is shown. */
export const [BLOWS, SHOWS] = [7, 0.3] as const

const TRACKS = {
  u: 0, v: 0, lift: ON_PLATE, panel: 0, pitch: 0, roll: 0, plate: 0, wing: 1, crate: -1, probe: 1, raised: 1, on: 0, landing: 0, front: 0, side: 0,
  zones: 0, steps: 0, clash: 0, screws: 0, yarn: 0, wind: 0, seconds: 0, view: 0, wide: 0,
}

/** Turns the engine's release steps for a panel of a wing into poses: it is measured, it goes into the wing, the wind blows, and then all of it is cut open. */
export function makeSkinFilm({ steps, letters }: SkinScript): Timeline<SkinPose> {
  const tracks = makeTracks(TRACKS)
  const { go, steady, jump } = tracks
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  // Up and back from its stops first, so that it can meet the datums one at a time.
  go('lift', 0, 0.6, ON_PLATE + FLOATS)
  go('u', 0.2, 0.5, OFF)
  go('v', 0.2, 0.5, OFF)
  let t = 0.6

  /** Down onto the plate, and then both edges against their zones. */
  const measure = (from: number) => {
    go('zones', from, 0.4, 1)
    jump('on', from, 0)
    go('probe', from, 0.8, 0)
    go('raised', from + 0.8, 0.45, 0)
    go('raised', from + 2.2, 0.4, 1)
    go('on', from + 2.6, 0.7, 1)
    go('raised', from + 3.3, 0.45, 0)
    go('raised', from + 4.7, 0.4, 1)
    return from + 5.1
  }

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const name = (['landing', 'front', 'side'] as const).find((n) => letters[n] === step.datum)
        if (!name) throw new Error(`Nothing on this panel is datum ${step.datum}`)
        go(({ landing: 'lift', front: 'u', side: 'v' } as const)[name], t + 0.2, 0.8, name === 'landing' ? ON_PLATE : 0)
        go(name, t + 0.95, 0.25, 1)
        go(name, t + 1.45, 0.3, 0)
        counts.push([t + 1, step.left])
        t += 1.75
        break
      }
      case 'measure':
        t = measure(t)
        break
      case 'mount':
        go('zones', t, 0.3, 0)
        go('probe', t, 0.8, 1)
        go('wide', t + 0.3, 1.5, 1)
        go('lift', t + 0.4, 1.1, IN_WING + 34)
        go('plate', t + 0.9, 0.9, -1)
        go('wing', t + 1.3, 1.3, 0)
        go('lift', t + 2.8, 1.1, IN_WING)
        go('screws', t + 3.9, 1.5, 1)
        go('yarn', t + 5.2, 0.7, 1)
        t += 6.1
        break
      case 'work':
        go('wind', t, 0.9, 1)
        steady('seconds', t, BLOWS, BLOWS)
        if (step.margin < -1e-6) go('clash', t + SHOWS * BLOWS, 0.3, 1)
        t += BLOWS
        break
      case 'step-each':
        // Whatever the wind did, it has done, and the clock of it runs on until it has stopped.
        steady('seconds', t, 0.6, BLOWS + 0.6)
        go('wind', t, 0.6, 0)
        cuts.push([t, true])
        go('view', t, 1.1, 1)
        go('wide', t, 1.1, 0)
        go('steps', t + 0.7, 0.4, 1)
        t += 4.8
        break
      case 'scrap': {
        cuts.push([t, false])
        go('view', t, 0.9, 0)
        go('steps', t, 0.3, 0)
        go('yarn', t, 0.4, 0)
        go('screws', t + 0.3, 0.8, 0)
        go('lift', t + 1.1, 0.9, IN_WING + 40)
        go('wing', t + 1.8, 1, 1)
        go('plate', t + 2, 1, 0)
        go('panel', t + 2, 0.9, 1)
        swapAt = t + 2.9
        jump('panel', swapAt, -1)
        jump('lift', swapAt, ON_PLATE + FLOATS)
        go('panel', swapAt, 0.9, 0)
        go('lift', swapAt + 0.9, 0.7, ON_PLATE)
        const measured = measure(swapAt + 1.6)
        go('zones', measured, 0.3, 0)
        go('probe', measured, 0.8, 1)
        go('lift', measured + 0.2, 0.7, ON_PLATE + 38)
        go('plate', measured + 0.7, 0.9, 1)
        go('crate', measured + 0.8, 0.9, 0)
        go('lift', measured + 1.8, 0.6, IN_CRATE)
        go('pitch', measured + 1.8, 0.6, 0.05)
        go('roll', measured + 1.8, 0.6, -0.04)
        t = measured + 3
        break
      }
      default:
        throw new Error(`A panel of a wing has no "${step.kind}"`)
    }
    stops.push({ at: t, label: step.kind === 'work' ? 'In the wind' : step.kind === 'mount' ? 'In the wing' : labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => tracks.at(track, time)
      const scrapped = time >= swapAt
      return {
        panel: { ...STILL, u: at('u'), v: at('v'), lift: at('lift'), pitch: at('pitch'), roll: at('roll'), aside: at('panel'), scrapped },
        plate: { aside: at('plate') }, wing: { aside: at('wing') }, crate: { aside: at('crate') },
        probe: { aside: at('probe'), raised: at('raised'), on: at('on') },
        marks: { landing: at('landing'), front: at('front'), side: at('side') },
        zones: at('zones'), steps: at('steps'), clash: scrapped ? 0 : at('clash'), screws: at('screws'), yarn: at('yarn'), wind: at('wind'), seconds: at('seconds'),
        cut: latest(cuts, time), view: at('view'), wide: at('wide'), left: latest(counts, time),
      }
    },
  }
}
