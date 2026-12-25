import type { ReleaseStep, Section } from '../engine'
import type { Fate, Kit } from '../parts/machines/kit'
import type { RotorMade, RotorPlan } from './rotor-shape'
import { sectionAt } from './shaft-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** How high the axis is in the two open bearings that the shaft is checked in, and in the box. */
export const STAND = 36
const BOX = 27

type Check = Extract<ReleaseStep, { kind: 'indicate' }>
/** What to call a check where one surface has more than one frame. */
const PART_OF: Record<Check['over'], (feature: string) => string> = {
  'any-one-section': (feature) => `Rings of ${feature.replaceAll('-', ' ')}`, 'whole-surface': (feature) => `All of ${feature.replaceAll('-', ' ')}`, itself: (feature) => `Shape of ${feature.replaceAll('-', ' ')}`,
}
export type RotorPose = {
  /** `height` is how high its axis is, and `turn` how far it has turned by itself, in radians. The machine turns it further. */
  rotor: { made: RotorMade; height: number; turn: number; aside: number; tip: number }
  stand: { aside: number }
  crate: { aside: number }
  machine: { aside: number }
  /** Marking blue where the journals meet the bearings, from 0 to 1. */
  mark: number
  /** `at` is where it stands along the shaft, as drawn. `raised` runs from touching it, 0, to clear of the whole shaft, 1. */
  probe: { aside: number; raised: number; at: number; check: Check | undefined }
  /** How clearly the space that each surface has is drawn, and how strongly a miss is shown, from 0 to 1. */
  band: number
  clash: number
  start: number
  run: number
  fate: Fate
  cut: boolean
  view: number
  /** From as much of the bench as the shaft takes, 0, to as much as the machine does, 1. */
  wide: number
  left: number
}

export type RotorScript = { steps: readonly ReleaseStep[]; made: RotorMade; plan: Pick<RotorPlan, 'surfaces'>; machine: Kit }

/** What one surface needs, and how far it moves: in all, and at any one ring. */
export type Moved = { feature: string; margin: number; movement: number; ring: number; limit: number }

/** How it goes, from what each surface needs. Where no ring moves too much by itself, whichever is more of it decides: the wobble, or the change in size along the surface. */
export function fateOf(needs: readonly Moved[], { runsIn = {} }: Pick<Kit, 'runsIn'>): Fate {
  const faults = needs.filter((n) => n.margin < -1e-6).map((n) => { const it = runsIn[n.feature]; return (n.ring <= n.limit + 1e-6 && n.movement >= 2 * n.ring - 1e-6 ? it?.uneven : undefined) ?? it?.fault ?? 'rubs' })
  return faults.length > 1 ? 'wrecks' : faults[0] ?? 'works'
}

/** The ring that moves the most, as a share of the way along. One surface can be off to both sides at its two ends, and then its middle hardly moves. */
function widest(sections: readonly Section[]): number {
  const off = (share: number) => Math.hypot(...sectionAt(sections, share).offset)
  return [0, 1].reduce((best, share) => (off(share) > off(best) + 1e-6 ? share : best), 0.5)
}

const ROUND = 2 * Math.PI
const TRACKS = { height: STAND + 24, turn: 0, aside: 0, tip: 0, stand: 0, crate: -1, machine: 1, mark: 0, probe: 1, raised: 1, at: 0, band: 0, clash: 0, start: 0, run: 0, view: 0, wide: 0 }
/** How long the machine runs, and how far into that whatever is wrong with the shaft shows. */
const [RUNS, SHOWS] = [7, 0.38] as const

/** Turns the engine's release steps for a shaft with several surfaces into poses: each surface is checked, then the machine runs with it, and then both are cut open. */
export function makeRotorFilm({ steps, made, machine, plan: { surfaces } }: RotorScript): Timeline<RotorPose> {
  const tracks = makeTracks(TRACKS)
  const { go, steady, jump } = tracks
  const { foot, waits } = machine.holds
  const last = steps.find((s) => s.kind === 'turn-each')
  if (last?.kind !== 'turn-each') throw new Error('Nothing says how the surfaces of this shaft did')
  const fate = fateOf(last.needs, machine)
  const checkedTwice = (step: ReleaseStep): step is Check => step.kind === 'indicate' && steps.filter((s) => s.kind === 'indicate' && s.feature === step.feature).length > 1
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  const checks: [number, Check | undefined][] = [[0, undefined]]
  let scrapped = made
  let swapAt = Infinity
  let turns = 0
  let probing = false
  let t = 0
  const spin = (from: number, seconds: number, times: number) => { turns += times; go('turn', from, seconds, turns * ROUND) }

  for (const step of steps) {
    switch (step.kind) {
      case 'seat':
        go('height', t + 0.3, 1, STAND)
        go('mark', t + 1.25, 0.25, 1)
        go('mark', t + 1.9, 0.3, 0)
        counts.push([t + 1.3, step.left])
        t += 2.6
        break
      case 'indicate': {
        const surface = surfaces.find((s) => s.feature === step.feature)
        if (!surface) throw new Error(`Nothing on this shaft is called ${step.feature ?? 'nothing'}`)
        // The point goes from one end of a surface to the other, with only its own width to spare.
        const on = (share: number) => surface.u[0] + (surface.u[1] - surface.u[0]) * (0.02 + 0.96 * share)
        const first = on(step.over !== 'any-one-section' ? 0 : widest(made[surface.feature] ?? []))
        // It is high above the shaft while it goes from one surface to the next.
        if (!probing) { jump('at', t, first); go('probe', t, 0.8, 0) } else go('at', t, 0.7, first)
        checks.push([t, step])
        probing = true
        go('raised', t + 0.8, 0.45, 0)
        if (step.over !== 'any-one-section') {
          // Runout is read for a whole turn at both ends, where it can be the most. The shape by itself is read along the surface, which stands still for that.
          const [ends, along] = step.over === 'whole-surface' ? [1, 2] : [0, 2.8]
          if (ends) spin(t + 1.3, ends, 1)
          go('at', t + 1.3 + ends, along, on(1))
          if (ends) { spin(t + 1.3 + ends, along, 2); spin(t + 1.3 + ends + along, ends, 1) }
          const over = t + 1.4 + 2 * ends + along
          go('raised', over, 0.45, 1)
          t = over + 0.55
        } else {
          spin(t + 1.3, 1.5, 1)
          go('raised', t + 2.9, 0.45, 1)
          t += 3.8
        }
        break
      }
      case 'work':
        go('probe', t, 0.8, 1)
        go('height', t + 0.5, 0.9, foot + waits)
        go('stand', t + 1.1, 0.9, -1)
        go('wide', t + 0.9, 1.3, 1)
        go('machine', t + 1.7, 1.4, 0)
        go('height', t + 3.4, 0.9, foot)
        go('start', t + 4.4, 2.3, 1)
        go('band', t + 6.7, 0.3, 1)
        steady('run', t + 6.9, RUNS, 1)
        if (step.margin < -1e-6) go('clash', t + 6.9 + SHOWS * RUNS, 0.3, 1)
        t += 6.9 + RUNS + 0.4
        break
      case 'turn-each':
        cuts.push([t, true])
        go('view', t, 1, 1)
        go('band', t, 0.4, 1)
        spin(t + 1.1, 4.4, 2)
        t += 5.7
        break
      case 'scrap': {
        if (!step.made) throw new Error('A shaft with several surfaces is scrapped as a whole')
        scrapped = Object.fromEntries(Object.entries(step.made).map(([feature, state]) => { if (state.kind !== 'turned') throw new Error('Only a shaft can be scrapped on this stage'); return [feature, state.sections] }))
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('band', t, 0.3, 0)
        go('start', t + 0.2, 1.2, 0)
        go('height', t + 1.5, 0.7, foot + waits)
        go('machine', t + 2.1, 1.1, 1)
        go('wide', t + 2.3, 1.2, 0)
        go('aside', t + 2.9, 0.8, 1)
        swapAt = t + 3.7
        jump('aside', swapAt, -1)
        jump('height', swapAt, STAND + 24)
        go('stand', swapAt - 0.4, 0.9, 0)
        go('aside', swapAt, 0.9, 0)
        go('height', t + 4.7, 0.7, STAND)
        spin(t + 5.5, 1.8, 1)
        go('height', t + 7.5, 0.6, STAND + 24)
        go('stand', t + 7.9, 0.9, 1)
        go('crate', t + 8, 0.9, 0)
        go('height', t + 9, 0.6, BOX)
        go('tip', t + 9, 0.6, 1)
        t += 10.2
        break
      }
      default:
        throw new Error(`A shaft with several surfaces has no "${step.kind}"`)
    }
    stops.push({ at: t, label: step.kind === 'work' ? `In the ${machine.name}` : checkedTwice(step) ? PART_OF[step.over](step.feature ?? '') : labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => tracks.at(track, time)
      const scrapping = time >= swapAt
      return {
        rotor: { made: scrapping ? scrapped : made, height: at('height'), turn: at('turn'), aside: at('aside'), tip: at('tip') },
        stand: { aside: at('stand') }, crate: { aside: at('crate') }, machine: { aside: at('machine') },
        mark: at('mark'), probe: { aside: at('probe'), raised: at('raised'), at: at('at'), check: latest(checks, time) },
        band: at('band'), clash: scrapping ? 0 : at('clash'), start: at('start'), run: at('run'), fate, wide: at('wide'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
