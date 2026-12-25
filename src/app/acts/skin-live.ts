import { controlsOn, type EdgeHold, edgeHold, firstSegment, type Part, type Vec2 } from '../../engine'
import { edgeZone, type Zone } from '../../stage/edge-example'
import type { Point3 } from '../../stage/stage'
import type { SkinLook } from '../../stage/skin-scenery'
import { ON_PLATE, SCALE, type SkinPlan, type SkinShaped, skinFactor, skinShape, type Stance, STILL } from '../../stage/skin-shape'
import type { Chosen } from './types'

/** What the as-made rules are varying: one of the player's stretches of skin by its name, the three datums, or what only the general note is about. */
export const [DATUMS, REST] = ['datums', 'rest'] as const
/** Each stretch has rules of its own, so each has its own keys. */
export const keyOf = (of: 'edge' | 'ripple', feature: string) => `${of} ${feature}`

export const usualSkin = ({ stretches }: Pick<SkinPlan, 'stretches'>): Record<string, number> => ({
  ...Object.fromEntries(stretches.flatMap(({ feature }, i) => [[keyOf('edge', feature), i ? -0.6 : 0.6], [keyOf('ripple', feature), 0.3]])),
  bow: 1, front: 1, side: 1, wide: 0.5, long: 0.6,
})
const read = (made: Chosen, key: string): number => { const v = made[key]; if (v === undefined) throw new Error(`Nobody said how "${key}" was made`); return v }

export type Stretch = { feature: string; zone: Zone & { limited: boolean }; hold: EdgeHold; /** How far off its edge is, next to the wing, and how much it ripples from side to side. */ edge: number; ripple: number }
/** One of the player's stretches of skin, from where its rules are. */
export function stretchOf(part: Part, feature: string, made: Chosen): Stretch {
  const zone = edgeZone(part, feature)
  const share = read(made, keyOf('edge', feature))
  return { feature, zone, hold: edgeHold(part, feature), edge: (zone.outside * (1 + share)) / 2 - (zone.inside * (1 - share)) / 2, ripple: read(made, keyOf('ripple', feature)) * (zone.outside + zone.inside) }
}

/**
 * One panel that the drawing allows, at every place where its skin is drawn. Its two edges are right where the rules put
 * them. In between, each stretch ripples inside its own zone, and where the two meet the skin is inside both.
 */
export function exampleSkin(shape: SkinShaped, stretches: readonly Stretch[], phase: number): number[] {
  const [front, rear] = stretches
  if (!front || !rear) throw new Error('The skin of a panel has two stretches')
  const middle = (Math.min(front.zone.outside, rear.zone.outside) - Math.min(front.zone.inside, rear.zone.inside)) / 2
  const ease = (t: number) => t * t * (3 - 2 * t)
  return shape.places.map((x) => {
    const [own, from] = x <= shape.meets ? [front, x / shape.meets] : [rear, (shape.long - x) / (shape.long - shape.meets)]
    // From its edge, 0, to where the two meet, 1.
    const center = (own.zone.outside - own.zone.inside) / 2
    const path = from < 0.5 ? own.edge + (center - own.edge) * ease(2 * from) : center + (middle - center) * ease(2 * from - 1)
    const wave = (own.ripple / 2) * Math.sin(Math.PI * from) * Math.sin(from * 4.5 * Math.PI + 0.9 + phase * 0.8)
    return Math.max(-own.zone.inside, Math.min(own.zone.outside, path + wave))
  })
}

/** The locked frames on the three datums, and the size and the general note, in real mm. */
export function skinLimits(part: Part, { body: { general, wide } }: Pick<SkinPlan, 'body'>) {
  const on = (normal: 'x' | 'y' | 'z') => {
    const face = part.features.find((f) => f.kind === 'plane' && f.normal === normal)
    const [frame] = face ? controlsOn(part, face.id) : []
    return frame ? firstSegment(frame).value : 0
  }
  return { bow: on('y'), front: on('x'), side: on('z'), general, wide }
}

const LARGER = [100, 50, 20, 10, 5, 2, 1]
/** How much larger the errors in one view are drawn. The skin has one factor, whichever stretch is worked on. */
export function viewFactor(part: Part, plan: SkinPlan, view: string): number {
  const limits = skinLimits(part, plan)
  const fits = (most: number) => LARGER.find((k) => k * SCALE * most <= 5 + 1e-9) ?? 1
  if (view === DATUMS) return fits(Math.max(limits.bow, limits.front, limits.side))
  if (view === REST) return fits(Math.max(limits.general / 2, (limits.wide.max - limits.wide.min)))
  return skinFactor(Math.max(...plan.stretches.flatMap(({ feature }) => { const { outside, inside } = edgeZone(part, feature); return [outside, inside] })))
}

export type SkinLive = {
  shape: SkinShaped
  off: readonly number[]
  look: SkinLook
  /** The stretch that this view is about. */
  own: Stretch | undefined
}

/** How a panel stands when nothing in the frame of a stretch stops it from moving. */
export function driftOf({ free, zoned }: EdgeHold, phase: number): Stance {
  const can = (way: EdgeHold['free'][number]) => zoned && free.includes(way)
  const up = can('y') || can('u') || can('w')
  return {
    ...STILL,
    u: can('x') ? 7 + 6 * Math.sin(phase * 0.7 + 1.1) : 0,
    lift: ON_PLATE + (up ? 11 + 4 * Math.sin(phase * 0.55 + 0.8) : 0),
    roll: can('u') ? 0.07 * Math.sin(phase * 0.6 + 0.4) : 0, yaw: can('v') ? 0.09 * Math.sin(phase * 0.5 + 1.4) : 0, pitch: can('w') ? 0.05 * Math.sin(phase * 0.45 + 2) : 0,
  }
}

const NOTHING: Omit<SkinLook, 'panel'> = { plate: { aside: 0 }, crate: { aside: -1 }, marks: { landing: 0, front: 0, side: 0 }, zones: [], profile: [], limits: [], cut: false, wide: 0 }

/** Where the skin is at each of the holes in it. */
export const holesOn = (shape: SkinShaped, off: readonly number[]): SkinLook['panel']['holes'] => shape.holes.map(({ x, at }) => {
  const i = shape.places.reduce((best, p, n) => (Math.abs(p - x) < Math.abs((shape.places[best] as number) - x) ? n : best), 0)
  const at2 = (n: number) => { const p = shape.places[Math.max(0, Math.min(shape.places.length - 1, n))] as number; return [shape.along(p), shape.high(p, off[Math.max(0, Math.min(off.length - 1, n))])] as const }
  const [a, b] = [at2(i - 1), at2(i + 1)]
  return { at, high: at2(i)[1], slope: (b[1] - a[1]) / (b[0] - a[0]) }
})

/** The example panel where the stage should draw it, on the plate that it is measured on. Errors are only drawn in the view that says what they are. */
export function readSkinLive(part: Part, made: Chosen, view: string, plan: SkinPlan, phase: number): SkinLive {
  const shape = skinShape({ body: plan.body }, viewFactor(part, plan, view))
  const own = plan.stretches.find((s) => s.feature === view) && stretchOf(part, view, made)
  const [near, far] = shape.sides
  const flat = shape.level(0)
  if (own) {
    const stretches = plan.stretches.map(({ feature }) => stretchOf(part, feature, made))
    const off = exampleSkin(shape, stretches, phase)
    const loose = own.zone.limited && own.hold.free.length > 0
    return {
      shape, off, own,
      look: {
        ...NOTHING, panel: { outline: shape.panel(off), sides: [near, far], lean: 0, stance: driftOf(own.hold, phase), holes: holesOn(shape, off) }, profile: shape.top(flat),
        // A zone that moves with the panel has nothing to do with one that stays where it is.
        zones: stretches.flatMap(({ feature, zone, hold }, i) => (zone.limited && (feature === view || (!loose && !hold.free.length)) ? [{ ...shape.zone(i, zone), filled: feature === view }] : [])),
      },
    }
  }

  const limits = skinLimits(part, plan)
  const k = SCALE * shape.factor
  const [front, rear] = [shape.along(0), shape.along(shape.long)]
  const true_ = shape.panel(flat)
  const tall = shape.high(0)
  /** A frame around the panel at one height, and one that stands along its front or its side. */
  const around = (z: number): SkinLook['limits'][number][] => {
    const corners: Point3[] = [[front, near, z], [rear, near, z], [rear, far, z], [front, far, z]]
    return corners.map((c, i) => [c, corners[(i + 1) % 4] as Point3] as const)
  }
  const line = (a: Point3, b: Point3) => [a, b] as const
  if (view === DATUMS) {
    const [bow, back, side] = [read(made, 'bow') * k * limits.bow, read(made, 'front') * k * limits.front, read(made, 'side') * k * limits.side]
    const under = Array.from({ length: 17 }, (_, i): Vec2 => { const s = 1 - i / 8; return [((rear + front) / 2) + (s * (rear - front)) / 2, bow * (1 - s * s)] })
    // The skin starts further back where the front edge leans, and nothing else about it changes.
    const skin = true_.slice(0, shape.places.length).map(([u, z], i): Vec2 => (i ? [Math.max(u, front + back + 0.01 * i), z] : [front + back, z]))
    return {
      shape, off: flat, own,
      look: {
        ...NOTHING, panel: { outline: [...skin, ...under], sides: [near, far], lean: -side, stance: { ...STILL, lift: ON_PLATE + 14 }, holes: holesOn(shape, flat) },
        limits: [
          ...around(0), ...around(k * limits.bow),
          ...[front, front + k * limits.front].flatMap((u) => [line([u, near, 0], [u, near, tall]), line([u, far, 0], [u, far, tall]), line([u, near, tall], [u, far, tall])]),
          ...[near, near + k * limits.side].flatMap((v) => [line([front, v, 0], [front, v, tall]), line([rear, v, 0], [rear, v, shape.high(shape.long)])]),
        ],
      },
    }
  }

  const room = (k * limits.general) / 2
  const [wide, long] = [k * (limits.wide.max - limits.wide.min), read(made, 'long') * room]
  const back = far - wide * (1 - read(made, 'wide'))
  const last = shape.high(shape.long)
  const outline = true_.map(([u, z], i): Vec2 => (i === shape.places.length - 1 || i === shape.places.length ? [u + long, z] : [Math.min(u, rear + long - 0.05), z]))
  return {
    shape, off: flat, own,
    look: {
      ...NOTHING, panel: { outline, sides: [near, back], lean: 0, stance: STILL, holes: holesOn(shape, flat) },
      limits: [
        ...[far - wide, far].map((v) => line([front, v, tall], [rear, v, last])),
        ...[rear - room, rear + room].flatMap((u) => [line([u, near, 0], [u, near, last]), line([u, near, last], [u, far, last]), line([u, far, 0], [u, far, last])]),
      ],
    },
  }
}
