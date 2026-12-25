import type { Part, Section, Vec2 } from '../../engine'
import { needleAt } from '../../stage/needle'
import { type ExampleShaft, exampleShaft, lengthOf, LOOSE, shaftDrift, type ShaftMade, shaftParts, spacesOf } from '../../stage/shaft-example'
import { SHAFT_HEIGHTS } from '../../stage/shaft-film'
import type { ShaftLook } from '../../stage/shaft-scenery'
import { extremes, type Piece, type Ring, sectionAt, shaftFactor, type ShaftShape, topOf, turned } from '../../stage/shaft-shape'

/** What the as-made rules are varying: the player's surface, the two journals, or how long everything is. */
export type ShaftView = 'surface' | 'journals' | 'lengths'

/** Where the indicator stands, as a share of the way along the surface. */
const PROBE = 0.8
const STATIONS = [0, 0.25, 0.5, 0.75, 1]
/** How far an end wanders when nothing ties the surface to an axis, in mm on the stage. */
const WANDER = 3.5

/** The factor for one of the other views, where only its own errors are drawn. */
export const partFactor = (room: number): number => shaftFactor(room, 4)

/** The surface as drawn at a share of the way along: its radius, and its center at this moment, sideways and up. */
export function ringOf(shape: ShaftShape, sections: readonly Section[], share: number, off: readonly [Vec2, Vec2], turn: number): { radius: number; center: Vec2 } {
  const { size, offset } = sectionAt(sections, share)
  const at = (k: 0 | 1) => shape.factor * offset[k] + off[0][k] * (1 - share) + off[1][k] * share
  return { radius: shape.reach(size / 2), center: turned([at(0), at(1)], turn) }
}

export type ShaftLive = {
  example: ExampleShaft
  /** What the lens shows at the left end, in the middle and at the right end. */
  rings: readonly { body: { radius: number; center: Vec2 }; zone?: Ring | undefined; moves: number }[]
  look: ShaftLook
}

/** The example shaft where the stage should draw it. Errors are only drawn in the view that says what they are. `only` leaves out every space but that one. */
export function readShaftLive(part: Part, feature: string, made: ShaftMade, view: ShaftView, shape: ShaftShape, phase: number, only?: 'form'): ShaftLive {
  const { plan } = shape
  const { size, runout, lengths } = shaftParts(part, feature)
  const example = exampleShaft(part, feature, made)
  const { hold } = example
  const nominal: Section = { size: plan.reference, offset: [0, 0] }
  const own = view === 'surface'
  const sections = own ? example.sections : [nominal, nominal]
  const off = own ? shaftDrift(hold, WANDER, phase) : [[0, 0], [0, 0]] as [Vec2, Vec2]
  const turn = view === 'lengths' ? 0 : phase
  const body = STATIONS.map((share) => ringOf(shape, sections, share, off, turn))

  const allowed = hold.whole ?? hold.ring
  const { high, low } = extremes(sections)
  const { runout: around, form } = own ? spacesOf(example, shape, off, turn, STATIONS) : {}
  const about = only ? undefined : around
  const shown = about ?? form

  // The journals have a factor of their own.
  const k = partFactor(runout + (size.max - size.min) / 2)
  const radius = (actual: number) => (plan.journal + k * (actual - plan.journal)) / 2
  const journal = lengthOf(size, made.journal)
  const wobble = made.wobble * runout
  const inner = radius(journal) - (k * runout) / 2
  const journals = view === 'journals' ? shape.journals(radius(journal), (k * wobble) / 2) : undefined
  const sleeve = (from: number, to: number) => ({ joined: true, rings: [from, (from + to) / 2, to].map((u): Ring => ({ u, inner, outer: inner + k * runout, center: [0, 0] })) })

  // So have the lengths. The left shoulder stays where it is.
  const [a, b, c, d] = plan.ends
  const kLong = partFactor(lengths.room.surface)
  const [long, short] = [lengths.room.surface, lengths.room.journal].map((r) => r * kLong) as [number, number]
  const [surface, ends] = [(made.long * 2 - 1) * long, (made.ends * 2 - 1) * short]
  const cut = view === 'lengths' ? [a - ends, b, c + surface, d + surface + ends] as const : plan.ends
  const pieces: Piece[] = [...shape.surface(sections, off, cut[2]), ...(journals ?? shape.journals(plan.journal / 2, 0, cut))]

  const at = shape.along(PROBE)
  const under = ringOf(shape, sections, PROBE, off, turn)
  const tip = topOf(under)
  const zeroed = hold.whole !== undefined ? (high + low) / 2 - hold.whole / 2 : sectionAt(sections, PROBE).size / 2 - (hold.ring ?? LOOSE) / 2
  return {
    example,
    rings: ([0, 2, 4] as const).map((i) => {
      if (view === 'journals' && i !== 2) {
        return { body: { radius: radius(journal), center: turned([((i ? -1 : 1) * k * wobble) / 2, 0], turn) }, zone: { u: 0, inner, outer: inner + k * runout, center: [0, 0] }, moves: wobble }
      }
      return { body: body[i] as { radius: number; center: Vec2 }, zone: shown?.rings[i], moves: own ? example.movement : 0 }
    }),
    look: {
      pieces, turn, lift: own ? 0 : SHAFT_HEIGHTS.float, aside: 0, tip: 0, base: { aside: 0 }, crate: { aside: -1 }, mark: 0, short: [], cut: false,
      probe: own ? { u: at, tip, lift: 0, aside: 0, needle: needleAt((tip - shape.reach(zeroed)) / shape.factor, allowed ?? LOOSE), allowed: allowed !== undefined } : undefined,
      touch: undefined,
      zones: view === 'journals' ? [sleeve(a, b), sleeve(c, d)] : [about, form].filter((s) => s !== undefined),
      ends: view === 'lengths'
        ? [[c, long, plan.reference / 2], [a, short, plan.journal / 2], [d + surface, short, plan.journal / 2]].flatMap(([u, room, r]) => [-1, 1].map((side) => ({ u: (u as number) + side * (room as number), radius: (r as number) + 1.4 })))
        : [],
    },
  }
}
