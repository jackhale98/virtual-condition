import { type Edge, firstSegment, type Part, patternHold, requireFeature, zoneDiameter, controlsOn } from '../../engine'
import { formatMm } from '../../drawing/format'
import { edgePlate, holesPlate } from '../../handbook/load'
import type { EdgeExample, HolesExample, Page, PinExample } from '../../handbook/schema'
import { loosePin } from '../../parts/pins'
import { edgeZone } from '../../stage/edge-example'
import { edgeFactor, edgeShape } from '../../stage/edge-shape'
import { axisFrames, leanRoom } from '../../stage/example'
import { chooseFactor, exaggerate } from '../../stage/exaggerate'
import { edgeSliders, lettersOn, usualEdge } from './edge'
import { edgeNotes } from './edge-words'
import { exampleWords } from './holes-words'
import type { EdgePlan, HolesPlan, PinScene, Scene, Slider } from './types'

type Modifier = 'M' | 'L' | undefined

/** What the live example on a page shows, for one place of its rule. */
export type Shown = { part: Part; scene: Scene | PinScene; slider: Slider & { kind: 'drawing' | 'part' }; words: string }
export type Example = {
  feature: string
  start: { value: number; modifier: Modifier }
  /** Whether the reader can change the material condition modifier. */
  modifiers: boolean
  show: (value: number, modifier: Modifier) => Shown
}

/** The live example on a page of the handbook, played by the same acts as the puzzles. */
export const exampleFor = ({ example }: Page): Example => ('pin' in example ? pinOn(example) : 'edge' in example ? edgeOn(example) : holesOn(example))

function pinOn({ pin: { size } }: PinExample): Example {
  const part = loosePin(size)
  const plan = { largest: size.max, factor: 40 }
  return {
    feature: 'pin', modifiers: false, start: { value: (size.min + size.max) / 2, modifier: undefined },
    show(value) {
      const bend = size.max - value
      return {
        part, scene: { kind: 'pin', plan, mode: 'live', part, size: value },
        slider: { kind: 'part', key: 'size', label: 'Pin size, as made', value, ...size, step: 0.005, spoken: `${formatMm(value)} millimetres`, readout: `⌀${formatMm(value)}` },
        words: bend < 5e-4 ? `At ⌀${formatMm(size.max)} the pin has to be perfectly straight.` : `At ⌀${formatMm(value)} the pin may bend by up to ${formatMm(bend)}. It still fits a perfect ⌀${formatMm(size.max)} envelope.`,
      }
    },
  }
}

function holesOn(example: HolesExample): Example {
  const { slide, holes, callout, modifiers } = example
  const whole = holesPlate(example)
  const plan: HolesPlan = {
    outline: whole.features.find((f): f is Edge => f.kind === 'edge')?.stations ?? [],
    centers: requireFeature(whole, 'holes', 'cylinders').centers, mate: 'pin',
  }
  // Smaller than any hole here, so that the zone, the clear ring and the wall are easy to tell apart.
  const reference = holes.size.min - 0.4
  const show = exaggerate(chooseFactor({ reference, size: holes.size, zone: (callout.position?.value ?? 0) + holes.size.max - holes.size.min, room: 22 }), reference)
  const starts = { place: 0.5, lean: 0.6, size: (holes.size.min + holes.size.max) / 2, count: callout.count ?? 1 }

  return {
    feature: 'holes', modifiers, start: { value: starts[slide], modifier: callout.position?.modifier },
    show(value, modifier) {
      const part = holesPlate(example, { modifier, ...(slide === 'count' && { count: value }) })
      const pattern = requireFeature(part, 'holes', 'cylinders')
      const made = { size: slide === 'size' ? value : holes.size.min, reach: slide === 'place' ? value : 1, lean: slide === 'lean' ? value : 0, face: 0, outline: 0 }
      const position = axisFrames(part, 'holes').position
      const zone = position ? zoneDiameter(pattern, position, made.size) : 0
      const off = (value * zone) / 2
      const sliders = {
        count: (): Shown['slider'] => ({ kind: 'drawing', key: slide, label: 'Count on the callout', value, min: 1, max: pattern.centers.length, step: 1, spoken: `${value}X`, readout: `${value}X` }),
        size: (): Shown['slider'] => ({ kind: 'part', key: slide, label: 'Hole size, as made', value, ...holes.size, step: 0.01, spoken: `${formatMm(value)} millimetres`, readout: `⌀${formatMm(value)}` }),
        place: (): Shown['slider'] => ({ kind: 'part', key: slide, label: 'Hole position, as made', value, min: 0, max: 1, step: 0.02, ends: ['true position', 'edge of zone'], spoken: `${formatMm(off)} millimetres off`, readout: `${off.toFixed(2)} off` }),
        lean: (): Shown['slider'] => {
          const lean = value * leanRoom(part, 'holes', pattern, patternHold(part, 'holes'), made)
          return { kind: 'part', key: slide, label: 'Hole lean, as made', value, min: 0, max: 1, step: 0.02, ends: ['upright', 'most allowed'], spoken: `${formatMm(lean)} millimetres from end to end`, readout: `${lean.toFixed(2)} lean` }
        },
      }
      return {
        part, slider: sliders[slide](), words: exampleWords(slide, part, 'holes', made.size),
        scene: { kind: 'holes', plan, show, mode: 'live', part, feature: 'holes', made, view: slide === 'lean' ? 'lean' : 'place', alone: true },
      }
    },
  }
}

function edgeOn(example: EdgeExample): Example {
  const { slide } = example
  const whole = edgePlate(example)
  const edge = requireFeature(whole, 'edge', 'edge')
  const letters = lettersOn(whole)
  const plan: EdgePlan = { shape: edgeShape(edge, 1), letters, ends: edge.between ?? ['one end', 'the other end'] }
  const profile = controlsOn(whole, 'edge')[0]
  if (!profile) throw new Error('This example needs a profile frame')
  const { value: width, unequal, datums } = firstSegment(profile)
  // Moving the band to one side of the true profile must not change the factor.
  const shape = edgeShape(edge, edgeFactor(slide === 'unequal' ? width : Math.max(edgeZone(whole, 'edge').outside, edgeZone(whole, 'edge').inside)))
  const starts = { edge: 0.6, unequal: unequal ?? width / 2, datums: datums.length }

  return {
    feature: 'edge', modifiers: false, start: { value: starts[slide], modifier: undefined },
    show(value) {
      const part = edgePlate(example, slide === 'unequal' ? { unequal: value } : slide === 'datums' ? { datums: value } : {})
      const made = { ...usualEdge, ...(slide === 'edge' && { place: value }) }
      const [band, held] = edgeNotes(part, 'edge', letters)
      const named = datums.slice(0, value).map((d) => d.letter).join(', ') || 'none'
      const [place] = edgeSliders('edge', part, 'edge', made, letters, false)
      const slider: Shown['slider'] = slide === 'datums'
        ? { kind: 'drawing', key: slide, label: 'Datums in the frame', value, min: 0, max: datums.length, step: 1, spoken: named, readout: named }
        : slide === 'unequal'
          ? { kind: 'drawing', key: slide, label: 'Outside the true profile, after U', value, min: 0, max: width, step: 0.01, spoken: `${formatMm(value)} millimetres`, readout: formatMm(value) }
          : { kind: 'part', ...(place as Slider) }
      return {
        part, slider, words: slide === 'datums' ? `${held?.head ?? ''}. ${held?.body ?? ''}` : `${band?.head ?? ''}. ${band?.body ?? ''}`,
        scene: { kind: 'edge', plan, shape, mode: 'live', part, feature: 'edge', made, view: 'edge', alone: true },
      }
    },
  }
}
