import { type EdgeHold, edgeHold, type EdgeState, type Part, requireFeature, type Vec2 } from '../../engine'
import { edgeDrift, edgeMiddle, edgeZone, exampleEdge, plateLimits, type Zone } from '../../stage/edge-example'
import { EDGE_HEIGHTS } from '../../stage/edge-film'
import type { EdgeLook } from '../../stage/edge-scenery'
import { exampleThickness } from '../../stage/thickness'
import { clearOfStops, type Drift, type EdgeShape, offsetAt } from '../../stage/edge-shape'

/** What the as-made rules are varying: the edge itself, the seating face, or the sides that meet the stops. */
export type EdgeView = 'edge' | 'face' | 'sides'

/** The one example part the as-made rules describe. Everything is a share of what the drawing allows. */
export type EdgeMade = {
  place: number
  ripple: number
  /** How far the seating face bows, from 0 for flat to 1. */
  face: number
  /** How thick the plate is, from 0 for the thinnest to 1. */
  thick: number
  /** How far the side on each stop leans, from 0 for square to 1. */
  long: number
  end: number
}

/** How far to let an edge wander where no datum stops it, in mm on the stage. */
const WANDER = 7
const FACTORS = [100, 50, 20, 10, 5, 2, 1]
/** The face and the sides are never compared with another part here, so each can have a factor that suits it. */
export const plateFactor = (limit: number): number => FACTORS.find((k) => k * limit <= 5 + 1e-9) ?? 1

export type EdgeLive = {
  hold: EdgeHold
  zone: Zone & { limited: boolean }
  /** How far the edge is from its true profile at each station. */
  state: EdgeState
  middle: number
  /** The edge, the zone and the true profile as drawn, at the top of the plate. */
  lines: { edge: Vec2[]; profile: Vec2[]; zone?: Vec2[] }
  look: EdgeLook
}

/** The true profile as short dashes, since it is not something that can be touched. */
export function dashes(shape: EdgeShape, drift?: Drift): Vec2[][] {
  const [outer, inner] = clearOfStops([1, -1].map((side) => shape.line(() => (side * 0.32) / shape.factor, drift))) as [Vec2[], Vec2[]]
  const list: Vec2[][] = []
  for (let i = 0; i + 1 < outer.length; i += 7) list.push(shape.strip(outer.slice(i, i + 6), inner.slice(i, i + 6)))
  return list.filter((d) => d.length > 2)
}

/** The example part where the stage should draw it, held above the housing and against its stops. */
export function readEdgeLive(part: Part, feature: string, made: EdgeMade, view: EdgeView, shape: EdgeShape, phase: number, alone = false): EdgeLive {
  const { stations } = requireFeature(part, feature, 'edge')
  const hold = edgeHold(part, feature)
  const zone = edgeZone(part, feature)
  // Errors of the face and the sides have factors of their own, so each is only drawn in the view that says what it is.
  const own = view === 'edge'
  const state = own ? exampleEdge(stations, zone, made, phase) : stations.map(() => 0)
  const { drift, lean } = own ? edgeDrift(hold, WANDER, phase) : { drift: { x: 0, y: 0, turn: 0 }, lean: [0, 0] as Vec2 }
  const top: Drift = { ...drift, x: drift.x + lean[0], y: drift.y + lean[1] }
  const offset = (station: number) => offsetAt(state, station)
  const edge = shape.line(offset, top)
  const band = own && zone.limited ? clearOfStops([shape.line(() => zone.outside, top), shape.line(() => -zone.inside, top)]) as [Vec2[], Vec2[]] : undefined
  const shell = (outer: readonly Vec2[], inner: readonly Vec2[]) => ({ outer: outer.map(shape.toStage), inner: inner.map(shape.toStage), closed: false })

  const limits = plateLimits(part, feature)
  const [long, end, face] = [limits.long, limits.end, limits.face].map((limit) => limit * plateFactor(limit)) as [number, number, number]
  const thick = exampleThickness(part, made.thick, made.face * limits.face)
  const kThick = plateFactor(2 * (thick?.half ?? 0))
  const [w, h] = shape.size
  const sides = view === 'sides'
  const leans = sides || lean[0] !== 0 || lean[1] !== 0
  const zones = sides
    ? ([[[[0, 0], [w, 0]], [[0, long], [w, long]]], [[[0, 0], [0, h]], [[end, 0], [end, h]]]] as [Vec2[], Vec2[]][]).map(([outer, inner]) => shell(outer, inner))
    : band ? [shell(...band)] : []
  const plain = shape.outline(shape.line(() => 0))
  return {
    hold, zone, state, middle: edgeMiddle(zone, made),
    lines: { edge, profile: shape.line(() => 0, top), ...(band && { zone: shape.strip(...band) }) },
    look: {
      pose: {
        cover: { outline: shape.outline(edge, sides ? { long: made.long * long, end: made.end * end } : undefined), lift: alone ? 22 : EDGE_HEIGHTS.float, slide: [0, 0], aside: 0, tip: 0 },
        base: { outline: plain, aside: alone ? 1 : 0 }, stops: { aside: 0 }, crate: { aside: -1 },
        marks: { face: 0, long: 0, end: 0 }, allowed: 0, clash: 0, cut: false, view: 0, left: 6,
      },
      under: leans ? shape.outline(shape.line(offset, drift)) : undefined,
      face: view === 'face' ? { rise: made.face * face, limit: face, top: kThick * (thick?.off ?? 0), room: kThick * (thick?.half ?? 0) } : undefined,
      zones, profile: own ? dashes(shape, top) : [], beyond: [],
    },
  }
}
