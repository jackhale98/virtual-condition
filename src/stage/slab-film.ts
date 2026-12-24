import type { ReleaseStep, SlabState, WorstSlab, WorstThickness } from '../engine'
import type { Fate, Kit } from '../parts/machines/kit'
import { SLAB, slabFloor, type SlabShape, slabWaits, turnsOver } from './slab-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

export type SlabPose = {
  /** `lift` is how high the part is above where it stands, and `flip` how far it has turned over, from 0 to 1. */
  part: { state: SlabState; lift: number; aside: number; tip: number; flip: number }
  /** The housing, and how far it is from touching. Or the surface plate, which stays down. */
  mate: { lift: number; aside: number }
  /** `at` runs from the left side, -1, to the right side, 1. `raised` runs from touching, 0, to clear of the part, 1. */
  probe: { aside: number; raised: number; at: number }
  crate: { aside: number }
  /** Marking blue where the part meets the surface plate, how clearly the room it has is drawn, and how strongly a miss is shown. From 0 to 1. */
  mark: number
  band: number
  clash: number
  /** How far it has turned under the indicator, in radians. */
  turn: number
  /** The machine that it belongs to: how far that is around the part, how far it has run, and how it turns out. */
  start: number
  run: number
  fate: Fate
  cut: boolean
  view: number
  left: number
}

export type SlabScript = { steps: readonly ReleaseStep[]; shape: SlabShape; worst: WorstSlab | WorstThickness; machine?: Kit | undefined }

const TRACKS = { lift: 0, aside: 0, tip: 0, flip: 0, mate: 0, mateAside: 0, crateAside: -1, probeAside: 1, raised: 1, at: -1, turn: 0, start: 0, run: 0, mark: 0, band: 0, clash: 0, view: 0 }

/** Turns the engine's release steps for one cover or spacer into poses. */
export function makeSlabFilm({ steps, shape: { body }, worst, machine }: SlabScript): Timeline<SlabPose> {
  const spacer = body.form === 'spacer'
  const waits = slabWaits(body)
  const over = turnsOver(body)
  /** How high it has to be to turn over without touching what is under it. */
  const turning = Math.hypot(body.thickness, body.pieces?.size[1] ?? 2 * body.radius) / 2 - body.thickness / 2 + 4
  const failed = worst.margin < -1e-6
  const fate: Fate = !failed ? 'works' : 'limit' in worst ? (spacer ? 'shakes' : 'leaks') : worst.thick > worst.to ? 'tight' : 'loose'
  const { go, steady, jump, at: valueAt } = makeTracks({ ...TRACKS, lift: waits, mate: spacer ? 0 : SLAB.above })
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let scrapped: SlabState = worst.state
  let swapAt = Infinity
  let t = 0

  for (const step of steps) {
    switch (step.kind) {
      case 'seat':
        if (over) {
          // Up out of the way, over, and down with its face on whatever is under it.
          go('lift', t + 0.2, 0.9, Math.max(waits, turning))
          go('flip', t + 0.6, 1.3, 1)
          go('lift', t + 1.9, 1.1, 0)
          counts.push([t + 2.7, step.left])
          t += 3.4
          break
        }
        go(spacer ? 'lift' : 'mate', t + 0.3, spacer ? 0.9 : 1.4, 0)
        if (spacer && !machine) {
          go('mark', t + 1.15, 0.25, 1)
          go('mark', t + 1.8, 0.3, 0)
        }
        counts.push([t + (spacer ? 1.2 : 1.7), step.left])
        t += 2.5
        break
      case 'gap':
        go('band', t + 0.1, 0.4, 1)
        if (step.margin < -1e-6) go('clash', t + 0.5, 0.4, 1)
        t += 1.8
        break
      case 'work':
      case 'close':
        // What does not go around the part cannot run either.
        go('start', t, fate === 'tight' ? 2.4 : over ? 1.8 : 1.1, 1)
        if (over) t += 0.8
        if (fate === 'tight') t += 2
        else {
          steady('run', t + 1.2, 6, 1)
          t += 7.4
        }
        if (step.kind === 'work') break
        go('band', t, 0.4, 1)
        if (step.margin < -1e-6) go('clash', t + 0.2, 0.4, 1)
        t += 1
        break
      case 'sweep':
        go('probeAside', t, 0.9, 0)
        go('raised', t + 0.9, 0.35, 0)
        // Where something holds the part by its middle, the part turns and the indicator stays.
        if (machine) steady('turn', t + 1.4, 3, 2 * Math.PI)
        else go('at', t + 1.4, 2.4, 1)
        go('band', t + 3.9, 0.4, 1)
        if (step.margin < -1e-6) go('clash', t + 4.1, 0.4, 1)
        t += 5
        break
      case 'gap-section':
      case 'sweep-section':
      case 'close-section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2.2
        break
      case 'scrap': {
        if (step.state.kind !== 'slab') throw new Error('Only a cover or a spacer can be scrapped on this stage')
        scrapped = step.state
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('band', t, 0.4, 0)
        if (over) {
          go('start', t + 0.4, 0.9, 0)
          go('lift', t + 1.4, 0.6, waits + 10)
          go('aside', t + 2, 0.8, 1)
          swapAt = t + 2.8
          jump('aside', swapAt, -1)
          go('aside', swapAt, 0.9, 0)
          go('lift', t + 3.7, 0.7, 0)
          go('lift', t + 5.6, 0.7, waits + 10)
          go('mateAside', t + 6.2, 0.9, 1)
          go('crateAside', t + 7, 0.9, 0)
          go('lift', t + 8, 0.9, SLAB.crate - slabFloor(body))
          go('tip', t + 8.2, 0.7, 1)
          t += 9.4
          break
        }
        // Whatever stands over the part makes way first.
        if (spacer) go('raised', t + 0.4, 0.5, 1)
        else go('mate', t + 0.4, 0.9, SLAB.above)
        const up = waits
        // All the way off, so that the next part can come in over where it was.
        if (machine) {
          go('start', t, 0.8, -4)
          go('probeAside', t + 0.7, 0.7, 1)
        }
        go('lift', t + 0.9, 0.6, up)
        go('aside', t + 1.5, 0.8, 1)
        swapAt = t + 2.3
        jump('aside', swapAt, -1)
        go('aside', swapAt, 0.9, 0)
        go('lift', t + 3.2, 0.6, 0)
        if (spacer) {
          go('probeAside', swapAt + 0.6, 0.7, 0)
          go('raised', t + 3.9, 0.35, 0)
          if (machine) steady('turn', t + 4.3, 1.5, 0)
          else go('at', t + 4.3, 1.4, -1)
          go('raised', t + 5.9, 0.4, 1)
          go('probeAside', t + 6.2, 0.8, 1)
          go('lift', t + 6.3, 0.6, 34)
        } else {
          go('mate', t + 3.4, 1, 0)
          go('mate', t + 5.4, 0.9, SLAB.above)
          go('mateAside', t + 6, 0.9, 1)
          // The cover lay on the bench, so it has to be lifted before the box can come in under it.
          go('lift', t + 6.2, 0.6, 44)
        }
        if (spacer) go('mateAside', t + 6.9, 0.8, 1)
        go('crateAside', t + 7, 0.9, 0)
        go('lift', t + 8, 0.7, SLAB.crate)
        go('tip', t + 8, 0.7, 1)
        t += 9.2
        break
      }
      default:
        throw new Error(`A cover or a spacer has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const scrapping = time >= swapAt
      return {
        part: { state: scrapping ? scrapped : worst.state, lift: at('lift'), aside: at('aside'), tip: at('tip'), flip: at('flip') },
        mate: { lift: at('mate'), aside: at('mateAside') },
        probe: { aside: at('probeAside'), raised: at('raised'), at: at('at') },
        crate: { aside: at('crateAside') },
        turn: at('turn'), start: at('start'), run: at('run'), fate: scrapping ? 'works' : fate, mark: at('mark'), band: at('band'), clash: scrapping ? 0 : at('clash'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
