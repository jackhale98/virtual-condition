import { type EdgeState, firstSegment, type Part, profileZone, releaseEach } from '../../engine'
import { formatMm } from '../../drawing/format'
import { ENDS, FRONT, REAR, skinOf } from '../../parts/skins'
import type { Puzzle } from '../../puzzle/load'
import { makeSkinFilm } from '../../stage/skin-film'
import { skinFactor, type SkinPlan, type Skins } from '../../stage/skin-shape'
import type { Act, Chosen, Slider } from './types'
import { DATUMS, keyOf, REST, skinLimits, stretchOf, usualSkin, viewFactor } from './skin-live'
import { between, skinNotes, skinStepWords, skinVerdict } from './skin-words'

const letterOn = (part: Part, normal: 'x' | 'y' | 'z') => {
  const face = part.features.find((f) => f.kind === 'plane' && f.normal === normal)
  return part.datumFeatures.find((d) => d.feature === face?.id)?.letter ?? ''
}

/** Everything the bench needs to know about a panel by itself. */
export function panelPlan(part: Part): SkinPlan {
  const body = skinOf(part)
  if (body?.kind !== 'panel') throw new Error(`${part.id} is not a panel of a wing`)
  return {
    body, letters: { landing: letterOn(part, 'y'), front: letterOn(part, 'x'), side: letterOn(part, 'z') },
    stretches: [{ feature: FRONT, between: ENDS.front, meets: 'start' }, { feature: REAR, between: ENDS.rear, meets: 'end' }],
  }
}

/** The same with the wing that it goes into. */
export function skinPlan({ problem: { reference, parts, requirements } }: Pick<Puzzle, 'problem'>): SkinPlan {
  const alone = panelPlan(reference)
  const steps = alone.stretches.map(({ feature }) => {
    const need = requirements.find((r) => r.type === 'max-step' && r.feature === feature)
    if (need?.type !== 'max-step') throw new Error(`Nothing says how high the step at the ${feature} of ${reference.id} may be`)
    return need
  })
  const around = parts.find((p) => p.id === steps[0]?.against)
  const body = around && skinOf(around)
  if (body?.kind !== 'opening') throw new Error(`${reference.id} has no opening to go into`)
  return { ...alone, wing: { body, steps } }
}

/** The as-made rules for one view. */
export function skinSliders(view: string, part: Part, made: Chosen, plan: SkinPlan, small: boolean): Slider[] {
  const at = (key: string) => made[key] ?? 0
  const name = (label: string) => (small ? label : `${label}, as made`)
  const most = small ? 'most' : 'most allowed'
  const { letters } = plan
  const limits = skinLimits(part, plan)
  if (view === DATUMS) {
    const share = (key: string, label: string, limit: number, ends: readonly [string, string], unit: string): Slider => ({
      key, label: name(label), value: at(key), min: 0, max: 1, step: 0.02, ends, spoken: `${(at(key) * limit).toFixed(3)} millimetres ${unit}`, readout: (at(key) * limit).toFixed(3),
    })
    return [
      share('bow', `Face ${letters.landing}`, limits.bow, ['flat', most], 'from flat'),
      share('front', `Face ${letters.front}`, limits.front, ['square', most], 'from square'),
      share('side', `Face ${letters.side}`, limits.side, ['square', most], 'from square'),
    ]
  }
  if (view === REST) {
    const wide = limits.wide.min + (limits.wide.max - limits.wide.min) * at('wide')
    const back = (at('long') * limits.general) / 2
    const where = Math.abs(back) < 5e-3 ? 'as drawn' : `${Math.abs(back).toFixed(2)} ${back > 0 ? 'back' : 'forward'}`
    return [
      { key: 'wide', label: name('Width'), value: at('wide'), min: 0, max: 1, step: 0.02, ends: ['narrowest', 'widest'], spoken: `${formatMm(wide)} millimetres`, readout: wide.toFixed(2) },
      { key: 'long', label: name('Rear edge'), value: at('long'), min: -1, max: 1, step: 0.02, ends: ['forward', 'back'], spoken: where, readout: where },
    ]
  }
  const { zone, edge, ripple } = stretchOf(part, view, made)
  const rear = plan.stretches.find((s) => s.feature === view)?.meets === 'end'
  const none = 'Nothing on the drawing limits this'
  const where = Math.abs(edge) < 5e-3 ? 'as drawn' : `${Math.abs(edge).toFixed(2)} ${edge > 0 ? 'up' : 'down'}`
  return [
    { key: keyOf('edge', view), label: name(rear ? 'Rear edge' : 'Front edge'), value: at(keyOf('edge', view)), min: -1, max: 1, step: 0.02, ends: ['lowest', 'highest'], spoken: zone.limited ? where : none, readout: zone.limited ? where : 'no limit' },
    { key: keyOf('ripple', view), label: name('Ripple'), value: at(keyOf('ripple', view)), min: 0, max: 1, step: 0.02, ends: ['smooth', zone.limited ? most : 'no limit'], spoken: zone.limited ? `${ripple.toFixed(2)} millimetres from top to bottom` : none, readout: zone.limited ? ripple.toFixed(2) : 'no limit' },
  ]
}

/** The two stretches of a panel or a wing, from what the judge says about each. */
const bothOf = (plan: SkinPlan, state: (feature: string) => EdgeState | undefined): Skins => {
  const [front, rear] = plan.stretches.map(({ feature }) => state(feature))
  if (!front || !rear) throw new Error('The skin of a panel has two stretches')
  return [front, rear]
}

/** A panel of a wing, whose skin is the player's in two stretches. Each of them meets the skin of the wing at one end. */
export function skinAct(puzzle: Puzzle): Act {
  const { names } = puzzle
  const plan = skinPlan(puzzle)
  const { letters, stretches } = plan

  return {
    views: [
      ...stretches.map(({ feature }) => ({ id: feature, label: between(plan, feature), own: true, on: feature })),
      { id: DATUMS, label: `${letters.landing}, ${letters.front}, ${letters.side}`, own: false }, { id: REST, label: 'The rest', own: false },
    ],
    viewOf: (frame, locked, on) => (!locked ? on ?? FRONT : frame === 'profile-of-a-surface' ? REST : DATUMS),
    counted: false,
    whereTo: `Now pick the skin that it controls: ${stretches.map((s) => between(plan, s.feature)).join(' or ')}.`,
    placeName: (_attach, on) => `skin${on ? ` ${between(plan, on)}` : ''}`,
    verdict: (verdict, drawing) => skinVerdict(verdict, drawing, names, plan),
    step: (step) => skinStepWords(step, names, plan),

    desk(part, view, chosen, small) {
      const made = { ...usualSkin(plan), ...chosen }
      const factor = viewFactor(part, plan, view)
      return {
        sliders: skinSliders(view, part, made, plan, small),
        notes: skinNotes(part, view, plan, made),
        scene: { kind: 'skin', plan, mode: 'live', part, feature: view, made, view },
        scale: `Errors drawn ${factor}× larger, and the skin thicker.`,
      }
    },

    film(drawing, verdict) {
      const steps = releaseEach(drawing, verdict)
      const last = steps.find((s) => s.kind === 'step-each')
      if (last?.kind !== 'step-each') return undefined
      const worst = (side: 'part' | 'against') => bothOf(plan, (feature) => { const need = verdict.needs?.find((n) => n.feature === feature); return need?.worst.type === 'max-step' ? need.worst[side] : undefined })
      const [made, around] = [worst('part'), worst('against')]
      const scrapped = verdict.rejectedPart?.made
      const scrap = scrapped && bothOf(plan, (feature) => { const state = scrapped[feature]; return state?.kind === 'edge' ? state.offsets : undefined })
      const factor = skinFactor(Math.max(...reaches(drawing, plan), ...[made, around, ...(scrap ? [scrap] : [])].flat(2).map(Math.abs)))
      const timeline = makeSkinFilm({ steps, letters })
      const { needs } = last
      const scrappedFor = Math.max(0, stretches.findIndex((s) => s.feature === verdict.rejectedPart?.feature))
      return {
        ...timeline,
        leftAt: (time) => timeline.poseAt(time).left,
        tells: timeline.stops.find(({ step: { kind } }) => kind === (verdict.outcome === 'wasteful' ? 'step-each' : 'work')),
        sceneAt: (time, playing, scrapping) => ({ kind: 'skin', plan, factor, made, scrap, around, needs, mode: 'release', timeline, focus: scrapping ? scrappedFor : worstEdge(needs), time, playing, scrapping }),
        scale: `Errors drawn ${factor}× larger, and the skin thicker.`,
      }
    },
  }
}

/** How far each zone reaches from the true profile, up and down. */
const reaches = (drawing: Part, { stretches }: SkinPlan): number[] => stretches.flatMap(({ feature }) => {
  const frame = drawing.controls.find((c) => c.target.feature === feature && c.characteristic === 'profile-of-a-surface')
  if (!frame) return []
  const { outside, inside } = profileZone(firstSegment(frame))
  return [outside, inside]
})

/** The edge that decides the result. */
const worstEdge = (needs: readonly { margin: number }[]): number => needs.reduce((best, n, i) => (n.margin < (needs[best]?.margin ?? Infinity) - 1e-6 ? i : best), 0)

