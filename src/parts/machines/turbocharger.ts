import type { Vec2 } from '../../engine'
import type { Casing } from '../casing'
import { AXIS, outletOf, SCALE, turboDrawn, type TurboFit, turboPlaces } from '../turbo'
import { between, blow, box, type Cased, circle, type Flat, hull, type Kit, type Lying, type Moves, type Now, type Piece, type Placement } from './kit'

/** `holds` is what the shops can hold now, as it would stand in a frame, by the feature. `called` is what the drawings call the cover. */
export type TurbochargerSpec = { fit: TurboFit; holds: Readonly<Record<string, number>> }

const [IRON, RUST, STEEL, BRASS, DARK, INK, WHITE, GREEN, HOSE, SILVER, AIR, SMOKE, SPARK] =
  ['#5b6a5e', '#b5653c', '#9aa39f', '#e7be70', '#4f5c52', '#33261f', '#f7f0e0', '#5f8f4e', '#41689a', '#c9ced0', '#f4efe4', '#8d8378', '#f3a63a']
const [REST, REACH] = [(-3 / 4) * Math.PI, 1.5 * Math.PI] as const
/** It is up to speed from the first of these to the second. If the blades touch, that is at the third, and it has stopped by the fourth. */
const [FULL, EMPTY, TOUCH, STOPS] = [0.42, 0.86, 0.4, 0.78] as const
/** How far round the gauge the needle goes, as a share: with all of the boost there should be, and with what is left of it if the gap is too wide. */
const [BOOST, WEAK] = [0.72, 0.24] as const
const [TURNS, STREAKS, PUFFS, SPARKS] = [14, 7, 8, 8] as const

/** The turbocharger of an engine. The exhaust turns the wheel on the left, and the one on the right packs air into the engine. */
export function turbochargerKit({ fit, holds }: TurbochargerSpec): Kit {
  const { gap, play, wheel, spigot, throat, housing } = fit
  const places = turboPlaces(fit)
  const at = places.housing
  const long = (u: number) => SCALE * u
  const near = turboDrawn(fit, SCALE)
  const cover = near.casing('cover')
  const outlet = outletOf(cover)
  if (!outlet) throw new Error('A turbocharger needs a cover with a scroll')

  const turned = (moves: string, outside: readonly Vec2[], inside: readonly Vec2[], color: string, scroll?: Casing['scroll']): Cased =>
    ({ moves, axis: AXIS, color, casing: { outside: outside.map(([u, r]) => ({ u: at(u), r: long(r) })), inside: inside.map(([u, r]) => ({ u: at(u), r: long(r) })), scroll } })
  const solid = (moves: string, u: Vec2, v: Vec2, z: Vec2, color: string): Piece => ({ moves, shape: box(u, v), from: z[0], to: z[1], color })
  const rod = (moves: string, [u, v]: Vec2, radius: number, z: Vec2, color: string, bore = 0): Piece => ({ moves, shape: { at: [u, v], radius }, from: z[0], to: z[1], ...(bore && { holes: [{ at: [u, v], radius: bore }] }), color })

  /** The flange that the turbine housing is clamped to, and the one for the cover: how far out they are, and where the two parts meet. */
  const [left, right] = [housing.outside.find((s) => s.to > 0), housing.outside.findLast((s) => s.to <= housing.long)].map((s) => (s?.across[0] ?? 0) / 2) as [number, number]
  const joint = housing.long
  const pilot = (housing.outside[0]?.across[0] ?? 0) / 2
  const cased: Cased[] = [
    turned('hot', [[-50, 33], [-45, 33], [-45, 28.5], [-24, 29.5], [-15, 39], [-12, 43], [-5, 43], [-5, left], [0, left]], [[-50, 26], [-28, 25.4], [-19, 25], [-12, 33], [-8, 33], [-8, pilot], [0, pilot]], RUST,
      { low: at(-6.5), way: -1, inside: long(35), size: [long(9), long(13)], wall: long(3.8), out: 34 }),
    turned('hot', [[-4, left + 4.5], [4, left + 4.5]], [[-4, left], [4, left]], STEEL),
    turned('band', [[joint - 5, right + 4.5], [joint + 4.6, right + 4.5]], [[joint - 5, right], [joint + 4.6, right]], STEEL),
  ]

  /** The middle of the gauge, across and up, and its radius. */
  const [dial, face]: [Vec2, number] = [[at(27), AXIS + 66], 17]
  const hub = long(28)
  const pieces: Piece[] = [
    solid('stand', [at(-34), at(88)], [-36, 36], [0, 7], IRON),
    rod('gauge', [dial[0], 0], 3, [AXIS + hub - 1.5, dial[1] - face + 3], BRASS), rod('gauge', [dial[0], 0], 6, [AXIS + hub - 1.5, AXIS + hub + 4], BRASS),
    // The hose that takes the air to the engine.
    rod('hose', [outlet.u, outlet.v], outlet.radius + 2.2, [AXIS + outlet.up - 16, AXIS + outlet.up + 20], HOSE, outlet.radius - 3.5),
    rod('hose', [outlet.u, outlet.v], outlet.radius + 3.2, [AXIS + outlet.up - 12, AXIS + outlet.up - 7], STEEL, outlet.radius + 2),
    rod('hot', [at(0), -long(left) - 6], 2.4, [AXIS - 11, AXIS + 11], DARK), rod('band', [at(joint), -long(right) - 6], 2.4, [AXIS - 11, AXIS + 11], DARK),
  ]
  const lying: Lying[] = [
    { moves: 'stand', u: [at(13), at(41)], section: [[-24, 7], [24, 7], [20, 12], [13, AXIS - hub + 9], [-13, AXIS - hub + 9], [-20, 12]], color: IRON },
    // The pipe from the scroll to the gauge.
    { moves: 'gauge', u: [dial[0], places.cover(12)], section: { at: [7, dial[1]], radius: 1.8 }, color: BRASS },
  ]

  const facing = (moves: string, [u, z]: Vec2, radius: number, v: number, color: string): Flat => ({ moves, outline: circle([u, z], radius, 48), v, color })
  /** A mark on the gauge, or its needle: from so far out to so far out, at this angle clockwise from straight up. */
  const ray = (moves: string, angle: number, [from, to]: Vec2, wide: number, v: number, color: string): Flat => {
    const [s, k] = [Math.sin(angle), Math.cos(angle)]
    const on = (r: number, w: number): Vec2 => [dial[0] + r * s + w * k, dial[1] + r * k - w * s]
    return { moves, outline: hull([on(from, -wide), on(from, wide), on(to, wide), on(to, -wide)]), v, color }
  }
  const mouth = places.cover(fit.cover.outside.at(-1)?.to ?? 0)
  const wide = ((fit.cover.outside.at(-1)?.across[0] ?? 0) / 2) * SCALE
  const flats: Flat[] = [
    facing('gauge', dial, face, 6, BRASS), facing('gauge', dial, face - 2.6, 5, WHITE),
    ...Array.from({ length: 11 }, (_, i) => ray('gauge', REST + (REACH * i) / 10, [face - 6.4, face - 3.6], i > 5 && i < 9 ? 1.5 : 0.5, 4, i > 5 && i < 9 ? GREEN : INK)),
    ray('needle', REST, [-3.5, face - 5.5], 0.9, 3, INK), facing('needle', dial, 2.4, 2, BRASS),
    // The air on its way in, and what comes out again.
    ...Array.from({ length: STREAKS }, (_, i): Flat => { const z = AXIS + wide * 0.8 * Math.sin(2.4 * i); const w = 9 + 3 * (i % 3); return { moves: `air${i}`, outline: hull([[mouth + 4, z - 0.7], [mouth + 4, z + 0.7], [mouth + 4 + w, z + 0.7], [mouth + 4 + w, z - 0.7]]), v: 8 + i, color: AIR } }),
    ...Array.from({ length: PUFFS }, (_, i) => facing(`puff${i}`, [mouth + 6, AXIS + 9 * Math.sin(1.9 * i)], 6 + 1.6 * (i % 3), 24 + i, SMOKE)),
    ...Array.from({ length: SPARKS }, (_, i): Flat => {
      const lean = -1.1 + 0.31 * i
      const [s, k] = [Math.sin(lean), Math.cos(lean)]
      const from = 6 + 3 * (i % 3)
      return { moves: `spark${i % 2}`, outline: hull([[mouth + 3 + from * k, AXIS + 22 * s], ...circle([mouth + 3 + (from + 13) * k, AXIS + 22 * s + 13 * s], 1.1, 8)]), v: 40 + i, color: SPARK }
    }),
  ]

  const moves = ({ start, run, fate }: Now): Moves => {
    const touches = fate === 'tight'
    const stops = touches ? STOPS : 0.97
    const [up, down] = [0.34, touches ? 0.28 : 0.14]
    /** How far it has turned, as a share: it speeds up, runs at one speed, and slows down again. */
    const far = (t: number) => (t <= 0 ? 0 : t < up ? t ** 2 / (2 * up) : t < stops - down ? t - up / 2 : t < stops ? stops - (up + down) / 2 - (stops - t) ** 2 / (2 * down) : stops - (up + down) / 2)
    const turn = 2 * Math.PI * TURNS * (far(run) / far(1))
    const ease = (t: number) => t * t * (3 - 2 * t)
    const most = fate === 'loose' ? WEAK : BOOST
    const kept = touches ? 1 - ease(between(run, TOUCH, STOPS)) : 1 - ease(between(run, EMPTY, 1))
    const full = most * ease(between(run, 0.05, FULL)) * kept
    const shiver = full < 0.05 ? 0 : (touches && run > TOUCH ? 0.03 : 0.005) * Math.sin(2 * Math.PI * 40 * run)
    const gone: Placement = { gone: true }
    const speed = between(run, 0.03, 0.2) * kept
    const wrong = touches && run > TOUCH && run < 0.97
    const streak = (i: number): Placement => { const p = 16 * run + i / STREAKS; const age = p - Math.floor(p); return speed < 0.25 ? gone : { shift: [44 * (1 - age) ** 1.4, 0, 0] } }
    /** Smoke out of the way in, or the air that leaks back past the blades. */
    const cloud = (i: number): Placement => {
      const p = 7 * run + i / PUFFS
      const age = p - Math.floor(p)
      if (!wrong || p - age < 7 * TOUCH - 1 + age) return gone
      return { shift: [6 + 34 * age, 0, 26 * age * age] }
    }
    const comes = (from: number, to: number) => (1 - between(start, from, to)) ** 3
    const lowers = (from: number, to: number, high: number): Placement => ({ shift: [0, 0, high * comes(from, to)], gone: start < from + 1e-3 })
    return {
      turn,
      groups: {
        hot: { shift: [-190 * comes(0, 0.5), 0, 0], gone: start < 1e-3 }, band: {}, gauge: lowers(0.4, 0.8, 120), hose: lowers(0.55, 0.95, 120),
        needle: { ...lowers(0.4, 0.8, 120), roll: -REACH * (full + shiver) },
        ...Object.fromEntries(Array.from({ length: STREAKS }, (_, i) => [`air${i}`, streak(i)])),
        ...Object.fromEntries(Array.from({ length: PUFFS }, (_, i) => [`puff${i}`, cloud(i)])),
        ...Object.fromEntries([0, 1].map((i) => [`spark${i}`, wrong && run < STOPS && Math.floor((run - TOUCH) * 60) % 2 === i ? {} : gone])),
      },
      ...(touches && { bangs: [{ at: [places.cover(24), 0, AXIS + long(52)] as const, hard: run < TOUCH ? 0 : blow(run, TOUCH, 0.1) }] }),
    }
  }

  // On its sheet the gap is drawn a little larger, or nobody would see it.
  const sheet = turboDrawn(fit, 5 * SCALE)
  const [center, around, lengths] = [sheet.casing('housing'), sheet.casing('cover'), sheet.lengths()]
  const own = lengths.find((l) => l.feature === wheel.id)
  if (!own) throw new Error('This rotor has no wheel')
  const steps = (['housing', 'cover'] as const).map((which) => { const body = which === 'housing' ? housing : fit.cover; const [list, id] = which === 'housing' ? [body.outside, spigot.id] : [body.inside, throat.id]; const i = list.findIndex((s) => s.feature === id); return [places[which](list[i - 1]?.to ?? body.from), places[which](list[i]?.to ?? 0)] as Vec2 })
  const [held, open] = [sheet.radiusOf(spigot.id, 0, spigot.size.max), sheet.radiusOf(throat.id, 0, throat.size.min)]
  const rings = (u: Vec2, r0: number, r1: number) => [1, -1].map((way) => ({ u, z: [AXIS + Math.min(way * r0, way * r1), AXIS + Math.max(way * r0, way * r1)] as Vec2 }))
  const share = (id: string, round: boolean) => `${round ? '⌀' : ''}${holds[id] ?? 0}`
  return {
    name: 'turbo', pieces, lying, cased, flats, hinges: { needle: dial }, fromLeft: ['hot'], runs: 'after', moves,
    holds: { foot: AXIS, low: AXIS, waits: 0, long: SCALE * fit.rotor.steps.reduce((sum, s) => sum + s.long, 0) }, room: { wide: 236, deep: 80 },
    says: {
      works: { title: 'Full boost', line: 'The needle climbs into the green. The blades run close to the cover all the way round, and never touch it.' },
      tight: { title: 'The blades touch', line: 'At full speed the blades hit the cover. Sparks and smoke come out where the air goes in, and the boost is gone.' },
      loose: { title: 'There is no boost', line: 'It spins up without a sound, but the air slips back over the tips of the blades. The needle hardly moves.' },
    },
    sheet: {
      about: 'the turbocharger put together, cut open along its axis',
      front: { u: [at(-52), mouth + 4], z: [AXIS - long(72), AXIS + long(68)] },
      also: [
        { moves: 'center', axis: AXIS, color: BRASS, casing: center }, { moves: 'cover', axis: AXIS, color: SILVER, casing: around },
        // Last, or the open middle of the housings would cover it.
        { moves: 'rotor', axis: AXIS, color: SILVER, casing: { outside: lengths.flatMap((l) => l.u.map((u, i) => ({ u, r: l.r[i as 0 | 1] }))), inside: [lengths.at(0)?.u[0] ?? 0, lengths.at(-1)?.u[1] ?? 0].map((u) => ({ u, r: 0 })) } },
      ],
      mine: [{ u: own.u, z: [AXIS - own.r[0], AXIS + own.r[0]] }, ...rings(steps[0] as Vec2, held - 2.4, held), ...rings(steps[1] as Vec2, open, open + 2.4)],
      names: [
        { text: 'Turbine', at: [at(-23), AXIS + long(17)] }, { text: 'Bearings', at: [at(36), AXIS - long(12)] },
        { text: 'Wheel', at: [(own.u[0] + own.u[1]) / 2 + 3, AXIS + own.r[0] * 0.7], mine: true }, { text: 'Cover', at: [mouth - 6, AXIS - open - 5] },
      ],
      notes: [
        `The gap around the blades has to stay between ${gap.from} and ${gap.to} on every side while the wheel turns.`,
        `The shaft floats on oil. It has ${play} of play at the wheel, straight across.`,
        `The shops can hold ${share(wheel.id, false)} on the wheel, ${share(spigot.id, true)} on the spigot and ${share(throat.id, true)} on the throat.`,
      ],
    },
  }
}
