import type { Edge, EdgeState, PlanarFace, ReleaseStep, Vec2, WorstStep } from '../engine'
import { edgeShape, offsetAt } from './edge-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** Heights on the stage in mm, measured from the bench mat. */
export const EDGE_HEIGHTS = { base: 16, cover: 14, float: 40, stops: 56, crate: 4 } as const
/** How far off each stop the cover starts, along the plate. */
const AWAY = 16

export type EdgePose = {
  /** `outline` is on the stage. `slide` is how far the cover still is from its stops, along the plate. */
  cover: { outline: Vec2[]; lift: number; slide: Vec2; aside: number; tip: number }
  base: { outline: Vec2[]; aside: number }
  stops: { aside: number }
  crate: { aside: number }
  /** Marking blue where the cover meets the face and each stop, from 0 to 1. */
  marks: { face: number; long: number; end: number }
  /** How clearly the limits of the step are drawn, from 0 to 1. */
  allowed: number
  /** How strongly a step past its limit is shown, from 0 to 1. */
  clash: number
  cut: boolean
  view: number
  left: number
}

export type EdgeScript = {
  steps: readonly ReleaseStep[]
  worst: WorstStep
  edge: Edge
  factor: number
  /** The way the face behind each datum letter looks, so that the cover moves onto it. */
  normals: Readonly<Record<string, PlanarFace['normal']>>
}

const TRACKS = { lift: EDGE_HEIGHTS.float, slideX: 0, slideY: 0, coverAside: 0, baseAside: 0, crateAside: -1, face: 0, long: 0, end: 0, allowed: 0, clash: 0, view: 0, tip: 0 }

/** The edges of the worst pair, of the part that is scrapped if there is one, and the limits of the step. Shared with the lens. */
export function edgeLines({ steps, worst, edge, factor }: Pick<EdgeScript, 'steps' | 'worst' | 'edge' | 'factor'>) {
  const shape = edgeShape(edge, factor)
  const line = (state: EdgeState, further = 0) => shape.line((station) => offsetAt(state, station) + further)
  const scrap = steps.find((s) => s.kind === 'scrap')
  const scrapped = scrap?.kind === 'scrap' && scrap.state.kind === 'edge' ? scrap.state.offsets : undefined
  const { part, against, allowed } = worst
  return {
    shape, cover: line(part), base: line(against),
    /** The cover's edge must stay between these two. They are measured from the edge it meets. */
    furthest: { out: line(against, allowed.proud), in: line(against, -allowed.recessed) },
    ...(scrapped && { scrapped: line(scrapped) }),
  }
}
export type EdgeLines = ReturnType<typeof edgeLines>

/** Turns the engine's release steps for a step between two edges into poses. */
export function makeEdgeFilm(script: EdgeScript, lines: EdgeLines = edgeLines(script)): Timeline<EdgePose> {
  const { steps, normals } = script
  const { shape } = lines
  const outlines = { cover: shape.outline(lines.cover), base: shape.outline(lines.base), scrapped: lines.scrapped && shape.outline(lines.scrapped) }
  const tracks = makeTracks(TRACKS)
  const { go, jump } = tracks
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  let t = 0
  // Back from the stops first, so that the cover can meet the datums one at a time.
  go('slideX', t, 0.5, AWAY)
  go('slideY', t, 0.5, AWAY)
  t += 0.3

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const normal = normals[step.datum]
        if (!normal) throw new Error(`Nothing on this stage is datum ${step.datum}`)
        const [track, mark] = ({ z: ['lift', 'face'], y: ['slideY', 'long'], x: ['slideX', 'end'] } as const)[normal]
        go(track, t + 0.3, 0.9, track === 'lift' ? EDGE_HEIGHTS.base : 0)
        go(mark, t + 1.15, 0.25, 1)
        go(mark, t + 1.7, 0.3, 0)
        counts.push([t + 1.2, step.left])
        t += 2
        break
      }
      case 'step':
        go('allowed', t + 0.2, 0.5, 1)
        // The judge's own limit. The smallest miss there can be is 0.0005, and it must still show red.
        if (step.margin < -1e-6) go('clash', t + 0.8, 0.4, 1)
        t += 2
        break
      case 'step-section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2.2
        break
      case 'scrap':
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('allowed', t, 0.4, 0)
        go('lift', t + 0.6, 0.6, EDGE_HEIGHTS.float)
        go('coverAside', t + 1.2, 0.8, 1)
        swapAt = t + 2
        jump('coverAside', swapAt, -1)
        go('coverAside', swapAt, 0.9, 0)
        go('lift', t + 2.9, 0.9, EDGE_HEIGHTS.base)
        go('allowed', t + 3.8, 0.4, 1)
        go('allowed', t + 5, 0.2, 0)
        go('lift', t + 5.2, 0.6, EDGE_HEIGHTS.float)
        go('baseAside', t + 5.8, 0.9, 1)
        go('crateAside', t + 5.8, 0.9, 0)
        go('lift', t + 6.7, 0.6, EDGE_HEIGHTS.crate)
        go('tip', t + 6.7, 0.6, 1)
        t += 8.1
        break
      default:
        throw new Error(`A plate against two stops has no "${step.kind}"`)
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
        cover: { outline: scrapping && outlines.scrapped ? outlines.scrapped : outlines.cover, lift: at('lift'), slide: [at('slideX'), at('slideY')], aside: at('coverAside'), tip: at('tip') },
        base: { outline: outlines.base, aside: at('baseAside') }, stops: { aside: at('baseAside') },
        crate: { aside: at('crateAside') },
        marks: { face: at('face'), long: at('long'), end: at('end') },
        allowed: at('allowed'), clash: scrapping ? 0 : at('clash'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
