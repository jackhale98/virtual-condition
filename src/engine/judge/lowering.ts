import { featureBounds, lmcSize, mmcSize, zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../model/types'
import { threadAxis } from './conform'
import { bestFit, EPSILON, type Fit } from './fit'
import { createRandom } from './random'
import { informedStarts, pushed, requireMatch, type SearchOptions, turnUntilWorst, type WorstPair } from './worst'

/**
 * A part with holes, a head, that comes down over studs standing in the tapped holes of another. A stud stands on the axis
 * of its thread, and leans as far as the thread does. The head is kept level, and the lower its underside is, the lower
 * the part of the studs that is in its holes. Their tips come first, and those are the furthest off.
 */
export type Lowered = {
  threads: CylinderPattern
  frame: Segment
  /** The shortest a thread can be. */
  depth: number
  /** The thickest a stud can be, and the furthest it can stand out. */
  stud: number
  stands: number
  hole: CylinderPattern
  holeFrame: Segment
  /** The thickest the head can be. */
  through: number
  /**
   * For the last of the way down only. From `high` above the face a lip under the head is in the bore, which leaves it no more
   * than `play` across. `shift` is how wide a circle the datum that the threads are measured from can be in, if that is not
   * the bore, and `toward` a way that it can be off without turning the pattern.
   */
  lip?: { high: number; play: number; shift: number; toward: Vec2 }
}

/**
 * `threads` are the tapped holes, and `studs` what stands in them, from the tips down to the face. `shift` is where the datum
 * of the threads is. The movement is that of the head, with its underside `at` this height.
 */
export type WorstLowering = Pick<WorstPair, 'margin' | 'holes' | 'movement' | 'contacts'> & { threads: CylinderState[]; studs: CylinderState[]; shift: Vec2; at: number }

/** The heights that the zone runs between, above the face. */
const spanOf = ({ projected }: Segment, depth: number): readonly [number, number] => (projected === undefined ? [-depth, 0] : [0, projected])

function requireStuds({ threads, hole, lip }: Lowered): void {
  requireMatch(threads, hole)
  if (threads.centers.length < 2) throw new Error('A head on a single stud can always slide into line. That is not judged yet.')
  if (!lip) return
  if (lip.play < 0) throw new Error('The lip has to go into the bore, whatever the studs do')
  // Otherwise turning the head would help it to follow studs that are all off the same way.
  const off = Math.max(...([0, 1] as const).map((k) => Math.abs(threads.centers.reduce((sum, c) => sum + c[k], 0)) / threads.centers.length))
  if (off > 1e-6) throw new Error('The studs have to be all around the bore that the lip goes into')
}

/** Between which two heights of the studs the holes are, with the underside of the head this high. */
const inside = ({ stands, through }: Lowered, height: number): Vec2 => [height, Math.min(stands, height + through)]
/** The heights of the underside that can decide. In between, the room that is left changes in proportion or bends the other way. */
function heights({ stands, through, lip }: Lowered): number[] {
  const top = lip ? Math.min(lip.high, stands) : stands
  return [...new Set([top, Math.min(top, Math.max(0, stands - through)), 0])]
}

/**
 * An axis can cross its zone from one side to the other, and then goes on leaning past the end of it, up to the highest
 * place where a hole goes round it. With the zone as high as the studs, that is nothing. Once the lip is in the bore, the head
 * cannot follow the studs any more, and what they are all off by comes on top.
 */
export function loweringClosedForm(lowered: Lowered): number {
  requireStuds(lowered)
  const { threads, frame, depth, stud, stands, hole, holeFrame, through, lip } = lowered
  const [low, high] = spanOf(frame, depth)
  const top = lip ? Math.min(stands, lip.high + through) : stands
  const reach = zoneDiameter(threads, frame, threads.size.max) * (1 + (2 * Math.max(0, top - high)) / (high - low))
  return featureBounds(hole, holeFrame).inner.diameter - stud - reach - (lip ? Math.max(0, lip.shift - lip.play) : 0)
}

/** How the head can be moved over at one height, where its holes and the studs are this far apart at the bottom and at the top of that. In the bore, its lip stops it. */
const moveOver = ({ threads: { centers }, lip }: Lowered, apart: readonly (readonly Vec2[])[], clearances: readonly number[], free: boolean): Fit =>
  bestFit(apart.flatMap(() => centers), apart.flat(), apart.flatMap(() => clearances), lip && !free ? lip.play / 2 : undefined)

/** Tries studs that cross their zones every way, at every height that could decide, and turns each one to where it does most harm. */
export function searchLowering(lowered: Lowered, { starts = 'informed', count = 3, finestStep = 0.05, seed = 1 }: SearchOptions = {}): WorstLowering {
  requireStuds(lowered)
  const { threads, frame, depth, stud, stands, hole, holeFrame, lip } = lowered
  const { centers } = threads
  const [low, high] = spanOf(frame, depth)
  const radius = zoneDiameter(threads, frame, threads.size.max) / 2
  const sides = [-1, 0, 1]
  const lines = sides.flatMap((a) => sides.map((b) => (z: number) => radius * (a + ((b - a) * (z - low)) / (high - low))))
  const off = (lip?.shift ?? 0) / 2
  const shifts: Vec2[] = lip && off > 0 ? [[lip.toward[0] * off, lip.toward[1] * off], [-lip.toward[0] * off, -lip.toward[1] * off]] : [[0, 0]]
  const carried = Math.max(0, off - (lip?.play ?? 0) / 2)
  const random = createRandom(seed)

  const choices = heights(lowered).flatMap((at) => lines.flatMap((line) => [mmcSize(hole), lmcSize(hole)].flatMap((size) => shifts.map((shift) => {
    const [holePush, clearance] = [zoneDiameter(hole, holeFrame, size) / 2, (size - stud) / 2]
    const levels = [...new Set(inside(lowered, at))]
    // Without any movement the overlap is at most this, but for what the lip lets the head follow.
    return { at, line, size, shift, holePush, clearance, levels, most: Math.max(...levels.map((z) => Math.abs(line(z) + holePush))) + carried - clearance }
  })))).sort((a, b) => b.most - a.most)

  const movedBy = ({ line, shift, holePush, levels, clearance }: typeof choices[number], angles: readonly number[]) =>
    moveOver(lowered, levels.map((z) => angles.map((a): Vec2 => { const push = line(z) + holePush; return [-push * Math.cos(a) - shift[0], -push * Math.sin(a) - shift[1]] })), centers.map(() => clearance), false)

  let worst: { value: number; angles: number[]; choice: typeof choices[number] } | undefined
  for (const choice of choices) {
    if (worst && choice.most <= worst.value) break
    const known = [...informedStarts(centers), centers.map(() => Math.atan2(choice.shift[1], choice.shift[0]))]
    for (const start of [...(starts === 'informed' ? known : []), ...Array.from({ length: count }, () => centers.map(() => random() * 2 * Math.PI))]) {
      const overlap = (a: readonly number[]) => movedBy(choice, a).value
      const now = overlap(start)
      const { angles, value } = now >= choice.most - 1e-9 ? { angles: start, value: now } : turnUntilWorst(start, overlap, finestStep)
      if (!worst || value > worst.value + 1e-9) worst = { value, angles, choice }
      if (starts === 'informed' && worst.value >= choice.most - 1e-9) break
    }
  }
  if (!worst) throw new Error('The search had nowhere to start')

  const { value, angles, choice } = worst
  const { at, line, size, shift, holePush, levels, clearance } = choice
  const { x, y, rotation } = movedBy(choice, angles)
  const standing = (top: number, bottom: number) => angles.map((angle): CylinderState => {
    const on = (z: number): Vec2 => [shift[0] + line(z) * Math.cos(angle), shift[1] + line(z) * Math.sin(angle)]
    return { size: stud, ends: [on(top), on(bottom)] }
  })
  const contacts: WorstPair['contacts'] = []
  centers.forEach(([cx, cy], index) => {
    // From where the stud is to where the hole is, at whichever of its ends leaves less room.
    const [touch] = levels.map((z): Vec2 => {
      const push = line(z) + holePush
      return [x - rotation * cy - push * Math.cos(angles[index] as number) - shift[0], y + rotation * cx - push * Math.sin(angles[index] as number) - shift[1]]
    }).sort((a, b) => Math.hypot(...b) - Math.hypot(...a))
    const far = touch ? Math.hypot(...touch) : 0
    if (touch && far > 0 && far - clearance > value - 1e-4) contacts.push({ index, direction: [-touch[0] / far, -touch[1] / far] })
  })
  return { margin: -2 * value, threads: standing(0, -depth), studs: standing(stands, 0), holes: pushed(angles, size, -holePush), movement: { x, y, rotation }, contacts, shift, at }
}

/** Where these studs, from tip to face, and these holes are apart at two heights. */
const apartAt = ({ stands }: Lowered, studs: readonly CylinderState[], holes: readonly CylinderState[], levels: Vec2) => levels.map((z) => studs.map(({ ends: [tip, face] }, i): Vec2 => {
  const at = (k: 0 | 1) => ((holes[i] as CylinderState).ends[0][k]) - (face[k] + ((tip[k] - face[k]) * z) / stands)
  return [at(0), at(1)]
}))

/** Does every legal head go over the studs in these threads? With a lip, only the last of the way down is asked about. */
export function lowersOver(lowered: Lowered, states: readonly CylinderState[]): boolean {
  const { hole, holeFrame, depth, stands, stud } = lowered
  // Seen from the studs, the least opening every hole leaves is a fixed ring that each of them has to go through.
  const ring = featureBounds(hole, holeFrame).inner.diameter
  const studs = states.map((s): CylinderState => ({ size: stud, ends: [threadAxis(s, depth, stands), threadAxis(s, depth, 0)] }))
  const holes = states.map((): CylinderState => ({ size: ring, ends: [[0, 0], [0, 0]] }))
  return heights(lowered).every((at) => moveOver(lowered, apartAt(lowered, studs, holes, inside(lowered, at)), holes.map(() => (ring - stud) / 2), false).value <= EPSILON)
}

/**
 * How far one head has moved over with its underside at this height. It goes to where its holes clear the studs best. Once
 * its lip is in the bore, it goes only as far toward that as there is play. `value` is how far the worst hole is from clearing
 * its stud, and negative where there is room left. The holes are square.
 */
export function movedOver(lowered: Lowered, studs: readonly CylinderState[], holes: readonly CylinderState[], height: number, free = !lowered.lip || height > lowered.lip.high): Fit {
  return moveOver(lowered, apartAt(lowered, studs, holes, inside(lowered, height)), holes.map((h) => (h.size - lowered.stud) / 2), free)
}

export type WayDown = {
  /** How high above its seat the head stops, if it does. */
  stops: number | undefined
  /** How far it has been moved over, with its underside at this height. */
  moved: (height: number) => Pick<Fit, 'x' | 'y' | 'rotation'>
}

const LEVELS = 48

/** Lets one head down over these studs, from above their tips until it lies on the face or stops. Its holes are square. */
export function wayDown(lowered: Lowered, studs: readonly CylinderState[], holes: readonly CylinderState[]): WayDown {
  const { lip, stands } = lowered
  const goes = (height: number, free?: boolean): boolean => movedOver(lowered, studs, holes, height, free).value <= EPSILON
  const { lip: _, ...bare } = lowered
  const all = [...new Set([...Array.from({ length: LEVELS + 1 }, (__, i) => stands * (1 - i / LEVELS)), ...heights(lowered), ...heights(bare)])].sort((a, b) => b - a)
  let last = stands
  let stops: number | undefined
  for (const height of all) {
    if (goes(height)) {
      last = height
      continue
    }
    // Somewhere between the last height where it still went and this one. The lip stands on the rim of the bore before any of it is inside.
    let [above, below] = [last, height]
    if (lip && below === lip.high && goes(below, true)) above = below
    for (let i = 0; i < 24 && above > below; i++) { const middle = (above + below) / 2; if (goes(middle)) above = middle; else below = middle }
    stops = above
    break
  }
  return { stops, moved: (height) => { const { x, y, rotation } = movedOver(lowered, studs, holes, Math.min(stands, Math.max(0, height))); return { x, y, rotation } } }
}
