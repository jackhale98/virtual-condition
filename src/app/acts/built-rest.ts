import type { Layer, Part, Vec2 } from '../../engine'
import { outlineOf } from '../../parts/built'
import type { BuiltRest } from '../../stage/built-scenery'
import type { Shell } from '../../stage/scenery'
import { offsetOutline } from '../../stage/solids'
import { exampleThickness } from '../../stage/thickness'
import { type PlateMade, plateLimits, type PlateView, restFactor } from './plate-body'

/** How a part made from pieces lies on the bench. `depth` is how thick it is, and heights are above its seating face. */
export type Lies = { layers: readonly Layer[]; depth: number; toStage: (p: Vec2) => Vec2 }

/** The rest of a part made from pieces, with only the errors that this view is about. */
export function builtRest(part: Part, made: PlateMade, view: PlateView, { layers, depth, toStage }: Lies): BuiltRest {
  const limits = plateLimits(part)
  const none: BuiltRest = { top: 0, room: 0, form: 0, limit: 0, zones: [] }
  if (view === 'face') {
    const thick = exampleThickness(part, made.thick, made.face * limits.face)
    const [k, kThick] = [restFactor(limits.face), restFactor(2 * (thick?.half ?? 0))]
    return { ...none, form: k * made.face * limits.face, limit: k * limits.face, top: kThick * (thick?.off ?? 0), room: kThick * (thick?.half ?? 0) }
  }
  // Side B lies along the bottom of the drawing and side C along the left of it.
  const [onLong, onEnd] = [([, y]: Vec2) => Math.abs(y) < 1e-6, ([x]: Vec2) => Math.abs(x) < 1e-6]
  const outlines = layers.map(outlineOf)
  const [base] = outlines
  if (view === 'sides') {
    const [long, end] = [restFactor(limits.long) * limits.long, restFactor(limits.end) * limits.end]
    const shell = (points: readonly Vec2[], by: Vec2) => ({
      shell: { outer: points.map(toStage), inner: points.map(([x, y]) => toStage([x + by[0], y + by[1]])), closed: false } satisfies Shell, from: 0, to: layers[0]?.to ?? 0,
    })
    const lean = (p: Vec2): Vec2 => [p[0] + (onEnd(p) ? made.end * end : 0), p[1] + (onLong(p) ? made.long * long : 0)]
    return !base ? none : { ...none, outlines: [{ top: base.map((p) => toStage(lean(p))), under: base.map(toStage) }], zones: [shell(base.filter(onLong), [0, long]), shell(base.filter(onEnd), [end, 0])] }
  }
  const k = restFactor(limits.outside + limits.inside)
  const [out, inner] = [k * limits.outside, k * limits.inside]
  /** Every side but the two that are datums, which everything here is measured from. */
  const moved = (outline: Vec2[], by: number, datums: boolean) => offsetOutline(outline, by).map(([x, y], i) => {
    const was = outline[i] as Vec2
    return toStage(datums ? [onEnd(was) ? 0 : Math.max(0, x), onLong(was) ? 0 : Math.max(0, y)] : [x, y])
  })
  const now = made.outline * (made.outline > 0 ? out : inner)
  return {
    ...none, outlines: outlines.map((o, i) => ({ top: moved(o, now, !i) })),
    zones: outlines.map((o, i) => ({ shell: { outer: moved(o, out, !i), inner: moved(o, -inner, !i), closed: true }, from: layers[i]?.from ?? 0, to: Math.min(layers[i]?.to ?? 0, depth) })),
  }
}
