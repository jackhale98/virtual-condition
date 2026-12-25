import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { wash } from './ink'
import { CHORD, SPAN } from './skin-shape'

/** What the air over a wing does: where the skin is, how much wind there is, and behind which places the air breaks away from the skin. */
export type Air = {
  /** The skin, from the nose to the tail: how far along, and how high above its landing. */
  skin: readonly Vec2[]
  /** Where each row of yarn is taped on, along the chord. */
  rows: readonly number[]
  /** Along the chord. */
  breaks: readonly number[]
  yarn: number
  wind: number
  seconds: number
  /** Whatever is nearer than this, along the wing, is cut away. */
  from: number
}

/** Pieces of yarn side by side in a row, how long each is, and how thick. */
const [ACROSS, SPACED, LONG, THICK] = [6, 10.4, 10, 0.62] as const
/** Streaks of air, how long each is, how far one is behind the next, and how fast they go, in mm on the stage for each second. */
const [STREAKS, STREAK, APART, SPEED] = [13, 46, 34, 92] as const
const SEGMENTS = 7

type P = readonly [number, number, number]

/** How much the air tumbles here, from 0 to 1. It breaks away at a step, and only slowly finds the skin again. */
export function tumbles(breaks: readonly number[], u: number): number {
  return Math.max(0, ...breaks.map((at) => (u <= at ? 0 : Math.min(1, (u - at) / 5) * Math.exp(-Math.max(0, u - at - 25) / 70))))
}

/** One piece of yarn, from where it is taped on to its loose end, seen from its front: along the chord, across, and up. */
export function yarnAt({ breaks, wind, seconds }: Pick<Air, 'breaks' | 'wind' | 'seconds'>, u: number, slope: number, n: number): P[] {
  const wild = wind * tumbles(breaks, u + 2)
  const own = n * 2.4 + u * 0.31
  const points: [number, number, number][] = [[0, 0, 0]]
  for (let i = 0; i < SEGMENTS; i++) {
    const [x, y, z] = points.at(-1) as [number, number, number]
    // Lying flat it only shivers. Behind a step it stands up and whips about.
    const [up, across] = [
      slope + wind * 0.035 * Math.sin(seconds * 21 + own + i) + wild * (0.75 + 0.62 * Math.sin(seconds * 13.1 + own - i * 0.75) + 0.3 * Math.sin(seconds * 22.7 + own * 1.7 - i)),
      wild * (0.85 * Math.sin(seconds * 11.3 + own * 1.3 - i * 0.6) + 0.35 * Math.sin(seconds * 19.1 + own)),
    ]
    const d = LONG / SEGMENTS
    points.push([x + d * Math.cos(up) * Math.cos(across), y + d * Math.cos(up) * Math.sin(across), Math.max(z + d * Math.sin(up), slope * (x + d) + (i ? 0 : 0.1))])
  }
  return points
}

/** Round strings through these points, all in one body. `radius` says how thick each is at one of its points. */
function strings(lines: readonly (readonly P[])[], radius: (share: number) => number): THREE.BufferGeometry {
  const SIDES = 6
  const [positions, normals]: [number[], number[]] = [[], []]
  const [along, one, other, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]
  for (const line of lines) {
    const rings = line.map((p, i) => {
      const [before, after] = [line[Math.max(0, i - 1)] as P, line[Math.min(line.length - 1, i + 1)] as P]
      along.set(after[0] - before[0], after[1] - before[1], after[2] - before[2]).normalize()
      one.crossVectors(along, up).normalize()
      other.crossVectors(one, along)
      const r = radius(i / (line.length - 1))
      return Array.from({ length: SIDES }, (_, n) => {
        const a = (2 * Math.PI * n) / SIDES
        const out = [one.x * Math.cos(a) + other.x * Math.sin(a), one.y * Math.cos(a) + other.y * Math.sin(a), one.z * Math.cos(a) + other.z * Math.sin(a)] as const
        return { at: [p[0] + r * out[0], p[1] + r * out[1], p[2] + r * out[2]] as const, out }
      })
    })
    rings.slice(1).forEach((ring, i) => {
      const last = rings[i] as typeof ring
      for (let n = 0; n < SIDES; n++) {
        const corners = [last[n], ring[n], ring[(n + 1) % SIDES], last[n], ring[(n + 1) % SIDES], last[(n + 1) % SIDES]] as typeof ring
        for (const { at, out } of corners) { positions.push(...at); normals.push(...out) }
      }
    })
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return g
}

const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u) }

/** Yarn on the skin of a wing, and the wind over it. */
export class AirProps {
  readonly group = new THREE.Group()
  private readonly yarn = new THREE.Mesh(new THREE.BufferGeometry(), wash('#c2452f'))
  private readonly wind = new THREE.Mesh(new THREE.BufferGeometry(), wash('#fffdf6', { finish: 'soft' }))

  constructor() {
    this.yarn.castShadow = true
    this.group.add(this.yarn, this.wind)
  }

  show(air: Air | undefined): void {
    this.yarn.visible = air !== undefined && air.yarn > 0.02
    this.wind.visible = air !== undefined && air.wind > 0.02
    if (!air) return
    const { skin, rows, yarn, wind, seconds, breaks, from } = air
    const [nose, tail] = [skin[0], skin.at(-1)] as [Vec2, Vec2]
    const high = (u: number): number => {
      if (u <= nose[0]) return nose[1]
      if (u >= tail[0]) return tail[1]
      const i = skin.findIndex((p) => p[0] >= u)
      const [a, b] = [skin[Math.max(0, i - 1)] as Vec2, skin[i] as Vec2]
      return b[0] === a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0])
    }
    const on = (u: number, v: number, z: number): P => [CHORD[0] * u + SPAN[0] * v, CHORD[1] * u + SPAN[1] * v, z]
    const replace = (mesh: THREE.Mesh, g: THREE.BufferGeometry) => { mesh.geometry.dispose(); mesh.geometry = g }

    if (this.yarn.visible) replace(this.yarn, strings(rows.flatMap((u, r) => Array.from({ length: ACROSS }, (_, n) => (n - (ACROSS - 1) / 2) * SPACED).flatMap((v, n) => {
      if (v < from) return []
      const slope = Math.atan((high(u + 6) - high(u + 0.5)) / 5.5)
      return [yarnAt(air, u, slope, n + r * ACROSS).map(([x, y, z]) => on(u + x * yarn, v + y * yarn, high(u) + THICK + z * yarn))]
    })), () => THICK))

    if (!this.wind.visible) return
    const first = nose[0] - 26
    const whole = tail[0] + 30 - first
    replace(this.wind, strings(Array.from({ length: STREAKS }, (_, n) => n).flatMap((n) => {
      // Those that are near the skin are the ones that a step can break up.
      const [v, above] = [((n * 5) % STREAKS) * 5.8 - 34.8, 3.5 + ((n * 8) % STREAKS) * 1.1]
      if (v < from) return []
      const head = ((seconds * SPEED + n * 47) % (whole + STREAK + APART)) + first
      return [Array.from({ length: 23 }, (_, i): P => {
        const u = head - STREAK + (STREAK * i) / 22
        const wild = wind * tumbles(breaks, u) * Math.max(0, 1 - above / 26)
        const [a, b] = [u * 0.23 - seconds * 9 + n * 1.9, u * 0.17 - seconds * 7 + n]
        return on(u, v + wild * 5 * Math.sin(b), high(u) + above * (0.75 + 0.25 * smooth((u - first) / 60)) + wild * (5 + 4.5 * Math.sin(a) + 1.1 * Math.sin(a * 1.7 + n)))
      })]
    }), (share) => 0.08 + 0.62 * wind * Math.sin(Math.PI * share) ** 0.7))
  }
}
