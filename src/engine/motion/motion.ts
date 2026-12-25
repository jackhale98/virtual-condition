import { featureBounds } from '../bounds/bounds'
import { profileZone } from '../bounds/profile'
import { controlsOn, findFeature, firstSegment, onlySegment } from '../model/lookup'
import type { FeatureState, FimLimit, Made, Part, StepLimit, Vec2 } from '../model/types'
import type { Verdict } from '../judge/judge'
import { stepsOf, type WorstStep } from '../judge/edge'
import { turnedFrames } from '../judge/inspect'
import { indicatorMovement, readingFor, type TurnedFrame, type WorstFim } from '../judge/turned'
import type { WorstPair } from '../judge/worst'
import { type Freedom, stoppedBy } from '../rules/audit'

const ALL: readonly Freedom[] = ['x', 'y', 'z', 'u', 'v', 'w']

export type SeatingStep = {
  /** The datum as written in a frame, such as A or A-B. */
  datum: string
  /** Movements this datum stops that no earlier one did. */
  stops: Freedom[]
  /** Movements still free afterwards, out of six. */
  left: number
}

/** The order the part meets its supports, and what each one takes away. Another `order` is how one of its frames would have it held. */
export function seatingSteps(part: Part, order: readonly string[] = part.seating): SeatingStep[] {
  const stopped = new Set<Freedom>()
  return order.map((datum, i) => {
    // Two holes do more together than each of them does alone.
    const stops = [...stoppedBy(part, order.slice(0, i + 1).flatMap((d) => d.split('-')))].filter((f) => !stopped.has(f))
    stops.forEach((f) => stopped.add(f))
    return { datum, stops, left: ALL.length - stopped.size }
  })
}

type Contact = WorstPair['contacts'][number]

export type ReleaseStep =
  /** The part settles on a flat datum feature. */
  | { kind: 'seat'; datum: string; left: number }
  /** Fixed pins at the player's own virtual condition pass through. */
  | { kind: 'gauge'; diameter: number; left: number }
  /** The worst legal part to go under the screws lies on the player's own. */
  | { kind: 'lay' }
  /** Screws go through it into the worst legal threads, the way those point. `off` is how far from true position they are where they come out on top. */
  | { kind: 'screws'; off: number; margin: number }
  /** Studs go into the worst legal threads and stand where those point. */
  | { kind: 'studs' }
  /** The worst legal head comes down over them, until its lip is about to go in or it hangs on their tips. Then the lip goes in, or stands on the rim. */
  | ({ kind: 'lower' | 'seat-in' } & LowerResult)
  /** The worst legal parts go together. `loose` when they are the loosest pair, not the tightest. */
  | { kind: 'assemble'; loose?: boolean }
  /** The worst legal parts meet. `overlap` is on diameter. */
  | { kind: 'clash'; overlap: number }
  /** A cut through the place that decides the margin. `rim` when that is not where it stopped, because its lip met the rim of the bore first. */
  | { kind: 'section'; margin: number; contacts: Contact[]; rim?: true }
  /** The loosest legal pair, slid from side to side. */
  | ({ kind: 'play' | 'play-section' } & PlayResult)
  /** The worst legal pin, rod or boss, against the opening it has to go into. */
  | ({ kind: 'enter' | 'enter-section' } & EntryResult)
  /** The worst legal hole, against the ring that its axis has to stay in. */
  | ({ kind: 'offset' | 'offset-section' } & OffsetResult)
  /** A pair of gears goes into the worst legal housing. */
  | { kind: 'fit-gears' }
  /** They run, or fail to. Then the distance between them is measured. */
  | ({ kind: 'run' | 'distance' } & DistanceResult)
  /** The worst legal part is put where it is used, or three of them are. */
  | { kind: 'mount' }
  /** One straight pin goes through all three, or stops at the second. Then all of it is cut open. */
  | ({ kind: 'line-up' | 'line-section' } & RowResult)
  /** A beam goes out along the worst legal bore, and lands on its mark or beside it. Then the part is cut open. */
  | ({ kind: 'aim' | 'aim-section' } & AimResult)
  /** Two of the worst legal parts close around what lies between them, or stay open. Then all of it is cut open. */
  | ({ kind: 'shut' | 'shut-section' } & ShutResult)
  /** The worst legal hole, against the thinnest wall allowed around it. */
  | ({ kind: 'wall' | 'wall-section' } & WallResult)
  /** The worst legal edges, side by side. `step` is how far the part stands proud, or sits back when negative. */
  | ({ kind: 'step' | 'step-section' } & StepResult)
  /** Inspection measures several edges of one part where each of them meets something else. */
  | { kind: 'measure'; readings: readonly EdgeReading[] }
  /** The steps at several edges of one part, cut open. The margin is the smallest of theirs. */
  | { kind: 'step-each'; needs: readonly (StepResult & { feature: string })[]; margin: number }
  /** An indicator checks the surface against one frame on the player's drawing. */
  | ({ kind: 'indicate' } & IndicatorReading)
  /** The worst legal surface turns against what touches it. */
  | ({ kind: 'turn' | 'turn-section' } & TurnResult)
  /** The same for several surfaces of one part, each against what it runs in. The margin is the smallest of theirs. */
  | { kind: 'turn-each'; needs: readonly (TurnResult & { feature: string })[]; margin: number }
  /** The worst legal face, on something perfectly flat. */
  | ({ kind: 'gap' | 'gap-section' } & GapResult)
  /** An indicator moves across the worst legal face, while the part stands on its datum. */
  | ({ kind: 'sweep' | 'sweep-section' } & SweepResult)
  /** The worst legal part, in what it has to be thick enough and thin enough for. */
  | ({ kind: 'close' | 'close-section' } & ThicknessResult)
  /** The parts at the two ends of a row go where they belong. */
  | { kind: 'stand' }
  /** The others go in between them, one after the other. The last one stays out if there is no room. Then it is closed, and used, and cut open. */
  | ({ kind: 'fill' | 'shut-lid' | 'shut-lid-section' } & RoomResult)
  /** Parts that center each other go together, one after the other. */
  | { kind: 'nest' }
  /** What is in the middle of them turns, faster and faster. It touches what is around it, or leaves too much room, or neither. Then all of it is cut open. */
  | ({ kind: 'spin-up' | 'spin-up-section' } & GapAround)
  /** What the part belongs to runs, or fails to. */
  | { kind: 'work'; margin: number; needs?: readonly (TurnResult & { feature: string })[] }
  /** A part that works, but that this drawing rejects. `made` is all of it, where the player controls several features. */
  | { kind: 'scrap'; state: FeatureState; made?: Made }
  /** Parts that were turned down before are measured again: how many of them this drawing takes back, and how many really work. */
  | { kind: 'sort'; back: number; fine: number; of: number }

/** `off` is how far a stud is from true position at its tip. `stops` is how high above its seat the head stays, if it does. */
export type LowerResult = { off: number; stops?: number; margin: number }
/** `room` is what is left over in the row. Less than nothing means that they overlap by that much. */
export type RoomResult = { why: 'tight' | 'loose'; room: number; from: number; to: number; margin: number }
/** `narrow` and `wide` are the gap at its narrowest and at its widest. It has to stay between `from` and `to`. */
export type GapAround = { why: 'tight' | 'loose'; narrow: number; wide: number; from: number; to: number; margin: number }
/** How far an edge is out of its true profile, or in when negative, and how far its zone lets it be. */
export type EdgeReading = { feature: string; offset: number; outside: number; inside: number }
export type StepResult = { step: number; allowed: StepLimit; margin: number }
/** `needs` is the smallest perfect opening that this one goes into. */
export type EntryResult = { needs: number; opening: number; margin: number }
/** Play is on diameter. */
export type PlayResult = { clearance: number; limit: number; margin: number }
/** `offset` is how far the axis is from true position. */
export type OffsetResult = { offset: number; limit: number; margin: number }
export type GapResult = { gap: number; limit: number; margin: number }
/** `variation` is how far the indicator moves on its way across. */
export type SweepResult = { variation: number; limit: number; margin: number }
/** `thick` is how thick it is at the place that decides. */
export type ThicknessResult = { thick: number; from: number; to: number; margin: number }
/** `distance` is between two axes that should be `basic` apart, within `limit` either way. */
export type DistanceResult = { distance: number; basic: number; limit: number; margin: number }
/** `fits` is the largest pin that goes through all three. */
export type RowResult = { fits: number; pin: number; margin: number }
/** `miss` is how far from its mark the beam lands. `start` is how much of that is where it leaves the part, and the rest comes from its lean. */
export type AimResult = { miss: number; start: number; limit: number; distance: number; margin: number }
/** `size` is what lies between them, `room` the largest that would fit, `play` how much room this one has across, and `open` how far apart they stay. */
export type ShutResult = { why: 'tight' | 'loose'; size: number; room: number; play: number; limit: number; open: number; margin: number }
export type WallResult = { wall: number; limit: number; margin: number }
/** What was read, against the value in the frame. `itself` is about the surface alone, turned about its own axis. `feature` is there when the player controls several. */
export type IndicatorReading = { over: FimLimit['over'] | 'itself'; reading: number; allowed: number; feature?: string }
/** `movement` is how far the surface moves in and out in one turn, where the need is about. `ring` is the same for any one ring. */
export type TurnResult = FimLimit & { movement: number; ring: number; margin: number }

/** What the stage plays after release. Empty when the drawing is sent back, because no part gets made. */
export function releaseSteps(drawing: Part, featureId: string, verdict: Verdict): ReleaseStep[] {
  const { outcome, margin, worst, rejected } = verdict
  if (outcome === 'sent-back' || margin === undefined || !worst) return []
  const scrap: ReleaseStep[] = rejected ? [{ kind: 'scrap', state: rejected, ...((worst.type === 'leaves-room' || worst.type === 'keeps-gap') && verdict.rejectedPart && { made: verdict.rejectedPart.made }) }] : []
  switch (worst.type) {
    case 'bolts-through':
    case 'assembles': return [...fitSteps(drawing, featureId, outcome === 'jams', margin, worst), ...scrap]
    case 'passes-through': return [...twice('enter', { needs: worst.opening - margin, opening: worst.opening, margin }), ...scrap]
    case 'screws-through': return [
      { kind: 'lay' }, { kind: 'screws', off: Math.max(...worst.pins.map((p) => Math.hypot(...p.ends[0]))), margin }, { kind: 'section', margin, contacts: worst.contacts }, ...scrap,
    ]
    case 'lowers-over':
    case 'seats-in': {
      const jams = outcome === 'jams'
      const off = Math.max(...worst.studs.map((s) => Math.hypot(...s.ends[0])))
      // The first step works in every assembly that gets to the second.
      const [over, seated] = ['lowers-over', 'seats-in'].map((type) => verdict.needs?.find((n) => n.worst.type === type)?.margin)
      const down = (kind: 'lower' | 'seat-in', at: 'lowers-over' | 'seats-in', own: number | undefined): ReleaseStep[] => (own === undefined ? [] : [{ kind, off, margin: own, ...(jams && worst.type === at && { stops: worst.at }) }])
      return [{ kind: 'studs' }, ...down('lower', 'lowers-over', over), ...down('seat-in', 'seats-in', seated), ...(jams ? [] : [{ kind: 'work' as const, margin }]), { kind: 'section', margin, contacts: worst.contacts, ...(jams && worst.type === 'seats-in' && { rim: true as const }) }, ...scrap]
    }
    // A pin by itself is held by the hole it goes into, so there is nothing for it to come to rest on first.
    case 'max-clearance': return [...(pattern(drawing, featureId) ? seats(drawing).slice(0, 1) : []), { kind: 'assemble', loose: true }, ...twice('play', { clearance: worst.clearance, limit: worst.limit, margin }), ...scrap]
    case 'max-offset': return [...seats(drawing), ...twice('offset', { offset: worst.limit - margin, limit: worst.limit, margin }), ...scrap]
    case 'center-distance': {
      const result: DistanceResult = { distance: worst.distance, basic: worst.basic, limit: worst.limit, margin }
      // Inspection holds the part by the datums in the player's own frame, and passes it. Then it has to work.
      return [...seats(drawing, orderOf(drawing, featureId)), { kind: 'fit-gears' }, { kind: 'run', ...result }, { kind: 'distance', ...result }, ...scrap]
    }
    case 'lines-up': {
      const result: RowResult = { fits: worst.pin + margin, pin: worst.pin, margin }
      return [...seats(drawing, orderOf(drawing, featureId)), { kind: 'mount' }, { kind: 'line-up', ...result }, { kind: 'line-section', ...result }, ...scrap]
    }
    case 'aims-at': {
      const result: AimResult = { miss: worst.limit - margin, start: worst.start, limit: worst.limit, distance: worst.distance, margin }
      return [...seats(drawing), { kind: 'mount' }, ...twice('aim', result), ...scrap]
    }
    case 'closes-on': {
      const { why, size, wide, limit, open } = worst
      const result: ShutResult = { why, size, room: why === 'tight' ? size + margin : worst.room, play: Math.max(0, wide - size), limit, open, margin }
      return [...seats(drawing), { kind: 'mount' }, ...twice('shut', result), ...scrap]
    }
    case 'min-wall': return [...seats(drawing), ...twice('wall', { wall: worst.limit + margin, limit: worst.limit, margin }), ...scrap]
    case 'max-gap': return [...seats(drawing).slice(0, 1), ...twice('gap', { gap: worst.limit - margin, limit: worst.limit, margin }), ...scrap]
    case 'max-variation': return [...seats(drawing).slice(0, 1), ...twice('sweep', { variation: worst.limit - margin, limit: worst.limit, margin }), ...scrap]
    case 'thickness-within': return [...seats(drawing).slice(0, 1), ...twice('close', { thick: worst.thick, from: worst.from, to: worst.to, margin }), ...scrap]
    case 'max-step': return [...seats(drawing), ...edgeSteps(worst, margin), ...scrap]
    case 'leaves-room': {
      const { why, room, from, to } = worst
      return [{ kind: 'stand' }, { kind: 'fill', why, room, from, to, margin }, ...twice('shut-lid', { why, room, from, to, margin }), ...scrap]
    }
    case 'keeps-gap': {
      const { why, narrow, wide, from, to } = worst
      return [{ kind: 'nest' }, ...twice('spin-up', { why, narrow, wide, from, to, margin }), ...scrap]
    }
    case 'max-fim': return [...seats(drawing), ...turnSteps(drawing, featureId, worst, margin), ...scrap]
  }
}

/** The datums in the player's own position frame, in its order. */
const orderOf = (drawing: Part, id: string) => controlsOn(drawing, id).find((c) => c.characteristic === 'position')?.segments[0]?.datums.map((d) => d.letter)
const pattern = (drawing: Part, id: string) => { const f = findFeature(drawing, id); return f?.kind === 'cylinders' && f.centers.length > 1 }
const seats = (drawing: Part, order?: readonly string[]) => seatingSteps(drawing, order).map(({ datum, left }): ReleaseStep => ({ kind: 'seat', datum, left }))

/** Seen whole, then cut open. */
function twice<K extends 'spin-up' | 'aim' | 'shut' | 'shut-lid' | 'enter' | 'play' | 'offset' | 'wall' | 'gap' | 'sweep' | 'close', R extends object>(kind: K, result: R) {
  return [{ kind, ...result }, { kind: `${kind}-section` as const, ...result }] as const
}

function turnSteps(drawing: Part, featureId: string, worst: WorstFim, margin: number): ReleaseStep[] {
  const result = turnResult(worst, margin)
  return [...indicated(drawing, featureId, worst), { kind: 'turn', ...result }, { kind: 'turn-section', ...result }]
}

const turnResult = ({ sections, over, limit }: WorstFim, margin: number): TurnResult => ({ over, limit, movement: indicatorMovement(sections, over), ring: indicatorMovement(sections, 'any-one-section'), margin })

const OVER = { circular: 'any-one-section', total: 'whole-surface', cylindricity: 'itself' } as const satisfies Record<TurnedFrame['kind'], IndicatorReading['over']>
/** An indicator checks a surface against each of the frames on it. */
const indicated = (drawing: Part, featureId: string, { sections }: WorstFim) => turnedFrames(drawing, featureId).map(({ kind, value }) =>
  ({ kind: 'indicate', over: OVER[kind], reading: readingFor(kind, sections), allowed: value } as const))

/** What the stage plays where the player controls several surfaces of one shaft. Each is checked by itself, on one part that is the worst in every way at once. */
export function releaseEach(drawing: Part, { outcome, margin, needs = [], rejected, rejectedPart }: Verdict): ReleaseStep[] {
  if (outcome === 'sent-back' || margin === undefined) return []
  const scrap: ReleaseStep[] = rejected && rejectedPart ? [{ kind: 'scrap', state: rejected, made: rejectedPart.made }] : []
  const edges = needs.flatMap(({ feature, margin: own, worst }) => (worst.type === 'max-step' ? [{ feature, own, worst }] : []))
  if (edges.length === needs.length) {
    return [
      ...seats(drawing),
      { kind: 'measure', readings: edges.map(({ feature, worst }) => ({ feature, offset: worst.part.at(worst.at === 'end' ? -1 : 0) ?? 0, ...profileZone(onlySegment(drawing, feature, 'profile-of-a-surface')) })) },
      { kind: 'mount' }, { kind: 'work', margin },
      { kind: 'step-each', needs: edges.map(({ feature, own, worst }) => ({ feature, step: furthestStep(worst), allowed: worst.allowed, margin: own })), margin },
      ...scrap,
    ]
  }
  const surfaces = needs.map(({ feature, margin: own, worst }) => {
    if (worst.type !== 'max-fim') throw new Error(`Several features at once cannot be shown for "${worst.type}" yet`)
    return { feature, own, worst }
  })
  return [
    ...seats(drawing),
    ...surfaces.flatMap(({ feature, worst }) => indicated(drawing, feature, worst).map((step) => ({ ...step, feature }))),
    { kind: 'turn-each', needs: surfaces.map(({ feature, own, worst }) => ({ feature, ...turnResult(worst, own) })), margin },
    ...scrap,
  ]
}

/** The step that leaves the least. */
function furthestStep({ part, against, allowed, at }: WorstStep): number {
  const left = (step: number) => Math.min(allowed.proud - step, allowed.recessed + step)
  return stepsOf(part, against, at).reduce((a, b) => (left(b) < left(a) ? b : a))
}

function edgeSteps(worst: WorstStep, margin: number): ReleaseStep[] {
  const [step, { allowed }] = [furthestStep(worst), worst]
  return [{ kind: 'step', step, allowed, margin }, { kind: 'step-section', step, allowed, margin }]
}

function fitSteps(drawing: Part, featureId: string, jams: boolean, margin: number, worst: WorstPair): ReleaseStep[] {
  const steps: ReleaseStep[] = []
  const [first, ...rest] = seatingSteps(drawing)
  if (first) steps.push({ kind: 'seat', datum: first.datum, left: first.left })

  // Only a tolerance at MMC keeps one boundary that a fixed gauge can stand in for.
  const pattern = findFeature(drawing, featureId)
  const position = controlsOn(drawing, featureId).find((c) => c.characteristic === 'position')
  if (pattern?.kind === 'cylinders' && position && firstSegment(position).modifier === 'M') {
    const { inner, outer } = featureBounds(pattern, firstSegment(position))
    const boundary = pattern.material === 'internal' ? inner : outer
    steps.push({ kind: 'gauge', diameter: boundary.diameter, left: rest.at(-1)?.left ?? first?.left ?? ALL.length })
  }

  steps.push(jams ? { kind: 'clash', overlap: -margin } : { kind: 'assemble' })
  steps.push({ kind: 'section', margin, contacts: worst.contacts })
  return steps
}

export type SectionLine = { through: Vec2; direction: Vec2; members: number[] }

/** Where to cut a pattern so that the contact, and any other member on the same line, can be seen. */
export function sectionLine(centers: readonly Vec2[], contacts: readonly Contact[]): SectionLine {
  const contact = contacts[0]
  const through = contact && centers[contact.index]
  if (!through) throw new Error('A section needs a contact to cut through')
  const [dx, dy] = contact.direction
  const members = centers.flatMap(([x, y], i) =>
    Math.abs((x - through[0]) * dy - (y - through[1]) * dx) < 1 ? [i] : [])
  return { through, direction: contact.direction, members }
}
