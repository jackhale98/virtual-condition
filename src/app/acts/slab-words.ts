import { controlsOn, flatWidth, type Part, type ReleaseStep, requireFeature, type SlabState, type Verdict, type WorstThickness } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import type { Kit } from '../../parts/machines'
import { type SlabBody, turnsOver } from '../../stage/slab-shape'
import { mm, type Note, scrapShare, sentBack, seatWords, type ShopNote } from '../words'
import { type PlateLetters, plateNotes } from './plate-body'
import { isPlate, slabHeld, slabLimits, type SlabMade, type SlabView } from './slab-live'

/** `letter` is the datum face, and `called` is what the part is. */
export type SlabPlan = { body: SlabBody; letter: string; /** Of a part made from pieces, which has more than one face that is a datum. */ letters?: PlateLetters | undefined; called: string; /** Nothing over the part, so it can be drawn larger. */ alone?: boolean; /** What the part works in. */ machine?: Kit | undefined }

const range = (heights: readonly number[]) => Math.max(...heights) - Math.min(...heights)
/** How thick it is where its middle is, and how far its face varies the way that matters on this part. */
const readings = ({ face, back }: SlabState) => ({ thick: Math.abs((back[2] ?? 0) - (face[2] ?? 0)), bows: flatWidth(face), varies: range(face) })

/** What to write on the paper tags beside the part while the player edits. */
export function slabNotes(part: Part, feature: string, made: SlabMade, { body, letter, letters = {}, called }: SlabPlan, view: SlabView): Note[] {
  if (isPlate(view)) return plateNotes(part, view, letters)
  const limits = slabLimits(part, feature)
  if (view === 'bottom') return [{ head: `Flat within ${formatMm(limits.arch)}`, body: `Face ${letter} stays between two flat planes this far apart. It is what the rest is measured from.`, about: 'face' }]
  if (view === 'outside') {
    return [{ head: `⌀${formatMm(limits.round.min)} to ⌀${formatMm(limits.round.max)}`, body: `Its axis stays in a ⌀${formatMm(limits.lean)} pin that stands square on face ${letter}.`, about: 'outline' }]
  }
  const { size } = requireFeature(part, feature, 'slab')
  const { flat, middle, parallel, tilt, bow, most } = slabHeld(part, feature, made)
  const cover = body.form === 'cover'
  const at = `At ${formatMm(made.size)} thick`
  const controls = controlsOn(part, feature)
  if (cover) {
    const bows = bow < 5e-4 ? `${at} its face has to be perfectly flat.` : `${at} its face may bow by ${formatMm(bow)}.`
    const inside = (body: string): Note => ({ head: `Never past ${formatMm(most)} thick`, body, about: 'boundary' })
    if (middle) {
      const extra = middle.modifier === 'M' ? size.max - made.size : 0
      return [
        { head: `Middle within ${formatMm(middle.value + extra)}`, body: `${extra > 5e-4 ? `${formatMm(middle.value)} stated + ${formatMm(extra)} bonus. ` : ''}Beside the thickness, this frame holds the plane halfway through the ${called}, not the face.`, about: 'zone' },
        inside(`Rule #1 no longer counts, so the whole ${called} may bend past ${formatMm(size.max)}.`),
      ]
    }
    if (flat) return [{ head: `Flat within ${formatMm(flat.value)}`, body: `The whole face stays between two flat planes this far apart. ${bows}`, about: 'zone' }, inside(`Rule #1 still counts. It keeps the ${called} between two planes ${formatMm(size.max)} apart.`)]
    return [inside(`Rule #1: the whole ${called} fits between two flat planes this far apart, so the thickness limits its shape too.`), { head: bow < 5e-4 ? 'Perfectly flat' : `May bow by ${formatMm(bow)}`, body: `${at} that is all the room Rule #1 leaves. A thinner ${called} has more.`, about: 'lean' }]
  }
  const tilts: Note = { head: tilt < 5e-4 ? 'Perfectly level' : `One side ${formatMm(tilt)} higher`, body: `${flat ? 'A flat face can still tilt. ' : ''}${at} only the thickness holds it, ${formatMm(size.min)} to ${formatMm(size.max)} everywhere.`, about: 'lean' }
  if (parallel) {
    return [
      { head: `Parallel within ${formatMm(parallel.value)}`, body: `The top stays between two planes this far apart, both parallel to ${letter}. Tilt and bow share that room.`, about: 'zone' },
      { head: `${formatMm(size.min)} to ${formatMm(size.max)} thick`, body: 'The two planes can be anywhere between these limits.', about: 'lengths' },
    ]
  }
  if (controls.some((c) => c.characteristic === 'parallelism')) {
    const bare = controls.some((c) => c.characteristic === 'parallelism' && !c.segments.some((s) => s.datums.length))
    return [{ head: bare ? 'Parallel to nothing' : 'Not held yet', body: bare ? 'The frame names no other face, so it says nothing about the direction.' : `This frame does not hold the top parallel to ${letter}.`, about: 'loose' }, tilts]
  }
  if (middle) return [{ head: `Middle within ${formatMm(middle.value)}`, body: `Beside the thickness, this frame holds the plane halfway through the ${called}. That plane can tilt too.`, about: 'zone' }, tilts]
  return flat ? [{ head: `Flat within ${formatMm(flat.value)}`, body: 'The top stays between two planes this far apart, but they can tilt along with it.', about: 'zone' }, tilts] : [tilts]
}

/** What the shop writes back after making the worst part the drawing allows. */
export function slabVerdict(verdict: Verdict, drawing: Part, feature: string, { part, mate }: Names, machine?: Kit): ShopNote {
  const { outcome, margin = 0, worst, score = 0, rejected } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type === 'thickness-within') return closedVerdict(verdict, worst, part, machine)
  if (worst?.type !== 'max-gap' && worst?.type !== 'max-variation') throw new Error(`A cover or a spacer has no words for "${worst?.type ?? 'nothing'}"`)
  const gap = worst.type === 'max-gap'
  const { limit, state } = worst
  const [made, exact] = [readings(state), margin < 5e-4]
  const spoiled = `But inspection scrapped ${scrapShare(score)} of every 100 good ones.`
  const bad = rejected?.kind === 'slab' ? readings(rejected) : undefined
  const turning = machine ? `as the ${part} turns` : 'across the top'
  if (gap) {
    if (outcome === 'jams') {
      return {
        title: machine?.says.leaks?.title ?? `Gap too wide by ${mm(-margin)}`, tone: 'bad',
        lines: [`We made this ${part} to your drawing. It is ${mm(made.thick)} thick, and its face bows by ${mm(made.bows)}.`, machine ? `Set down on the ${mate}, it leaves a gap of ${mm(made.bows)} at its ends. Only ${mm(limit)} is allowed.` : `The ${mate} rests on its middle and leaves a gap of ${mm(made.bows)} at the rim. Only ${mm(limit)} is allowed.`],
      }
    }
    if (outcome === 'wasteful') {
      return { title: 'Seals, but wasteful', tone: 'fair', lines: [`Every ${part} you accept closes well enough on the ${mate}.`, `${spoiled}${bad ? ` This one is ${mm(bad.thick)} thick and bows by ${mm(bad.bows)}. It seals, yet your drawing does not allow it.` : ''}`] }
    }
    return { title: machine?.says.works?.title ?? 'It seals', tone: 'good', lines: [`We made the worst ${part} you allow. Its face bows by ${mm(made.bows)}.`, exact ? `That leaves exactly the ${mm(limit)} gap that is allowed, and no good ${part} is wasted.` : `The gap could be ${mm(margin)} wider.`] }
  }
  if (outcome === 'jams') {
    const flat = controlsOn(drawing, feature).some((c) => c.characteristic === 'flatness')
    return {
      title: machine?.says.shakes?.title ?? `Uneven by ${mm(-margin)} too much`, tone: 'bad',
      lines: [
        `We made this ${part} to your drawing. ${flat && made.bows < 5e-4 ? 'Its top is perfectly flat, but one side' : 'One side'} is ${mm(made.varies)} thicker than the other.`,
        `The ${mate} moves ${mm(made.varies)} ${turning}, and only ${mm(limit)} is allowed.`,
      ],
    }
  }
  if (outcome === 'wasteful') {
    return { title: 'Even, but wasteful', tone: 'fair', lines: [`Every ${part} you accept is even enough.`, `${spoiled}${!bad ? '' : machine ? ` This one is ${mm(bad.thick)} thick and ${mm(bad.varies)} uneven. It works, yet your drawing does not allow it.` : ` On this one the ${mate} moves ${mm(bad.varies)}. That is fine, yet your drawing does not allow it.`}`] }
  }
  return { title: machine?.says.works?.title ?? 'Even all over', tone: 'good', lines: [`We made the worst ${part} you allow, and the ${mate} moves ${mm(made.varies)} ${turning}.`, exact ? `That is all that is allowed, and no good ${part} is wasted.` : `That leaves ${mm(margin)} to spare.`] }
}

/** The same for how thick it is. */
function closedVerdict({ outcome, margin = 0, score = 0, rejected }: Verdict, { thick, from, to }: WorstThickness, part: string, machine: Kit | undefined): ShopNote {
  const bad = rejected?.kind === 'slab' ? readings(rejected) : undefined
  if (outcome === 'jams') {
    const over = thick > to
    return {
      title: machine?.says[over ? 'tight' : 'loose']?.title ?? `Too ${over ? 'thick' : 'thin'} by ${mm(-margin)}`, tone: 'bad',
      lines: [`We made this ${part} to your drawing. It is ${mm(thick)} thick.`, `It has to be ${mm(from)} to ${mm(to)} thick everywhere, so this one is ${mm(-margin)} too ${over ? 'thick' : 'thin'}.`],
    }
  }
  if (outcome === 'wasteful') {
    return { title: 'Right, but wasteful', tone: 'fair', lines: [`Every ${part} you accept is thick enough, and none is too thick.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.${bad ? ` This one is ${mm(bad.thick)} thick and ${mm(bad.varies)} uneven. It works, yet your drawing does not allow it.` : ''}`] }
  }
  return { title: machine?.says.works?.title ?? 'Right all over', tone: 'good', lines: [`We made the worst ${part} you allow. It is ${mm(thick)} thick, and ${mm(from)} to ${mm(to)} is allowed.`, `No good ${part} is wasted.`] }
}

/** One line under the live example on a page of the handbook. */
export function slabExampleWords(part: Part, feature: string, made: SlabMade, { body, called, letter }: SlabPlan): string {
  const { flat, middle, parallel, tilt, bow } = slabHeld(part, feature, made)
  if (body.form === 'cover') {
    const at = `At ${formatMm(made.size)} thick`
    if (bow < 5e-4) return `${at} the ${called} has to be perfectly flat, because Rule #1 leaves it no room to bend.`
    if (flat && Math.abs(bow - flat.value) < 5e-4) return `${at} the face may bow by ${formatMm(bow)}, which is all that the frame allows.`
    return middle ? `${at} the ${called} may bend by ${formatMm(bow)}.` : `${at} the face may bow by ${formatMm(bow)}. Any more, and Rule #1 would stop it.`
  }
  const now = made.tilt * tilt
  if (parallel) return `One side is ${formatMm(Number(now.toFixed(3)))} higher than the other. The frame allows ${formatMm(parallel.value)}, measured from ${letter}.`
  return `One side is ${formatMm(Number(now.toFixed(3)))} higher than the other. Only the thickness limits that.`
}

/** One line under the picture for each step of the release. */
export function slabStepWords(step: ReleaseStep, names: Names, { body, letter, machine }: SlabPlan): string {
  const { part, mate } = names
  const over = (margin: number, much: string, exact: string, spare: string) => (margin < -1e-6 ? much : margin < 5e-4 ? exact : spare)
  switch (step.kind) {
    case 'seat': return turnsOver(body) ? `The ${part} is turned over and set down on the ${mate}, on face ${letter}. It is fixed in ${6 - step.left} of its 6 movements.` : body.form === 'cover' ? `The ${mate} comes down on face ${letter}. The ${part} is fixed in ${6 - step.left} of its 6 movements.` : seatWords(step, names)
    case 'work': return machine?.says[step.margin > -1e-6 ? 'works' : body.form === 'cover' ? 'leaks' : 'shakes']?.line ?? ''
    case 'close': return machine?.says[step.margin > -1e-6 ? 'works' : step.thick > step.to ? 'tight' : 'loose']?.line ?? `It is ${mm(step.thick)} thick. It has to be ${mm(step.from)} to ${mm(step.to)}.`
    case 'close-section': return over(step.margin, `Cut open. It is ${mm(step.thick)} thick, which is ${mm(-step.margin)} too ${step.thick > step.to ? 'thick' : 'thin'}.`, `Cut open. It is ${mm(step.thick)} thick, just what is allowed.`, `Cut open. It could be ${mm(step.margin)} ${step.to - step.thick < step.thick - step.from ? 'thicker' : 'thinner'}.`)
    case 'gap': return turnsOver(body) ? `It rests on the highest place of its face, and no bolt is in yet. The widest gap is ${mm(step.gap)}, and ${mm(step.limit)} is allowed.` : `The ${mate} rests on the highest place. The widest gap is ${mm(step.gap)}, and ${mm(step.limit)} is allowed.`
    case 'gap-section': return over(step.margin, `Cut open. The gap is ${mm(-step.margin)} too wide.`, 'Cut open. The gap is exactly as wide as allowed.', `Cut open. The gap could be ${mm(step.margin)} wider.`)
    case 'sweep': return `${machine ? `The ${part} turns under the ${mate}, which` : `The ${mate} goes from one side to the other and`} moves ${mm(step.variation)}. Only ${mm(step.limit)} is allowed.`
    case 'sweep-section': return over(step.margin, `Cut open. The high side is ${mm(-step.margin)} too high.`, 'Cut open. The top uses all the room there is.', `Cut open. There is ${mm(step.margin)} to spare.`)
    case 'scrap': return `This ${part} works too, but it does not meet your drawing, so it is scrapped.`
    default: throw new Error(`There are no words for "${step.kind}" on a cover or a spacer`)
  }
}
