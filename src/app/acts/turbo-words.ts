import { gapShares, type GapShares, type Part, type ReleaseStep, type Requirement, type Verdict } from '../../engine'
import type { Kit } from '../../parts/machines/kit'
import type { OnePart } from '../../stage/turbo-film'
import { capital, listed, mm, type Note, scrapShare, sentBack, type ShopNote } from '../words'
import { allOf, type Gap, heldAt, placeOf, REST, scrapped, threeOf, TOGETHER, type TurboNames, wobbleOf } from './turbo-live'
import type { TurboPlan } from './types'

const SIGNS = { M: 'Ⓜ', L: 'Ⓛ' } as const

type Need = Extract<Requirement, { type: 'keeps-gap' }>
/** How far something is off, which is worth a third decimal here. */
const fine = (value: number) => mm(Number(value.toFixed(3)))

/** How far the largest zone of a surface lets its axis go, and how much of that is a bonus. */
function reachOf(part: Part, id: string) {
  const held = heldAt(part, id)
  const own = part.features.find((f) => f.id === id)
  if (!held || own?.kind !== 'cylinders') return undefined
  const ends = [held.reach(own.size.min), held.reach(own.size.max)]
  return { ...held, most: Math.max(...ends), bonus: Math.max(...ends) - Math.min(...ends) }
}

/** What to write on the two paper tags beside the bench. */
export function turboNotes(parts: readonly Part[], plan: TurboPlan, view: string, names: TurboNames, need: Need, gap: Gap | undefined): Note[] {
  const { fit, letters, others } = plan
  const three = threeOf(parts, plan)
  const loose = (what: string, body = 'Nothing on its drawing says where its axis has to be, or not enough.'): Note => ({ head: `The ${what} could be anywhere`, body, about: 'loose' })
  const [left, right] = letters.journals
  switch (view) {
    case fit.wheel.id: {
      const held = wobbleOf(three.rotor, fit)
      const turns: Note = { head: `Turns on ${left} and ${right}`, body: `The two journals lie in the bearings, so the ${names.rotor} turns about the axis through both of them.`, about: 'held' }
      if (!held) return [loose(names.wheel, 'Nothing on the drawing ties the blades to the axis that the shaft turns about.'), turns]
      return [{
        head: `Moves up to ${fine(held.moves)}`, about: 'zone',
        body: `In one turn an indicator on ${held.whole ? `any ring of the blades, and from one ring to the next,` : 'one ring of the blades'} may move by that much. The ${names.wheel} is then ${fine(held.moves / 2)} off its axis.`,
      }, turns]
    }
    case fit.spigot.id:
    case fit.throat.id: {
      const housing = view === fit.spigot.id
      const [part, own, which, other, middle] = housing ? [three.housing, names.spigot, letters.housing, names.bore, 'pilot'] as const : [three.cover, names.throat, letters.cover, names.inlet, 'register'] as const
      const held = reachOf(part, view)
      const beside = placeOf(part, housing ? others.housing : others.cover)
      const far = fine(beside?.reach(0) ?? 0)
      const about: Note = housing ? { head: `The shaft turns in ${which.other}`, body: `The bearings are in ${other} ${which.other}. It may be up to ${far} off the middle of ${middle} ${which.middle}.`, about: 'sides' }
        : { head: `${capital(middle)} ${which.middle} goes over the ${names.spigot}`, body: `That is what centers the ${names.cover}. The ${other} ${which.other} is only for the hose, and may be up to ${far} off.`, about: 'sides' }
      if (!held) return [loose(own), about]
      const measured = held.by !== undefined
      return [{
        head: `Zone ⌀${fine(2 * held.most)} around ${measured ? which.other : which.middle}`, about: 'zone',
        body: `The axis of the ${own} may be up to ${fine(held.most)} off that of the ${measured ? other : middle}. ${measured ? `When the ${other} moves, the zone goes along.` : `When the ${other} moves, the zone stays where it is.`}${held.bonus > 1e-6 ? ` ${SIGNS[held.modifier ?? 'M']} gives ${fine(held.bonus)} of that, at its ${(held.modifier === 'L') === housing ? 'largest' : 'smallest'}.` : ''}`,
      }, about]
    }
    case others.housing:
    case others.cover: {
      const housing = view === others.housing
      const [part, which, name, middle] = housing ? [three.housing, letters.housing, names.bore, 'pilot'] as const : [three.cover, letters.cover, names.inlet, 'register'] as const
      const reach = placeOf(part, view)?.reach(0) ?? 0
      return [
        { head: `Zone ⌀${fine(2 * reach)} around ${which.middle}`, about: 'zone', body: `The axis of the ${name} may be up to ${fine(reach)} off the middle of ${middle} ${which.middle}. It is not yours to change.` },
        housing ? { head: `Square to face ${which.face}`, about: 'face', body: `It leans by no more than a hundredth, and the seat for the ${names.cover} is square to it. So only where it is matters here.` }
          : { head: 'For the hose', about: 'face', body: `The hose from the air filter goes over it. It bends, so it does not mind where the ${name} is.` },
      ]
    }
    case REST: return [
      { head: 'The general note', about: 'lengths', body: `Whatever has no frame of its own stays within half of ${fine(fit.rotor.general)} on the ${names.rotor}, and half of ${fine(fit.housing.general)} on the housings. Nothing runs close to it.` },
      { head: `Journals ${left} and ${right}`, about: 'journals', body: `They run true, within a few thousandths. The room around them is the play: ${fine(fit.play)} at the ${names.wheel}, straight across.` },
    ]
    case TOGETHER: {
      if (!gap) {
        const which = !wobbleOf(three.rotor, fit) ? names.wheel : !heldAt(three.housing, fit.spigot.id) ? names.spigot : names.throat
        return [loose(which, 'As long as nothing on its drawing says where it has to be, there is no saying what the gap will be.')]
      }
      const shares = gapShares(need, new Map(parts.map((p) => [p.id, p])))
      return [
        { head: `Gap ${fine(Math.max(0, gap.narrow))} to ${fine(gap.wide)}`, about: 'room', body: `${gap.narrow < -5e-4 ? `The ${names.wheel} would touch, and go ${fine(-gap.narrow)} into the ${names.cover}.` : `That is the least and the most of it while the ${names.wheel} turns, with the shaft anywhere in its play.`} It may be ${fine(need.from)} to ${fine(need.to)}.` },
        { head: 'What each may take of it', about: 'shares', body: `${sharesInWords(shares, names)} In the middle of everything the gap is ${fine(shares.middle)}.` },
      ]
    }
    default: throw new Error(`There is no view called "${view}" of a turbocharger`)
  }
}

/** Every share of the gap, in the order in which the parts go together. */
function sharesInWords({ size, play, wheel, links }: GapShares, names: TurboNames): string {
  const [first, last] = [links[0], links.at(-1)]
  const detour = [...(first?.detour ? [`the ${names.bore} ${fine(first.detour)}`] : []), ...(last?.detour ? [`the ${names.inlet} ${fine(last.detour)}`] : [])]
  return `Sizes ${fine(size)}, play ${fine(play)}, ${names.wheel} ${fine(wheel)}, ${names.spigot} ${fine(first?.own ?? 0)}, ${names.cover} on it ${fine(last?.fit ?? 0)}, ${names.throat} ${fine(last?.own ?? 0)}${detour.length ? `, and ${listed(detour)}, which your frames leave out` : ''}.`
}

/** What the rule on a page of the handbook does to the gap. */
export function gapWords(size: number, off: number, { narrow, wide }: Pick<Gap, 'narrow' | 'wide'>, { from, to }: Pick<Need, 'from' | 'to'>): string {
  const wrong = narrow < from - 1e-6 ? `, and it needs at least ${fine(from)}` : wide > to + 1e-6 ? `, and only ${fine(to)} is allowed` : `. Anything from ${fine(from)} to ${fine(to)} is allowed`
  return `At ⌀${mm(size)} the opening may be ${fine(off)} off. The gap is then ${fine(narrow)} on one side and ${fine(wide)} on the other${wrong}.`
}

/** What the shop writes back after making the worst of all three that the drawings allow. */
export function turboVerdict(verdict: Verdict, plan: TurboPlan, parts: readonly Part[], need: Need, names: TurboNames, machine: Kit, thrown: OnePart | undefined): ShopNote {
  const { outcome, worst, margin = 0, score = 0 } = verdict
  const { fit } = plan
  if (outcome === 'sent-back') return sentBack(verdict, (hit) => (hit.feature === fit.wheel.id ? names.rotor : hit.feature === fit.spigot.id ? names.housing : hit.feature === fit.throat.id ? names.cover : undefined))
  if (worst?.type !== 'keeps-gap') throw new Error(`A turbocharger has no words for "${worst?.type ?? 'nothing'}"`)
  const { says, name } = machine
  const shares = gapShares(need, new Map(parts.map((p) => [p.id, p])))
  const [first, last] = [shares.links[0], shares.links.at(-1)]
  if (outcome === 'jams') {
    const [narrow, wide] = [Number(worst.narrow.toFixed(3)), Number(worst.wide.toFixed(3))]
    const why: string[] = []
    if (first?.detour) why.push(`${fine(first.detour)} of that is there because the ${names.spigot} is not measured from the ${names.bore}, where the shaft turns.`)
    if (last?.detour) why.push(`${fine(last.detour)} of that is there because the ${names.throat} is measured from the ${names.inlet}, and not from what centers the ${names.cover}.`)
    const three = threeOf(parts, plan)
    const extra = ([[three.housing, fit.spigot.id, names.spigot], [three.cover, fit.throat.id, names.throat]] as const).find(([part, id]) => (reachOf(part, id)?.bonus ?? 0) > 1e-6)
    if (!why.length && extra) why.push(`${SIGNS[reachOf(extra[0], extra[1])?.modifier ?? 'M']} let the ${extra[2]} be ${fine(reachOf(extra[0], extra[1])?.bonus ?? 0)} further off, just when its size had already used up its share.`)
    return {
      title: says[worst.why]?.title ?? '', tone: 'bad',
      lines: [
        `Inspection passed all three parts. The ${names.wheel} is ${fine(shares.wheel)} off its axis, the ${names.spigot} ${fine(first?.own ?? 0)} and the ${names.throat} ${fine(last?.own ?? 0)}, and all of it adds up.`,
        worst.why === 'tight' ? `At its narrowest the gap ${narrow <= 0 ? `would be ${narrow < 0 ? `${fine(-narrow)} less than nothing` : 'nothing'}` : `is ${fine(narrow)}`}, and it needs ${fine(need.from)}.` : `At its widest the gap is ${fine(wide)}, and only ${fine(need.to)} is allowed.`,
        ...why.slice(0, 1),
      ],
    }
  }
  if (outcome === 'wasteful') {
    const what = !thrown ? '' : thrown.part === 'rotor' ? `The ${names.wheel} on this ${names.rotor}` : thrown.part === 'housing' ? `The ${names.spigot} on this ${names.housing}` : `The ${names.throat} in this ${names.cover}`
    const wrong = thrown && scrapped(thrown, plan, parts)
    return {
      title: `The ${name} works, but it is wasteful`, tone: 'fair',
      lines: [
        `Whatever the shops make to your drawings, there is boost and nothing touches.`,
        `But in ${scrapShare(score)} of every 100 good sets, at least one part was scrapped.${wrong ? ` ${what} is ${fine(wrong.off)} off, which would have been fine. You allow ${fine(wrong.allowed)}.` : ''}`,
      ],
    }
  }
  return {
    title: says.works?.title ?? '', tone: 'good',
    lines: [
      `With the worst parts you allow, the gap stays between ${fine(shares.middle - allOf(shares))} and ${fine(shares.middle + allOf(shares))}.`,
      margin < 5e-4 ? 'That is all that is allowed, so no good part is wasted.' : `That leaves ${fine(margin)} to spare.`,
    ],
  }
}

/** One line under the picture for each step of the release. */
export function turboStepWords(step: ReleaseStep, names: TurboNames, machine: Kit): string {
  const { says } = machine
  switch (step.kind) {
    case 'nest': return `The shaft goes through the bearings, the ${names.wheel} goes onto its end, and the ${names.cover} over that. All three are as far off as your drawings allow, and all the same way.`
    case 'spin-up': return says[step.margin > -1e-6 ? 'works' : step.why]?.line ?? ''
    case 'spin-up-section': {
      if (step.margin > -1e-6) return `Cut open, with the gap drawn larger. The tips of the blades have to end in the blue band, and they do${step.margin < 5e-4 ? ', just' : ''}.`
      return step.why === 'tight' ? `Cut open, with the gap drawn larger. The tips of the blades are ${fine(-step.margin)} past the blue band that they have to end in.`
        : `Cut open, with the gap drawn larger. The tips of the blades end ${fine(-step.margin)} short of the blue band, so the air slips back over them.`
    }
    case 'scrap': return 'This one would work in any turbocharger, but it does not meet your drawing, so it is scrapped.'
    default: throw new Error(`There are no words for "${step.kind}" on a turbocharger`)
  }
}
