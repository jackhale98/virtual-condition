import type { Vec2 } from '../../engine'
import { between, blow, box, circle, type Flat, hull, type Kit, type Moves, type Now, type Piece, type Placement, type Turned } from './kit'

/** A vessel, its head and the studs between them. All of it in mm. */
export type VesselFit = {
  /** The flange of the vessel: how wide it is, how thick, and the bore in it. `shell` is how wide the vessel is below it. */
  outside: number
  thick: number
  bore: number
  shell: number
  /** The circle that the studs stand on, how many there are, and how deep their threads are at least. */
  circle: number
  places: number
  deep: number
  /** The thickest that a stud can be, and between what heights it ends above the flange. */
  stud: { size: number; stands: { min: number; max: number } }
  /** The head at its thickest, with the lip under it and the holes in it. `dome` is how wide the dome on it is. */
  head: { outside: number; thick: number; hole: number; lip: number; high: number; inside: number; dome: number }
}

const [STEEL, EDGE, HEAD, STUD, BRASS, WATER, HOT, FUEL, SPENT, DARK, YELLOW, ROPE, INK, WHITE, RED, PALE] =
  ['#9aa39f', '#76857c', '#e7be70', '#c9b48a', '#d8ab4e', '#8cc7dc', '#a9ecff', '#c98f4a', '#7d6a55', '#4f5c52', '#e9b93f', '#4b3a33', '#33261f', '#f7f0e0', '#b3261e', '#c9ced0']
/** How wide the flange is drawn, from its middle, and how high it stands on the wall below it. */
const [HALF, WALL] = [100, 14] as const
/** How tall the dome is drawn, and how thick at its top. */
const [DOME, CROWN] = [31, 8] as const
/** How much higher than its seat the head waits, on top of how far the studs stand out. */
const OVER = 14
/** The middle of the gauge, across and above the head, and its radius. */
const [DIAL_AT, DIAL] = [96, 14] as const
const [REST, REACH] = [(-3 / 4) * Math.PI, 1.3 * Math.PI]
/** It is up to pressure at the first of these, and cooled down again from the second. */
const [FULL, EMPTY] = [0.42, 0.72] as const

const mix = (from: string, to: string, share: number) => {
  const part = (color: string, i: number) => parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16)
  return `#${[0, 1, 2].map((i) => Math.round(part(from, i) + (part(to, i) - part(from, i)) * share).toString(16).padStart(2, '0')).join('')}`
}

/** Where everything of a vessel is drawn: how much smaller than it is, and the heights that matter. */
export function vesselScale({ outside, thick, head }: Pick<VesselFit, 'outside' | 'thick'> & { head: Pick<VesselFit['head'], 'thick'> }) {
  const scale = (2 * HALF) / outside
  const face = WALL + scale * thick
  return { scale, foot: WALL, face, top: face + scale * head.thick }
}

/** The vessel of a reactor. A crane lowers its head over the studs, and then it is closed and brought up to pressure. */
export function reactorVesselKit(fit: VesselFit): Kit {
  const { bore, shell, places, stud, head } = fit
  const { scale, face, top } = vesselScale(fit)
  const [mouth, wall, ring] = [(scale * bore) / 2, (scale * shell) / 2, (scale * fit.circle) / 2]
  const [dome, hollow] = [(scale * head.dome) / 2, (scale * head.inside) / 2]
  const tip = face + scale * stud.stands.max
  const crown = top + DOME

  const arc = (radius: number, high: number, from: number, to: number): Vec2[] => Array.from({ length: 19 }, (_, i) => { const a = ((from + ((to - from) * i) / 18) * Math.PI) / 180; return [Math.max(0, radius * Math.cos(a)), top + high * Math.sin(a)] })
  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const rod = (moves: string, at: Vec2, radius: number, z: Vec2, color: string): Piece => ({ moves, shape: { at, radius }, from: z[0], to: z[1], color })
  const round = (moves: string, outline: Vec2[], color: string): Turned => ({ moves, at: [0, 0], outline, color })

  /** The fuel stands in rows under the water, as far out as there is room for it. */
  const pitch = 17
  const fuel = [-3, -2, -1, 0, 1, 2, 3].flatMap((row) => [-3, -2, -1, 0, 1, 2, 3].map((i): Vec2 => [i * pitch, row * pitch])).filter(([u, v]) => Math.hypot(Math.abs(u) + 7, Math.abs(v) + 7) < mouth - 3)
  /** What moves the control rods stands on the dome, the tallest in the middle. */
  const drives: Vec2[] = [[0, 0], ...[0, 1, 2, 3, 4, 5].map((i): Vec2 => [21 * Math.cos((i * Math.PI) / 3), 21 * Math.sin((i * Math.PI) / 3)])]
  const surface = face - 18
  const pieces: Piece[] = [
    ...fuel.map((at, i) => solid('core', [at[0] - 7, at[0] + 7], [at[1] - 7, at[1] + 7], [0, surface - 7], i % 2 ? FUEL : SPENT)),
    rod('water', [0, 0], mouth - 0.4, [surface - 6.5, surface], WATER),
    ...drives.flatMap((at, i): Piece[] => { const up = i ? 15 : 19; return [rod('head', at, 4.6, [crown - (i ? 5 : 1), crown + 4], EDGE), rod('head', at, 3, [crown + 4, crown + up], PALE), rod('drives', at, 1.9, [crown + 6, crown + up + 2.5], BRASS)] }),
    rod('gauge', [DIAL_AT, 9], 2.2, [top + 21, top + 34], BRASS),
  ]
  const turned: Turned[] = [
    round('vessel', [[mouth, 0], [wall, 0], [wall, WALL], [mouth, WALL]], STEEL),
    round('head', [[hollow, top], [dome, top], ...arc(dome, DOME, 0, 90).slice(1), ...arc(hollow, DOME - CROWN, 90, 0).slice(0, -1)], HEAD),
  ]

  const facing = (moves: string, [u, z]: Vec2, radius: number, v: number, color: string): Flat => ({ moves, outline: circle([u, z], radius, 48), v, color })
  const dial: Vec2 = [DIAL_AT, top + 44]
  const ray = (moves: string, angle: number, [from, to]: Vec2, wide: number, v: number, color: string): Flat => {
    const [s, k] = [Math.sin(angle), Math.cos(angle)]
    const at = (r: number, w: number): Vec2 => [dial[0] + r * s + w * k, dial[1] + r * k - w * s]
    return { moves, outline: hull([at(from, -wide), at(from, wide), at(to, wide), at(to, -wide)]), v, color }
  }
  const strap = (a: Vec2, b: Vec2, wide: number, v: number, color: string): Flat => ({ moves: 'crane', outline: hull([a, b].flatMap(([u, z]): Vec2[] => [[u - wide, z], [u + wide, z]])), v, color })
  /** Where the slings hold the head, and the hook that they hang from. */
  const [lug, hook] = [dome - 5, top + 76]
  const flats: Flat[] = [
    ...[-1, 1].map((way) => strap([way * lug, top + 13], [way * 4, hook], 1, 4, ROPE)),
    { moves: 'crane', outline: circle([0, hook + 1], 6, 32), v: 5, color: DARK }, { moves: 'crane', outline: box([-11, 11], [hook + 6, hook + 26]), v: 5, color: YELLOW },
    ...[-1, 0, 1].map((i): Flat => ({ moves: 'crane', outline: [[7 * i - 3, hook + 6], [7 * i, hook + 6], [7 * i + 3, hook + 26], [7 * i, hook + 26]], v: 3, color: INK })),
    ...[-1, 1].map((way): Flat => ({ moves: 'crane', outline: box([way * 5 - 0.8, way * 5 + 0.8], [hook + 26, hook + 120]), v: 5, color: ROPE })),
    facing('gauge', dial, DIAL, 6, BRASS), facing('gauge', dial, DIAL - 2.4, 5, WHITE),
    ...Array.from({ length: 6 }, (_, i) => ray('gauge', REST + (REACH * i) / 5, [DIAL - 6, DIAL - 3.2], i === 4 ? 1.2 : 0.5, 4, i === 4 ? RED : INK)),
    ray('needle', REST, [-3, DIAL - 5], 0.8, 3, INK), facing('needle', dial, 2.2, 2, BRASS),
  ]

  const ease = (t: number) => t * t * (3 - 2 * t)
  const moves = ({ start, run, fate, lift = 0, slid = [0, 0] }: Now): Moves => {
    const works = fate !== 'tight' && fate !== 'stuck'
    const full = works ? ease(between(run, 0.05, FULL)) * (1 - ease(between(run, EMPTY, 1))) : 0
    const carried: Placement = { shift: [slid[0], slid[1], lift] }
    const fits = 1 - (1 - between(start, 0.55, 0.95)) ** 3
    const gauge: Placement = { shift: [0, 0, 44 * (1 - fits)], gone: start < 0.55 }
    // The tips of the studs that are nearest the viewer, or the edge of the flange, where the lip stands on it.
    const knock = (places: Vec2[], z: number) => places.map(([u, v]) => ({ at: [u, v, z] as const, hard: run < 0.02 || run > 0.98 ? 0 : Math.max(blow(run, 0.02, 0.3), blow(run, 0.45, 0.3)) }))
    return {
      groups: {
        head: carried, drives: { shift: [slid[0], slid[1], lift + 7 * full] },
        // Once the head is down, the crane lets go of it.
        crane: { shift: [slid[0], slid[1], lift + 130 * ease(between(start, 0, 0.4))], gone: start >= 0.4 },
        gauge, needle: { ...gauge, roll: -REACH * 0.8 * full }, water: { color: mix(WATER, HOT, full) },
      },
      ...(fate === 'tight' && { bangs: knock([[-ring * 0.5, -ring * 0.87], [ring * 0.5, -ring * 0.87]], tip + 2) }),
      ...(fate === 'stuck' && { bangs: knock([[-HALF * 0.5, -HALF * 0.87], [HALF * 0.5, -HALF * 0.87]], face + 8) }),
    }
  }

  const [under, open, shank, nut] = [(scale * head.outside) / 2, (scale * head.hole) / 2, (scale * stud.size) / 2, 11.5]
  const lip = (scale * head.lip) / 2
  const low = face - scale * head.high
  const depth = scale * fit.deep
  const across = (moves: string, outline: Vec2[], color: string): Turned => ({ moves, at: [0, 0], outline, color })
  return {
    name: 'reactor', pieces, turned, flats, hinges: { needle: dial },
    holds: { foot: WALL, low: face, waits: scale * stud.stands.max + OVER, long: scale * fit.thick }, room: { wide: 2 * HALF + 34, deep: 2 * HALF }, fromLeft: [], runs: 'after', moves,
    says: {
      works: { title: 'The head is on', line: 'It is in its seat, and all the nuts go on. The needle climbs to the mark, and nothing leaks.' },
      tight: { title: 'It hangs on the studs', line: 'The tips of the studs are too far off. The head can’t come down, and the crane takes it away again.' },
      stuck: { title: 'It doesn’t reach its seat', line: 'It came down over the studs, but they hold it to one side. Its lip stands on the edge of the bore.' },
    },
    sheet: {
      about: `the reactor vessel with its head on, cut open through two of its ${places} studs`,
      front: { u: [-HALF - 6, HALF + 6], z: [0, crown + 22] },
      also: [
        across('seat', [[hollow, low], [lip, low], [lip, face], [ring - open, face], [ring - open, top], [hollow, top]], HEAD),
        across('seat', [[ring + open, face], [under, face], [under, top], [ring + open, top]], HEAD),
        ...[-1, 1].flatMap((way): Piece[] => [
          { moves: 'studs', shape: { at: [way * ring, 0], radius: shank }, from: face - depth * 0.9, to: tip, color: STUD },
          { moves: 'nuts', shape: { at: [way * ring, 0], radius: nut }, from: top, to: top + 10, holes: [{ at: [way * ring, 0], radius: shank }], color: STEEL },
        ]),
      ],
      mine: [-1, 1].flatMap((way) => [[mouth, ring - shank], [ring + shank, HALF]].map(([a = 0, b = 0]) => ({ u: (way > 0 ? [a, b] : [-b, -a]) as Vec2, z: [WALL, face] as Vec2 })).concat([{ u: (way > 0 ? [ring - shank, ring + shank] : [-ring - shank, shank - ring]) as Vec2, z: [WALL, face - depth] }])),
      names: [
        { text: 'Head', at: [-dome + 6, top + 4] }, { text: 'Lip', at: [-(hollow + lip) / 2, (low + face) / 2] }, { text: 'Vessel', at: [-HALF + 6, (WALL + face) / 2 - 6], mine: true },
        { text: 'Nut', at: [ring + shank + 2.5, top + 5] }, { text: 'Stud', at: [ring, tip - 4] }, { text: 'Bore', at: [mouth + 2, WALL + 6], mine: true },
      ],
      notes: [
        `First the studs go in, all ${places} of them. They are straight, at most ⌀${stud.size}, and end ${stud.stands.min} to ${stud.stands.max} above the flange.`,
        'Then the crane lowers the head over them. As long as it hangs above its seat, it can still move over.',
        'Last, its lip goes into the bore. From there on it can’t move over any more.',
      ],
    },
  }
}
