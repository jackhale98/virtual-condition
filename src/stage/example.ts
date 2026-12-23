import { controlsOn, type CylinderPattern, type CylinderState, firstSegment, type Part, type PatternHold, profileZone, type Segment, type Vec2, zoneDiameter } from '../engine'

export type Look = {
  /** Actual size of every hole. */
  size: number
  /** How far each axis is pushed from true position toward the edge of its zone, from 0 to 1. */
  reach: number
  /** How far each axis leans, from 0 for upright to 1 for as far as the drawing allows. */
  lean: number
  /** Moves the part slowly through other states it could be in. */
  phase: number
  /** How far to move anything the drawing does not hold, in mm. */
  loose: number
}

export type AxisFrames = { position?: Segment; perpendicularity?: Segment }

/** The frames that control the axes of a pattern. A frame on the surface does not. */
export function axisFrames(part: Part, featureId: string): AxisFrames {
  const onSize = controlsOn(part, featureId).filter((c) => c.target.attach === 'size')
  const [position, perpendicularity] = (['position', 'perpendicularity'] as const).map((name) => onSize.find((c) => c.characteristic === name))
  return { ...(position && { position: firstSegment(position) }), ...(perpendicularity && { perpendicularity: firstSegment(perpendicularity) }) }
}

/** How far the seating face may be from flat, and the outline from its true profile. */
export function bodyLimits(part: Part): { face: number; outside: number; inside: number } {
  const frame = (name: string, kind: string) => {
    const control = part.controls.find((c) => c.characteristic === name && part.features.some((f) => f.id === c.target.feature && f.kind === kind))
    return control && firstSegment(control)
  }
  const outline = frame('profile-of-a-surface', 'edge')
  return { face: frame('flatness', 'plane')?.value ?? 0, ...(outline ? profileZone(outline) : { outside: 0, inside: 0 }) }
}

const DIRECTIONS = [0.6, 2.5, 4.1, 5.5]
const polar = (r: number, a: number): Vec2 => [r * Math.cos(a), r * Math.sin(a)]

/** The most one hole can lean, from end to end seen from above, once its top end is where `reach` puts it. */
export function leanRoom(part: Part, featureId: string, pattern: CylinderPattern, hold: PatternHold, { size, reach }: Pick<Look, 'size' | 'reach'>): number {
  const [state] = exampleState(pattern, axisFrames(part, featureId), hold, { size, reach, lean: 1, phase: 0, loose: 0 })
  const [a, b] = state?.ends ?? [[0, 0], [0, 0]]
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/**
 * One part the drawing allows. Whatever the drawing holds stays in its zone, and whatever it does
 * not hold wanders, so that a missing control looks like freedom.
 */
export function exampleState(pattern: CylinderPattern, { position, perpendicularity }: AxisFrames, hold: PatternHold, look: Look): CylinderState[] {
  const { size, reach, lean, phase, loose } = look
  const radius = position && hold.located !== 'no' ? zoneDiameter(pattern, position, size) / 2 : 0
  const tightest = perpendicularity ? zoneDiameter(pattern, perpendicularity, size) : Infinity

  return pattern.centers.map((_, i) => {
    const angle = (DIRECTIONS[i % DIRECTIONS.length] ?? 0) + phase * (i % 2 ? -0.35 : 0.35)
    const held = i < hold.covered
    const wander = polar(loose * (0.8 + 0.2 * Math.sin(phase * 0.6 + i)), angle)

    // Where the axis meets the top face.
    let [x, y] = wander
    if (hold.located === 'no') [x, y] = [reach * x, reach * y]
    else if (held) {
      const within = polar(reach * radius, angle)
      x = within[0]
      if (hold.located === 'round') y = within[1]
    }

    // How far the other end is from there.
    let [lx, ly] = polar(loose * 0.7, angle + 2)
    if (hold.square === 'no') {
      // Holes that are held to each other but not square can only lean together.
      const common = polar(loose, 0.9 + phase * 0.5)
      ;[lx, ly] = (held && hold.located !== 'no' ? common : [lx, ly]).map((v) => lean * v) as [number, number]
    } else if (held) {
      const planes = hold.located === 'one-way' || (hold.located === 'no' && hold.square === 'one-way')
      // The far side of the zone from the top end, unless a perpendicularity frame stops it sooner.
      const room = hold.located === 'no' ? tightest : Math.min(tightest, Math.hypot(x, hold.located === 'round' ? y : 0) + radius)
      if (planes) {
        lx = lean * room * (Math.sign(x) || 1)
        ly = hold.square === 'one-way' ? lean * loose * 0.8 * (Math.sign(y) || 1) : 0
      } else [lx, ly] = polar(lean * room, angle)
    }
    return { size, ends: [[x, y], [x - lx, y - ly]] }
  })
}
