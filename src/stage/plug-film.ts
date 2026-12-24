import type { CylinderState, ReleaseStep, WorstEntry, WorstPlay } from '../engine'
import type { Fate, Kit } from '../parts/machines/kit'
import { howFarIn, PLUG_FLOAT, plugDrop, type PlugShape } from './plug-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

export type PlugPose = {
  /** The player's part. `lift` is how high its foot is, and `aside` how far it has slid off. */
  part: { state: CylinderState; lift: number; aside: number; tip: number }
  /** What it goes into: the size of its opening, and how high its underside is. */
  mate: { opening: number; lift: number; aside: number }
  /** How much of the part is in the opening, from 0 to 1, and how far it has turned to follow it, from 0 to 1. */
  within: number
  /** Between which shares of its length a pin is in the opening. */
  span: readonly [number, number]
  follow: number
  /** The way to one side that the loosest pair has slid, from -1 to 1. */
  slide: number
  crate: { aside: number }
  /** The machine that it belongs to: what happens before the part moves, what happens after, and how it turns out. */
  start: number
  run: number
  fate: Fate
  /** How clearly the room that the part needs is drawn, and how strongly whatever is missing is shown. From 0 to 1. */
  check: number
  clash: number
  cut: boolean
  view: number
  left: number
}

export type PlugScript = { steps: readonly ReleaseStep[]; shape: PlugShape; worst: WorstEntry | WorstPlay; machine?: Kit | undefined }

const TRACKS = { start: 0, run: 0, gap: 0, aside: 0, mate: -1, crate: -1, tip: 0, lift: 0, follow: 0, slide: 0, check: 0, clash: 0, view: 0 }

/** Turns the engine's release steps for one pin, rod or boss into poses. `gap` is how far the two are from being all the way together. */
export function makePlugFilm({ steps, shape, worst, machine }: PlugScript): Timeline<PlugPose> {
  const { body } = shape
  const { depth, low = 0 } = body.into
  const runs = machine?.runs
  const boss = body.form === 'boss'
  // A pin shorter than its bushing still has to go all the way down to the bench, and one with a head goes on until that rests on something.
  const { reach, foot, waits } = plugDrop(body)
  const far = reach + (runs ? waits : PLUG_FLOAT.release)
  const failed = steps.some((s) => 'margin' in s && s.margin < -1e-6)
  const fate: Fate = !failed ? 'works' : 'pins' in worst ? 'loose' : 'tight'
  const made: CylinderState = 'pins' in worst ? worst.pins[0] as CylinderState : worst.state
  const opening = 'holes' in worst ? worst.holes[0]?.size ?? shape.opening : worst.opening
  const scrap = steps.find((s) => s.kind === 'scrap')
  const [scrapped] = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders : []

  const { go, steady, jump, at: valueAt } = makeTracks({ ...TRACKS, gap: far })
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  go('mate', 0, 0.8, 0)
  let t = 0.9
  const gapAt = (within: number) => (within === 1 ? 0 : reach - within * Math.min(body.length, depth))

  const enter = (from: number, seconds: number, within: number) => {
    go('follow', from, 0.5, 1)
    go('gap', from + 0.3, seconds, gapAt(within))
  }

  for (const step of steps) {
    switch (step.kind) {
      case 'enter': {
        const jams = step.margin < -1e-6
        const within = jams ? Math.min(0.97, howFarIn(made, opening, boss)) : 1
        const drops = runs === 'entering'
        if (drops) {
          go('start', t, 0.7, 1)
          t += 0.4
        }
        // What nothing holds back falls, and is all the way down before anyone can look away.
        enter(t, drops ? 0.35 + 0.35 * within : jams ? 0.7 + within : 1.8, within)
        t += drops ? 0.75 + 0.35 * within : jams ? 1.1 + within : 2.2
        if (jams) {
          // It is pushed once more, and does not go.
          go('gap', t, 0.12, gapAt(within) + 2)
          go('gap', t + 0.12, 0.12, gapAt(within))
          go('clash', t, 0.4, 1)
        } else counts.push([t, boss ? 1 : 2])
        if (drops || (runs && jams)) {
          steady('run', t + 0.1, 2.4, 1)
          t += 1.4
        }
        go('check', t, 0.4, 1)
        t += 1.4
        break
      }
      case 'work':
        steady('run', t + 0.1, 5, 1)
        t += 5.4
        break
      case 'assemble':
        enter(t, 1.6, 1)
        counts.push([t + 1.9, boss ? 1 : 2])
        t += 2.4
        break
      case 'play':
        go('slide', t + 0.1, 0.5, 1)
        go('slide', t + 0.8, 0.7, -1)
        go('slide', t + 1.7, 0.7, 1)
        if (step.margin < -1e-6) go('clash', t + 2.4, 0.4, 1)
        t += 3
        break
      case 'enter-section':
      case 'play-section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2.2
        break
      case 'scrap':
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('check', t, 0.4, 0)
        go('slide', t, 0.4, 0)
        go('gap', t + 0.4, 1.15, far)
        go('follow', t + 0.4, 1.15, 0)
        go('aside', t + 1.6, 0.8, 1)
        swapAt = t + 2.4
        jump('aside', swapAt, -1)
        go('aside', swapAt, 0.9, 0)
        enter(t + 3.3, 1.5, 1)
        go('gap', t + 5.4, 1.15, far)
        go('follow', t + 5.4, 1.15, 0)
        go('mate', t + 6.6, 0.8, 1)
        // The plate stood on the bench, so it has to be lifted before the box can come in under it.
        if (boss) go('lift', t + 6.6, 0.6, 40)
        go('crate', t + 7.2, 0.9, 0)
        t += 8.2
        go('gap', t, 0.8, boss ? far : -foot)
        go('lift', t, 0.8, PLUG_FLOAT.crate)
        go('tip', t, 0.8, 1)
        t += 1.4
        break
      default:
        throw new Error(`A pin or a boss has no "${step.kind}"`)
    }
    stops.push({ at: t, label: step.kind === 'assemble' ? 'Put it in' : labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const scrapping = time >= swapAt
      const [gap, start, run] = [at('gap'), at('start'), at('run')]
      const share = (z: number) => Math.min(1, Math.max(0, (z - foot - gap) / body.length))
      return {
        part: { state: shape.across(scrapping && scrapped ? scrapped : made), lift: at('lift') + (boss ? 0 : foot + gap), aside: at('aside'), tip: at('tip') },
        mate: { opening, lift: boss ? body.thickness + gap : 0, aside: at('mate') },
        within: Math.min(1, Math.max(0, (reach - gap) / Math.min(body.length, depth))), follow: at('follow'),
        span: [share(low), share(low + depth)], slide: at('slide') + (machine?.moves({ start, run, fate }).slide ?? 0), crate: { aside: at('crate') }, start, run, fate,
        check: at('check'), clash: scrapping ? 0 : at('clash'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
