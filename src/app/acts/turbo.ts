import { type Part, releaseSteps, type Verdict } from '../../engine'
import { isKit } from '../../parts/machines'
import { SCALE, turboOf } from '../../parts/turbo'
import type { Puzzle } from '../../puzzle/load'
import { makeTurboFilm, onePart, type OnePart } from '../../stage/turbo-film'
import { capital } from '../words'
import { heldAt, REST, readTurbo, TOGETHER, turboFactor, type TurboNames, turboPlan, turboSliders, usualTurbo } from './turbo-live'
import { turboNotes, turboStepWords, turboVerdict } from './turbo-words'
import type { Act } from './types'

const spoken = (id: string) => id.replaceAll('-', ' ')

/** The player controls three parts that center each other, and the gap between the first and the last of them has to be right. */
export function turboAct({ problem, machine }: Puzzle): Act {
  const need = problem.requirements.find((r) => r.type === 'keeps-gap')
  const owned = [{ ...problem.player, reference: problem.reference }, ...problem.also ?? []]
  const usual = owned.map((o) => o.reference)
  const fit = need && turboOf(need, (id) => [...usual, ...problem.parts].find((p) => p.id === id))
  if (!need || !fit || !machine || !isKit(machine)) throw new Error('This bench shows a turbocharger, with a wheel that turns inside two housings')
  const plan = turboPlan(fit, usual, machine)
  const [spigot, throat] = need.through.map((c) => c.to) as [string, string]
  const names: TurboNames = {
    rotor: spoken(need.turns.part), housing: spoken(need.through[0]?.part ?? ''), cover: spoken(need.through[1]?.part ?? ''),
    wheel: spoken(fit.wheel.id), spigot: spoken(spigot), throat: spoken(throat), bore: spoken(plan.others.housing), inlet: spoken(plan.others.cover),
  }
  // Short enough for a row of tabs: a bearing bore is just a bore there.
  const labels = Object.fromEntries(Object.entries(names).map(([k, v]) => [k, capital(v.split(' ').at(-1) ?? v)])) as TurboNames
  const thrownIn = ({ rejectedPart }: Verdict, parts: readonly Part[]): OnePart | undefined => {
    const { feature = '', made } = rejectedPart ?? {}
    const [state, on] = [made?.[feature], parts.find((p) => p.features.some((f) => f.id === feature))]
    return state && on && onePart(fit, feature, state, feature === fit.wheel.id ? undefined : heldAt(on, feature)?.by)
  }
  const said: Record<string, string> = { [fit.wheel.id]: names.wheel, [spigot]: names.spigot, [throat]: names.throat }

  return {
    views: [
      { id: fit.wheel.id, label: labels.rotor, own: true, on: fit.wheel.id }, { id: spigot, label: labels.housing, own: true, on: spigot }, { id: throat, label: labels.cover, own: true, on: throat },
      { id: TOGETHER, label: capital(machine.name), own: true },
      { id: plan.others.housing, label: `${labels.bore} ${plan.letters.housing.other}`, own: false }, { id: plan.others.cover, label: `${labels.inlet} ${plan.letters.cover.other}`, own: false }, { id: REST, label: 'Rest', own: false },
    ],
    viewOf: (frame, locked, on) => {
      if (!locked) return on ?? fit.wheel.id
      if (frame === 'profile-of-a-surface') return REST
      return on === spigot ? plan.others.housing : on === throat ? plan.others.cover : REST
    },
    counted: false,
    whereTo: `Now pick what it controls: the size or the surface of the ${names.wheel}, or the size of the ${names.spigot} or the ${names.throat}.`,
    placeName: (attach, on) => `${attach === 'size' ? 'size' : 'surface'}${on ? ` of the ${said[on] ?? on}` : ''}`,
    verdict: (verdict, drawing, ...also) => turboVerdict(verdict, plan, [drawing, ...also], need, names, machine, thrownIn(verdict, [drawing, ...also])),
    step: (step) => turboStepWords(step, names, machine),

    desk(first, view, chosen, small, ...also) {
      const parts: readonly Part[] = [first, ...also]
      const made = { ...usualTurbo(plan), ...chosen }
      const factor = turboFactor(plan, parts, view, usual)
      const { gap } = readTurbo(parts, plan, made, view, factor, 0)
      const part = parts.find((p) => p.features.some((f) => f.id === view)) ?? first
      return {
        sliders: turboSliders(parts, plan, view, made, labels, small),
        notes: turboNotes(parts, plan, view, names, need, gap),
        scene: { kind: 'turbo', plan, parts, factor, mode: 'live', part, feature: view, made, view },
        scale: `Errors drawn ${factor}× larger.`,
      }
    },

    film(drawing, verdict, ...also) {
      const { worst, margin = 0 } = verdict
      if (worst?.type !== 'keeps-gap') return undefined
      const parts = [drawing, ...also]
      const factor = turboFactor(plan, parts, TOGETHER, usual)
      const exact = { ...worst, margin }
      const timeline = makeTurboFilm({ steps: releaseSteps(drawing, problem.player.features[0], verdict), worst: exact, thrown: thrownIn(verdict, parts) })
      return {
        ...timeline,
        leftAt: () => undefined,
        tells: timeline.stops.find(({ step: { kind } }) => kind === 'spin-up'),
        sceneAt: (time, playing, scrapping) => ({ kind: 'turbo', plan, parts, by: SCALE * factor, mode: 'release', timeline, worst: exact, focus: 0, time, playing, scrapping }),
        scale: `Errors and the gap drawn ${factor}× larger.`,
      }
    },
  }
}
