import type { Part, ReleaseStep, Verdict } from '../../engine'
import { formatMm } from '../../drawing/format'
import type { Names } from '../../puzzle/load'
import { mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { type AimLive, type AimView, missBy } from './aim-live'
import type { BuiltMade } from './built-live'
import { builtNotes, builtStepWords } from './built-words'
import type { AimPlan } from './types'

/** What to write on the paper tags beside the part while the player edits. */
export function aimNotes(part: Part, feature: string, made: BuiltMade, plan: AimPlan, view: AimView, { state: { ends: [top, bottom] }, miss, held }: Pick<AimLive, 'state' | 'miss' | 'held'>): Note[] {
  // Whatever else is wrong comes first: a beam that can point anywhere lands nowhere in particular.
  if (view !== 'machine' || !held) return builtNotes(part, feature, made, plan, view === 'machine' ? 'place' : view)
  const lean = missBy([top[0] - bottom[0], top[1] - bottom[1]])
  const times = (plan.distance - plan.depth) / plan.depth
  return [
    { head: `Lands ${mm(missBy(miss))} off its mark`, body: `The ring allows ${mm(plan.limit)}. Of that, ${mm(missBy(top))} is where the beam starts.`, about: missBy(miss) > plan.limit + 1e-6 ? 'loose' : 'zone' },
    { head: lean < 5e-4 ? 'Straight up' : `Leans ${mm(lean)} down here`, body: `The mark is ${Math.round(times)} times as far away as the bore is deep${lean < 5e-4 ? '.' : `, so up there the lean is ${mm(lean * times)}.`}`, about: 'lean' },
  ]
}

/** What the shop writes back after making the worst part the drawing allows. */
export function aimVerdict(verdict: Verdict, { part }: Names, { machine: { says } }: AimPlan): ShopNote {
  const { outcome, worst, margin = 0, score = 0 } = verdict
  if (outcome === 'sent-back') return sentBack(verdict)
  if (worst?.type !== 'aims-at') throw new Error(`This part has no words for "${worst?.type ?? 'nothing'}"`)
  const { limit } = worst
  const miss = mm(limit - margin)
  if (outcome === 'jams') return {
    title: says.tight?.title ?? '', tone: 'bad',
    lines: [`We made the worst ${part} you allow, and it passed inspection.`, `But its beam lands ${miss} from its mark, and the ring only allows ${mm(limit)}.`],
  }
  if (outcome === 'wasteful') return {
    title: 'Good, but wasteful', tone: 'fair',
    lines: [`The beam hits its mark from every ${part} you accept.`, `But inspection scrapped ${scrapShare(score)} of every 100 good ones.`],
  }
  return {
    title: says.works?.title ?? '', tone: 'good',
    lines: [`We made the worst ${part} you allow. Its beam lands ${miss} from its mark.`, margin < 5e-4 ? `The ring allows ${mm(limit)}, so none of that is wasted.` : `The ring allows ${mm(limit)}, so there is ${mm(margin)} to spare.`],
  }
}

/** One line under the picture for each step of the release. */
export function aimStepWords(step: ReleaseStep, names: Names, plan: AimPlan): string {
  const { machine: { says } } = plan
  switch (step.kind) {
    case 'mount': return 'Inspection passes it: the axis is in your zone. So it goes down to the foot of the shaft.'
    case 'aim': return step.margin > -1e-6 ? `The laser goes in. ${step.distance / 1000} m up, its beam lands ${mm(step.miss)} from the middle of the mark, inside the ring.`
      : `The laser goes in. ${step.distance / 1000} m up, its beam lands ${mm(step.miss)} from the middle of the mark, outside the ring.`
    case 'work': return (step.margin > -1e-6 ? says.works : says.tight)?.line ?? ''
    case 'aim-section': return `Cut open along the beam. It starts only ${formatMm(Number(step.start.toFixed(3)))} off. The other ${mm(step.miss - step.start)} come from how the bore leans.`
    case 'scrap': return 'The beam would hit its mark from this one too, but it does not meet your drawing, so it is scrapped.'
    default: return builtStepWords(step, names, plan)
  }
}
