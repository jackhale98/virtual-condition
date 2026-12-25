import { type CylinderState, lineUp, lineUpPlates, type ReleaseStep, standBolts, type Vec2, type WorstPair } from '../engine'
import { exaggerate, move, type ShownCylinder } from './exaggerate'
import { latest, makeTracks } from './tracks'

/** Heights on the stage in mm, measured from the bench mat. */
export const HEIGHTS = { base: 16, pin: 26, pinTop: 42, cover: 14, float: 58, crate: 4 } as const

/** `aside` is how far a thing has slid off to the right, or to the left when negative. 1 is out of sight. */
export type Pose = {
  cover: { holes: ShownCylinder[]; lift: number; aside: number; shift: Vec2; turn: number; tip: number }
  /** With bolts, the lower plate has holes of its own and the pins are the bolts that stand in them. */
  base: { pins: ShownCylinder[]; holes?: ShownCylinder[]; aside: number }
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
export type Timeline<P = Pose> = { duration: number; stops: Stop[]; poseAt: (t: number) => P }

const TRACKS = { lift: HEIGHTS.float, coverAside: 0, baseAside: 0, gaugeAside: -1, crateAside: -1, rise: 0, align: 0, slide: 1, restand: 0, tip: 0, mark: 0, view: 0, clash: 0 }
const LABELS: Record<Exclude<ReleaseStep['kind'], 'seat'>, string> = {
  nest: 'Put it together',
  'spin-up': 'Spin it up',
  'spin-up-section': 'Cut through',
  gauge: 'Gauge it',
  lay: 'Lay it on',
  screws: 'Put the screws in',
  studs: 'Studs in',
  lower: 'Lower it',
  'seat-in': 'Seat it',
  assemble: 'Drop it on',
  clash: 'Drop it on',
  play: 'Slide it',
  enter: 'Try the fit',
  gap: 'Check the gap',
  sweep: 'Sweep the face',
  offset: 'Check the axis',
  wall: 'Check the wall',
  step: 'The step',
  measure: 'Measure it',
  'step-each': 'Cut through',
  section: 'Cut through',
  'play-section': 'Cut through',
  'enter-section': 'Cut through',
  'gap-section': 'Cut through',
  'sweep-section': 'Cut through',
  'offset-section': 'Cut through',
  'wall-section': 'Cut through',
  'step-section': 'Cut through',
  close: 'Fit it',
  'close-section': 'Cut through',
  work: 'Try it out',
  'fit-gears': 'Gears in',
  run: 'Run it',
  distance: 'Measure',
  mount: 'On the wing',
  sort: 'The pallet',
  'line-up': 'Pin in',
  'line-section': 'Cut through',
  aim: 'Beam on',
  'aim-section': 'Cut through',
  shut: 'Close it',
  'shut-section': 'Cut through',
  indicate: 'Check it',
  turn: 'Turn it',
  'turn-section': 'Cut it',
  'turn-each': 'Cut it',
  stand: 'Plates in',
  fill: 'Cells in',
  'shut-lid': 'Lid on',
  'shut-lid-section': 'Cut through',
  scrap: 'Scrap bin',
}
export const labelOf = (step: ReleaseStep): string => (step.kind === 'seat' ? `Seat on ${step.datum}` : step.kind === 'indicate' && step.feature ? `Check ${step.feature.replaceAll('-', ' ')}` : LABELS[step.kind])

/** Loose bolts on their way from one place to another. */
function between(from: readonly CylinderState[], to: readonly CylinderState[], u: number): readonly CylinderState[] {
  if (u === 0 || from === to) return from
  const mix = ([ax, ay]: Vec2, [bx, by]: Vec2): Vec2 => [ax + (bx - ax) * u, ay + (by - ay) * u]
  return from.map(({ size, ends: [a, b] }, i) => {
    const [ta, tb] = (to[i] as CylinderState).ends
    return { size, ends: [mix(a, ta), mix(b, tb)] }
  })
}

export type Script = { steps: ReleaseStep[]; worst: WorstPair & { under?: CylinderState[] }; centers: readonly Vec2[]; factor: number; reference: number }

/** Turns the engine's release steps into poses. Nothing here is specific to one puzzle. */
export function makeTimeline({ steps, worst, centers, factor, reference }: Script): Timeline {
  const show = exaggerate(factor, reference)
  const draw = (states: readonly CylinderState[]) => states.map((s, i) => show.cylinder(centers[i] as Vec2, s))
  const { under } = worst
  const lower = under && draw(under)
  const tracks = makeTracks(TRACKS)
  const { go, jump } = tracks
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let gauge = 0
  let swapAt = Infinity
  let scrapped: CylinderState[] = []
  let last = worst.pins
  // Play is shown by sliding, so the part first comes down in the middle.
  const plays = steps.some((s) => s.kind === 'play')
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
        if (!plays) go('align', t + 1.2, 0.9, 1)
        go('lift', t + 2.2, jams ? 0.6 : 1, jams ? HEIGHTS.pinTop : HEIGHTS.base)
        if (jams) {
          go('lift', t + 2.8, 0.14, HEIGHTS.pinTop + 2.5)
          go('lift', t + 2.94, 0.14, HEIGHTS.pinTop)
          go('clash', t + 2.9, 0.4, 1)
        } else counts.push([t + 2.8, 0])
        t += 3.9
        break
      }
      case 'play':
        go('align', t, 0.5, 1)
        go('slide', t + 0.6, 0.8, -1)
        go('slide', t + 1.5, 0.8, 1)
        t += 2.6
        break
      case 'play-section':
      case 'section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2
        break
      case 'scrap':
        if (step.state.kind !== 'cylinders') throw new Error('Only a cover with holes can be scrapped on this stage')
        if (under) {
          const bolt = worst.pins[0]?.size ?? reference
          const by = lineUpPlates(centers, step.state.cylinders, under, bolt)
          scrapped = move(centers, step.state.cylinders, by)
          last = standBolts(centers, step.state.cylinders, under, bolt, by)
          go('restand', t + 1.6, 0.8, 1)
        } else scrapped = move(centers, step.state.cylinders, lineUp(centers, step.state.cylinders, worst.pins))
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
      default:
        throw new Error(`A plate with holes has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => tracks.at(track, time)
      const scrapping = time >= swapAt
      const align = at('align') * at('slide')
      const { x, y, rotation } = worst.movement
      const by = { x: x * align, y: y * align, rotation: rotation * align }
      return {
        cover: {
          holes: scrapping ? draw(scrapped) : draw(move(centers, worst.holes, by)),
          lift: at('lift'), aside: at('coverAside'), tip: at('tip'),
          shift: scrapping ? [0, 0] : [show.length(by.x), show.length(by.y)],
          turn: scrapping ? 0 : show.length(by.rotation),
        },
        base: { pins: draw(between(worst.pins, last, at('restand'))), ...(lower && { holes: lower }), aside: at('baseAside') },
        gauge: { radius: gauge, rise: at('rise'), aside: at('gaugeAside') },
        crate: { aside: at('crateAside') },
        mark: at('mark'), view: at('view'), clash: at('clash'),
        cut: latest(cuts, time), left: latest(counts, time),
      }
    },
  }
}
