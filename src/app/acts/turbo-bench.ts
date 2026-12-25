import type { Vec2 } from '../../engine'
import { AXIS, SCALE, turboDrawn } from '../../parts/turbo'
import type { Point3 } from '../../stage/stage'
import { type PutTogether, putTogether, type TurboPose } from '../../stage/turbo-film'
import { onTurbo, type TurboLook, TurboScenery, wheelAt } from '../../stage/turbo-scenery'
import type { LensView } from '../Lens'
import { mm } from '../words'
import type { CloseUp, Director, Moment, Spot } from './director'
import { offKey, readTurbo, REST, scrapped, shift, sizeKey, skinKey, spansOf, TOGETHER, type TurboLive } from './turbo-live'
import type { TurboPlan, TurboScene } from './types'

const GAP: Spot = { name: 'Gap', where: 'the gap around the wheel, seen from where the air comes in', next: 'place' }

export const turboDirector: Director<TurboScene, TurboLook> = {
  scenery: ({ fit, machine }) => new TurboScenery(fit, machine),
  spots: () => [GAP],
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** How far the lens sees when it shows a whole wheel, and when it shows where an axis is. */
const WHOLE = 1.16
const fine = (value: number) => mm(Number(value.toFixed(3)))
const plus = ([a, b]: Vec2, [c, d]: Vec2): Vec2 => [a + c, b + d]

/** What the lens sees of the gap, looking along the axis at the wheel. */
const gapGlass = (wheel: TurboLive['wheel'], throat: TurboLive['throat'], caption: string, bad: boolean, shown = true): LensView => ({
  kind: 'round', center: throat.at, reach: throat.radius * WHOLE, opening: { at: throat.at, radius: throat.radius }, wheel: { at: wheel.at, radius: wheel.radius }, caption, bad,
  ...(shown && { between: [throat.inner, throat.outer] as const }),
})

/** Letters of what a housing is measured from, on its cut face or on top of it. */
function flagsOf({ fit, letters }: TurboPlan, live: Pick<TurboLive, 'drawn'>, which: 'housing' | 'cover', axis: number, moved = 0): Moment<TurboLook>['flags'] {
  const { drawn } = live
  const spans = spansOf(fit, drawn)
  const { face, middle, other } = letters[which]
  const at = (u: number, up: number): Point3 => onTurbo(u + moved, [0, up], axis)
  const half = ([a, b]: Vec2) => (a + b) / 2
  const housing = which === 'housing'
  const zero = drawn.places[which](0)
  const flange = ((housing ? fit.housing.outside.find((s) => s.to > 0) : fit.cover.outside[0])?.across[0] ?? 0) / 2
  return [
    { letter: face, at: at(zero, SCALE * flange * (housing ? 0.93 : -0.9)) },
    { letter: middle, at: at(housing ? half([spans.housing[0], zero]) : half(spans.register) + 1, (SCALE * (housing ? fit.housing.outside[0]?.across[0] ?? 0 : fit.register.size.min)) / 2) },
    { letter: other, at: at(housing ? spans.bore[0] + (spans.bore[1] - spans.bore[0]) * 0.55 : half(spans.inlet), housing ? (SCALE * fit.bore.size.min) / 2 : (SCALE * (fit.cover.outside.at(-1)?.across[0] ?? 0)) / 2) },
  ]
}

/** Where the rules of the views that are not the player's change something. */
function closeUps(plan: TurboPlan, view: string, live: TurboLive): CloseUp[] | undefined {
  const { fit, others } = plan
  const { look, drawn, seen } = live
  const spans = spansOf(fit, drawn)
  const { axis } = look
  if (view === others.housing) {
    const edge = (SCALE * fit.bore.size.min) / 2
    return [
      { name: 'Its axis', where: 'the axis of the bearing bore', at: onTurbo(spans.bore[1] + 6, seen.axis, axis), slider: offKey(view) },
      { name: 'Its size', where: 'the edge of the bearing bore', at: onTurbo(spans.bore[1] - 6, plus(seen.axis, [0, edge]), axis), slider: sizeKey(view) },
    ]
  }
  if (view === others.cover) {
    const u = shift((spans.inlet[0] + spans.inlet[1]) / 2, spans.cover)
    const edge = (SCALE * (fit.cover.outside.at(-1)?.across[0] ?? 0)) / 2
    return [
      { name: 'Its axis', where: 'the axis of the inlet', at: onTurbo(shift(spans.inlet[1], spans.cover) + 6, seen.axis, axis), slider: offKey(view) },
      { name: 'Its size', where: 'the outside of the inlet', at: onTurbo(u, plus(seen.axis, [0, edge]), axis), slider: sizeKey(view) },
    ]
  }
  if (view !== REST) return undefined
  const turbine = drawn.lengths()[0]
  const body = fit.housing.outside.reduce((low, s) => (s.across[0] < low.across[0] ? s : low))
  return [
    { name: 'Rotor', where: 'the tips of the turbine', at: onTurbo((turbine?.u[0] ?? 0) + 5, [0, turbine?.r[0] ?? 0], axis), slider: skinKey('rotor') },
    { name: 'Housing', where: 'the outside of the housing', at: onTurbo(drawn.places.housing(body.to) - 8, [0, (SCALE * body.across[0]) / 2], axis), slider: skinKey('housing') },
    { name: 'Cover', where: 'the flange of the cover', at: onTurbo(drawn.places.cover(3), [0, (SCALE * (fit.cover.outside[0]?.across[0] ?? 0)) / 2], axis), slider: skinKey('cover') },
  ]
}

function liveMoment({ plan, parts, made, view, factor }: Extract<TurboScene, { mode: 'live' }>, phase: number): Moment<TurboLook> {
  const live = readTurbo(parts, plan, made, view, factor, phase)
  const { fit, others, letters } = plan
  const { look, seen, wheel, throat, gap, drawn } = live
  const { axis } = look
  const spans = spansOf(fit, drawn)
  const all = view === TOGETHER || view === REST
  const close = closeUps(plan, view, live)
  const isHousing = view === fit.spigot.id || view === others.housing

  if (view === fit.wheel.id) {
    const u = wheel.ring?.u ?? (spans.wheel[0] + spans.wheel[1]) / 2
    const journals = drawn.lengths().filter((l) => l.feature && l.feature !== fit.wheel.id)
    return {
      look, view: look.view, spots: [{ name: 'Wheel', where: 'the wheel, seen along its axis', next: 'place' }],
      spot: () => ({ now: onTurbo(spans.wheel[1], wheel.at, axis), home: onTurbo(spans.wheel[1], [0, 0], axis) }),
      lens: () => ({ kind: 'ring', center: [0, 0], reach: wheel.radius + 6, body: { at: wheel.at, radius: wheel.radius }, zone: wheel.ring, caption: wheel.ring ? `moves ${wheel.moves.toFixed(3)}` : 'free to wobble' }),
      flags: journals.map((l, i) => ({ letter: letters.journals[i as 0 | 1], at: onTurbo((l.u[0] + l.u[1]) / 2, [0, l.r[0]], axis) })),
      tie: (note) => (note.about === 'held' ? onTurbo(((journals[0]?.u[0] ?? 0) + (journals[0]?.u[1] ?? 0)) / 2, [0, journals[0]?.r[0] ?? 0], axis) : onTurbo(note.about === 'zone' ? u + 5 : spans.wheel[1] - 3, plus(wheel.at, [0, wheel.radius]), axis)),
    }
  }
  if (all) {
    const from = plan.alone ? shift(0, spans.cover) : 0
    const u = (spans.gap[0] + spans.gap[1]) / 2 + from
    // The place on the wheel that is nearest to the cover, as far as that is up or down.
    const way = throat.at[1] > wheel.at[1] ? -1 : 1
    return {
      look, view: look.view, ...(close && { close }), ...(plan.alone && { flags: flagsOf(plan, live, 'cover', axis, from)?.slice(0, 2) }),
      spot: () => ({ now: onTurbo(u, plus(wheel.at, [0, way * wheel.radius]), axis), home: onTurbo(u, [0, way * wheel.radius], axis) }),
      lens: () => gapGlass(wheel, throat, gap ? `${fine(Math.max(0, gap.narrow))} to ${fine(gap.wide)}` : 'could be anything', gap?.bad ?? false),
      tie: (note) => {
        switch (note.about) {
          case 'shares': return onTurbo((spans.register[0] + spans.register[1]) / 2, [0, drawn.radiusOf(fit.register.id, 0, fit.register.size.min)], axis)
          case 'journals': return onTurbo(drawn.lengths().find((l) => l.feature)?.u[0] ?? 0, [0, 5], axis)
          case 'lengths': return onTurbo(drawn.places.housing(27), [0, SCALE * 28], axis)
          default: return onTurbo(u, plus(throat.at, [0, throat.outer - 1]), axis)
        }
      },
    }
  }
  const own = view !== others.housing && view !== others.cover
  const put = (u: number, at: Vec2): Point3 => onTurbo(isHousing ? u : shift(u, spans.cover), at, axis)
  const [, end] = own ? (isHousing ? spans.spigot : spans.throat) : isHousing ? spans.bore : spans.inlet
  const radius = isHousing ? (SCALE * fit.bore.size.min) / 2 : (SCALE * fit.throat.size.min) / 2
  return {
    look, view: look.view, ...(close && { close }), flags: flagsOf(plan, live, isHousing ? 'housing' : 'cover', axis, isHousing ? 0 : shift(0, spans.cover)),
    spots: [{ name: 'Axis', where: `the axis of the ${isHousing ? 'spigot' : 'throat'}, seen from its end`, next: 'place' }],
    spot: () => ({ now: put(end + 8, seen.axis), home: put(end + 8, seen.from) }),
    lens: () => ({
      kind: 'round', center: [0, 0], reach: 13.5, opening: { at: isHousing ? seen.other : seen.axis, radius }, axis: seen.axis,
      zone: seen.zone === undefined ? undefined : { at: seen.from, radius: Math.max(0.3, seen.zone) }, caption: seen.held ? `${fine(seen.off)} off` : 'free to wander',
    }),
    tie: (note) => {
      if (note.about === 'sides') return isHousing ? put(spans.bore[0] + 14, plus(seen.other, [0, -radius])) : put((spans.register[0] + spans.register[1]) / 2, [0, -(SCALE * fit.register.size.min) / 2])
      if (note.about === 'face') return isHousing ? put(drawn.places.housing(0), [0, -SCALE * 38]) : put((spans.inlet[0] + spans.inlet[1]) / 2, [0, -(SCALE * (fit.cover.outside.at(-1)?.across[0] ?? 0)) / 2])
      return put(own ? (isHousing ? spans.housing[1] + 18 : spans.cover[1] + 12) : end - 4, note.about === 'zone' ? plus(seen.from, [0, seen.zone ?? 0]) : seen.axis)
    },
  }
}

/** The three as the shop made them, in the machine at one moment. */
function lookAt(pose: TurboPose, made: PutTogether, { fit, machine }: TurboPlan, by: number): { look: TurboLook; wheel: TurboLive['wheel']; throat: TurboLive['throat'] } {
  const drawn = turboDrawn(fit, by)
  const times = ([x, y]: Vec2): Vec2 => [by * x, by * y]
  const { thrown } = pose
  const turn = 2 * Math.PI * pose.slow + (machine?.moves({ start: pose.start, run: pose.run, fate: pose.fate }).turn ?? 0)
  const [shaft, cover, offset] = [times(made.at.rotor), times(made.at.cover), times(made.wheel.offset)]
  const wheel = { at: plus(shaft, wheelAt(offset, turn)), radius: drawn.radiusOf(fit.wheel.id, 0, made.wheel.size), moves: 0 }
  const { size = fit.throat.size.min, off = [0, 0] } = made.cover[fit.throat.id] ?? {}
  const radius = drawn.radiusOf(fit.throat.id, 0, size)
  const throat = { at: plus(cover, times(off)), radius, inner: radius - by * fit.gap.to, outer: radius - by * fit.gap.from }
  const base = { by, apart: false, bearings: false, zones: [], axes: [], crate: pose.crate, cut: pose.cut, view: pose.view, shows: 'turbo' as const }
  if (thrown || pose.crate.aside > -1) {
    // One of the three by itself, on its way into the crate.
    const low = { rotor: 46, housing: 66, cover: 86 }[thrown?.part ?? 'rotor']
    const moved = { aside: pose.crate.aside, lift: pose.drop, tip: 1 }
    const spans = spansOf(fit, drawn)
    const back = (which: 'housing' | 'cover') => -(spans[which][0] + spans[which][1]) / 2
    return {
      wheel, throat,
      look: {
        ...base, axis: low, moved,
        ...(thrown?.part === 'rotor' && { rotor: { at: [0, 0] as const, turn: 0, size: thrown.size, offset: times(thrown.offset), hot: 0, cold: 0 } }),
        ...(thrown?.part === 'housing' && { housing: { at: [0, 0] as const, made: thrown.made, from: back('housing') } }), ...(thrown?.part === 'cover' && { cover: { at: [0, 0] as const, made: thrown.made, from: back('cover') } }),
      },
    }
  }
  return {
    wheel, throat,
    look: {
      ...base, axis: AXIS, moved: { aside: pose.machine.aside, lift: 0, tip: 0 },
      rotor: { at: shaft, turn, size: made.wheel.size, offset, hot: pose.hot, cold: pose.cold }, housing: { at: [0, 0], made: made.housing, from: 0 },
      cover: pose.cover < 229 ? { at: cover, made: made.cover, from: pose.cover } : undefined,
      machine: { aside: pose.machine.aside, start: pose.start, run: pose.run, fate: pose.fate },
      ...(pose.band > 0.5 && { band: { ...throat, u: spansOf(fit, drawn).gap, tips: [wheel.at[1] - wheel.radius, wheel.at[1] + wheel.radius] as const, clash: pose.clash } }),
    },
  }
}

function releaseMoment({ timeline, time, plan, parts, by, worst }: Extract<TurboScene, { mode: 'release' }>): Moment<TurboLook> {
  const pose = timeline.poseAt(time)
  const { look, wheel, throat } = lookAt(pose, putTogether(worst, plan.fit), plan, by)
  const there = pose.cover < 1 && pose.cold < 1
  const told = pose.band > 0.5 || pose.run > 0.98
  const bad = told && pose.fate !== 'works'
  const caption = !there ? 'not together yet' : !told ? 'as the shop made it' : worst.why === 'loose' ? `${fine(worst.wide)} at its widest` : worst.narrow < -5e-4 ? 'the blades touch' : `${fine(worst.narrow)} at its narrowest`
  const spans = spansOf(plan.fit, turboDrawn(plan.fit, by))
  const u = (spans.gap[0] + spans.gap[1]) / 2
  return {
    look, view: pose.view, tie: () => undefined, ...(pose.thrown && { spots: [{ name: 'Axis', where: 'where the axis of this part is', next: 'place' }] }),
    spot: () => (Math.abs(pose.machine.aside) > 0.02 || !there ? undefined : { now: onTurbo(u, plus(wheel.at, [0, wheel.radius]), AXIS), home: onTurbo(u, [0, wheel.radius], AXIS) }),
    lens: () => {
      if (!pose.thrown) return gapGlass(wheel, throat, caption, bad && pose.clash > 0.5, told)
      // Where its axis is, past the zone that the player gave it.
      const { off, allowed } = scrapped(pose.thrown, plan, parts)
      const [at, center] = [by * off, [0, 0] as const]
      return { kind: 'round', center, reach: Math.max(1, 1.8 * at), opening: { at: center, radius: 99 }, zone: { at: center, radius: by * allowed }, axis: [0, at], caption: `${fine(off)} off, ${fine(allowed)} allowed` }
    },
  }
}
