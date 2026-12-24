import { type BoreHold, boreHold, controlsOn, type Part, type SizeLimits, wallAround, zoneDiameter } from '../../engine'
import { END, FEET } from '../../parts/rails'
import type { RailLook, RailRest } from '../../stage/rail-scenery'
import { drifted, type RailShape } from '../../stage/rail-shape'
import { axisFrames } from '../../stage/example'
import { restFactor, valueOn } from './plate-body'
import type { RailPlan } from './types'

/** What the as-made rules are varying. */
export type RailView = 'bore' | 'outside' | 'end' | 'feet' | 'outlets'
export const isBoreView = (view: string): boolean => view === 'bore'

/** The one rail that the as-made rules describe. The bore's own two are real sizes, and the rest are shares of what the drawing allows. */
export type RailMade = { size: number; off: number; outside: number; long: number; end: number; feet: number; outlets: number }

/** The bore starts on its true place, so that whoever wants a rail with a thin wall has to make one. */
export const usualRail = ({ body: { bore } }: RailPlan): RailMade => ({ size: (bore.size.min + bore.size.max) / 2, off: 0, outside: 0.5, long: 0.5, end: 1, feet: 0, outlets: 0 })

const span = ({ min, max }: SizeLimits) => max - min
/** What the locked frames and sizes allow on the rest of the rail, in mm, and how much larger each is drawn. */
export function railLimits(part: Part, { body }: RailPlan) {
  const [round, long] = [body.outside.size, part.thickness ?? { min: body.long, max: body.long }]
  const [end, feet] = [valueOn(part, END, 'perpendicularity'), valueOn(part, FEET, 'profile-of-a-surface')]
  return { round, long, end, feet, outlets: body.general, shown: { round: restFactor(span(round) / 2), long: restFactor(span(long)), end: restFactor(end), feet: restFactor(feet), outlets: restFactor(body.general) } }
}

/** What the frame on the bore says about this one: how wide its zone is, how much of that is the bonus, and how thin the wall gets beside it. */
export function readBore(part: Part, feature: string, { size, off }: Pick<RailMade, 'size' | 'off'>, { body }: RailPlan) {
  const hold: BoreHold = boreHold(part, feature)
  const { position } = axisFrames(part, feature)
  const held = position && hold.zone === 'round' && !hold.free.length && hold.square ? position : undefined
  const zone = held && zoneDiameter(body.bore, held, size)
  return { held, zone, state: drifted(size, off), wall: wallAround(body.outside.size.min, drifted(size, off)), any: controlsOn(part, feature).length > 0 }
}

/** The rail where the stage should draw it. */
export function readRailLive(part: Part, feature: string, made: RailMade, view: RailView, plan: RailPlan, shape: RailShape): RailLook {
  const { zone } = readBore(part, feature, made, plan)
  const own = isBoreView(view)
  return {
    shape, axes: own, zone: own && zone !== undefined ? shape.length(zone) / 2 : undefined,
    ...(!own && { rest: restOf(part, made, view, plan) }),
    pose: {
      rail: { bore: own ? shape.drilled(made.size, made.off) : shape.drilled((plan.body.bore.size.min + plan.body.bore.size.max) / 2, 0), foot: own ? 0 : 12, slide: 0, roll: 0, aside: 0, tip: 0 },
      fixture: { aside: 1 }, machine: { aside: 1 }, crate: { aside: 1 }, marks: { axis: 0, end: 0, feet: 0 },
      // Cut open along its axis, or the bore could only be seen at its two ends.
      zone: 1, clash: 0, start: 0, run: 0, fate: 'works', cut: own, view: 0, wide: 0, left: 6,
    },
  }
}

const NONE: RailRest = { round: { by: 0, room: 0 }, long: { by: 0, room: 0 }, end: { by: 0, room: 0 }, feet: { by: 0, room: 0 }, outlets: { by: 0, room: 0 } }
/** The rest of the rail, with only the errors that this view is about. */
function restOf(part: Part, made: RailMade, view: RailView, plan: RailPlan): RailRest {
  const { round, long, end, feet, outlets, shown } = railLimits(part, plan)
  switch (view) {
    case 'outside': {
      const [r, l] = [(shown.round * span(round)) / 4, (shown.long * span(long)) / 2]
      return { ...NONE, round: { by: (2 * made.outside - 1) * r, room: r }, long: { by: (2 * made.long - 1) * l, room: l } }
    }
    case 'end': return { ...NONE, end: { by: made.end * shown.end * end, room: shown.end * end } }
    case 'feet': return { ...NONE, feet: { by: (made.feet * shown.feet * feet) / 2, room: (shown.feet * feet) / 2 } }
    case 'outlets': return { ...NONE, outlets: { by: (made.outlets * shown.outlets * outlets) / 2, room: (shown.outlets * outlets) / 2 } }
    case 'bore': return NONE
  }
}
