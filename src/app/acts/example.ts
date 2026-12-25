import { type Edge, firstSegment, type Part, patternHold, requireFeature, zoneDiameter, controlsOn } from '../../engine'
import { formatMm } from '../../drawing/format'
import { boredPart, edgePlate, flatPart, holesPlate, loweredParts, pumpParts, roundPart, rowBlock, skinPanel, splitHalf, tappedPart, turnedShaft, pushedPlate, twoBores } from '../../handbook/load'
import type { BoreExample, BoresExample, EdgeExample, GapExample, HalvesExample, HolesExample, LoweredExample, OrderExample, Page, PinExample, PlugExample, RowExample, ScrewExample, ShaftExample, SkinExample, SlabExample } from '../../handbook/schema'
import { loosePin } from '../../parts/pins'
import { CRADLE } from '../../parts/halves'
import { FRONT, REAR } from '../../parts/skins'
import { turboOf } from '../../parts/turbo'
import { edgeMiddle, edgeZone } from '../../stage/edge-example'
import { edgeFactor, edgeShape } from '../../stage/edge-shape'
import { axisFrames, leanRoom } from '../../stage/example'
import { chooseFactor, exaggerate } from '../../stage/exaggerate'
import { exampleShaft, shaftPlan } from '../../stage/shaft-example'
import { shaftShape } from '../../stage/shaft-shape'
import { boreShapeFor, boreSliders, borePlan, usualBore } from './bore'
import { boreExampleWords } from './bore-words'
import { builtPlan, builtSliders } from './built'
import { type BuiltMade, builtShapeFor, foundBy, readBuiltLive, usualBuilt } from './built-live'
import { builtExampleWords } from './built-words'
import { edgeSliders, lettersOn, usualEdge } from './edge'
import { edgeNotes } from './edge-words'
import { boltedWords, exampleWords } from './holes-words'
import { lowerPlan, lowerShapeFor, lowerSliders, usualLower } from './lower'
import { readLower } from './lower-live'
import { lowerExampleWords } from './lower-words'
import { pushedPlan } from './mount'
import { seatsOf, usualMount } from './mount-live'
import { orderWords } from './mount-words'
import { plugPlan, plugShapeFor, plugSliders, usualPlug } from './plug'
import { plugExampleWords } from './plug-words'
import { rowStanding } from './row-live'
import { rowExampleWords } from './row-words'
import { screwPlan, screwShapeFor, usualScrews } from './screws'
import { mostOff } from './screws-live'
import { screwExampleWords } from './screws-words'
import { lettersOnShaft, liveFactor, shaftSliders, usualShaft } from './shaft'
import { shellsPlan, shellsSliders } from './shells'
import { closing, shapeFor, USUAL_SHELLS } from './shells-live'
import { shellsExampleWords } from './shells-words'
import { panelPlan } from './skin'
import { usualSkin } from './skin-live'
import { skinExampleWords } from './skin-words'
import { slabPlan, slabShapeFor, slabSliders, usualSlab } from './slab'
import { slabExampleWords } from './slab-words'
import { heldAt, offKey, readTurbo, sizeKey, TOGETHER, turboFactor, turboPlan, usualTurbo } from './turbo-live'
import { gapWords } from './turbo-words'
import type { EdgePlan, HolesPlan, PinScene, Scene, ScrewPlan, Slider } from './types'

type Modifier = 'M' | 'L' | undefined

/** What the live example on a page shows, for one place of its rule. */
export type Shown = { part: Part; scene: Scene | PinScene; slider: Slider & { kind: 'drawing' | 'part' }; words: string }
export type Example = {
  feature: string
  /** Another feature whose callout is shown next to it. */
  next?: string
  start: { value: number; modifier: Modifier }
  /** Whether the reader can change the material condition modifier. */
  modifiers: boolean
  show: (value: number, modifier: Modifier) => Shown
}

/** The live example on a page of the handbook, played by the same acts as the puzzles. */
export const exampleFor = ({ example }: Page): Example => ('pin' in example ? pinOn(example) : 'bore' in example ? boreOn(example) : 'bores' in example ? boresOn(example) : 'row' in example ? rowOn(example) : 'gap' in example ? gapOn(example) : 'skin' in example ? skinOn(example) : 'pushed' in example ? orderOn(example) : 'halves' in example ? halvesOn(example) : 'round' in example ? plugOn(example) : 'edge' in example ? edgeOn(example) : 'shaft' in example ? shaftOn(example) : 'flat' in example ? slabOn(example) : 'screws' in example ? screwsOn(example) : 'lowered' in example ? loweredOn(example) : holesOn(example))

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

function shaftOn(example: ShaftExample): Example {
  const { slide } = example
  const whole = turnedShaft(example)
  const plan = { ...shaftPlan(whole, 'roller', 'blade'), letters: lettersOnShaft(whole, 'roller') }
  const starts = { off: 0.6, taper: 0.6, journals: 0.6, control: 0 }
  // The wider of the two frames sets the factor, so that changing one for the other does not change the scale.
  const shape = shaftShape(plan, liveFactor(turnedShaft(example, 'circular-runout'), 'roller'))

  return {
    feature: 'roller', modifiers: false, start: { value: starts[slide], modifier: undefined },
    show(value) {
      const part = slide === 'control' ? turnedShaft(example, value ? 'total-runout' : 'circular-runout') : whole
      const usual = usualShaft(part, 'roller')
      // The taper takes whatever the drawing leaves it, except where the page is about the wobble of single rings.
      const taper = part.controls.some((c) => c.target.feature === 'roller' && (c.characteristic === 'total-runout' || c.characteristic === 'cylindricity')) || slide === 'control' ? 1 : 0
      const made = { ...usual, taper, ...(slide === 'off' && { off: value }), ...(slide === 'taper' && { off: 0, taper: value }), ...(slide === 'journals' && { wobble: value }) }
      const view = slide === 'journals' ? 'journals' : 'surface'
      const { movement, taper: change, hold } = exampleShaft(part, 'roller', made)
      const sliders = shaftSliders(view, part, 'roller', made, false)
      const [wobbles, tapers] = [formatMm(Number(movement.toFixed(3))), formatMm(Number(change.toFixed(3)))]
      const slider = slide === 'control'
        ? { kind: 'drawing' as const, key: slide, label: 'Control in the frame', value, min: 0, max: 1, step: 1, ends: ['circular', 'total'] as const, spoken: value ? 'Total runout' : 'Circular runout', readout: value ? 'total' : 'circular' }
        : { kind: 'part' as const, ...(sliders.find((s) => s.key === (slide === 'journals' ? 'wobble' : slide)) as Slider) }
      const words = {
        off: hold.whole !== undefined
          ? `Wobble takes ${wobbles} of the ${formatMm(hold.whole)}. That leaves ${tapers} for taper.`
          : hold.form !== undefined
          ? movement < 5e-4 ? 'The surface turns about its own axis, and that is where its two sleeves are.' : `The surface moves ${wobbles} as it turns. Its two sleeves moved off the axis with it, so cylindricity never notices.`
          : `At every ring the indicator moves ${wobbles}. The frame allows ${formatMm(hold.ring ?? 0)}.`,
        taper: `One end is ${tapers} larger on radius than the other. At each ring the indicator still ${movement < 5e-4 ? 'does not move' : `moves ${wobbles}`}.`,
        journals: `Each journal moves ${formatMm(Number((made.wobble * 0.01).toFixed(4)))} about the axis that the two make together.`,
        control: value
          ? `Total runout holds the whole surface at once. Wobble and taper together may take only ${formatMm(hold.whole ?? 0)}.`
          : `Circular runout holds each ring by itself, so a taper of ${tapers} on radius passes too.`,
      }[slide]
      return { part, slider, words, scene: { kind: 'shaft', plan, shape, mode: 'live', part, feature: 'roller', made, view, ...(hold.form !== undefined && { only: 'form' as const }) } }
    },
  }
}

function boreOn(example: BoreExample): Example {
  const { bore, callout, modifiers } = example
  const whole = boredPart(example)
  const plan = borePlan(whole, 'bore')
  // The wall that the drawing leaves is drawn at its true size, so that the zone and the boss keep their places.
  const wall = bore.part === 'boss' ? (bore.boss.min - bore.size.max - (callout.position?.value ?? 0)) / 2 : undefined
  const shape = boreShapeFor(boredPart(example, { modifier: 'M' }), 'bore', plan.body, { wall, offset: 0 })
  return {
    feature: 'bore', modifiers, start: { value: (bore.size.min + bore.size.max) / 2, modifier: callout.position?.modifier },
    show(value, modifier) {
      const part = boredPart(example, { modifier })
      const made = { ...usualBore(part, 'bore'), size: value, ...(bore.part === 'boss' && { boss: bore.boss.min }) }
      const [size] = boreSliders('place', part, 'bore', made, plan, false)
      return {
        part, slider: { kind: 'part', ...(size as Slider) }, words: boreExampleWords(part, 'bore', value, plan),
        scene: { kind: 'bore', plan, shape, mode: 'live', part, feature: 'bore', made, view: 'place', alone: true },
      }
    },
  }
}

function boresOn(example: BoresExample): Example {
  const part = twoBores(example)
  const plan = builtPlan(part, 'second')
  const shape = builtShapeFor(part, 'second', plan)
  return {
    feature: 'second', modifiers: false, start: { value: 0.6, modifier: undefined },
    show(value) {
      const made: BuiltMade = { ...usualBuilt(part, 'second', plan), reach: 0.7, off: value }
      const slider = builtSliders('datum', part, 'second', made, plan, false).find((s) => s.key === 'off')
      const { distance = 0 } = readBuiltLive(part, 'second', made, 'place', plan, shape, 0, true)
      return {
        part, slider: { kind: 'part', ...(slider as Slider) }, words: builtExampleWords(distance, foundBy(part, 'second', plan).how, plan.letters.axis ?? ''),
        scene: { kind: 'built', plan, shape, mode: 'live', part, feature: 'second', made, view: 'place', alone: true },
      }
    },
  }
}

function orderOn(example: OrderExample): Example {
  const whole = pushedPlate(example)
  const plan = pushedPlan(whole, 'hole', example.pushed.size.min)
  const written = (part: Part) => axisFrames(part, 'hole').position?.datums.map((d) => d.letter).join(', ') ?? ''
  const ends = [written(whole), written(pushedPlate(example, true))] as const
  return {
    feature: 'hole', modifiers: false, start: { value: 0, modifier: undefined },
    show(value) {
      const part = pushedPlate(example, value > 0.5)
      const readout = ends[value > 0.5 ? 1 : 0]
      return {
        part, slider: { kind: 'drawing', key: 'order', label: 'Datums in the frame', value, min: 0, max: 1, step: 1, ends, spoken: readout, readout }, words: orderWords(seatsOf(part, 'hole', plan), plan.letters),
        scene: { kind: 'mount', plan, shape: plan.shape, mode: 'live', part, feature: 'hole', made: { ...usualMount(part, 'hole'), long: 0, reach: 0 }, view: 'measured' },
      }
    },
  }
}

function plugOn(example: PlugExample): Example {
  const { round: { size, into }, callout, modifiers } = example
  const { part: whole, feature } = roundPart(example)
  const plan = plugPlan(whole, feature)
  // Every modifier is drawn with the same factor, so that changing it does not change the scale.
  const opening = into ?? size.max
  const shape = plugShapeFor(roundPart(example, { modifier: 'M' }).part, feature, plan, { min: opening, max: opening })
  const view = plan.body.form === 'boss' ? 'lean' : 'shape'
  return {
    feature, modifiers, start: { value: (size.min + size.max) / 2, modifier: callout.straightness?.modifier ?? callout.perpendicularity?.modifier },
    show(value, modifier) {
      const { part } = modifiers ? roundPart(example, { modifier }) : { part: whole }
      const made = { ...usualPlug(part, feature), size: value }
      const [slider] = plugSliders(view, part, feature, made, plan, false)
      return {
        part, slider: { kind: 'part', ...(slider as Slider) }, words: plugExampleWords(part, feature, value, plan, into),
        scene: { kind: 'plug', plan, shape, mode: 'live', part, feature, made, view, ...(into === undefined ? { alone: true } : { inside: true }) },
      }
    },
  }
}

function halvesOn(example: HalvesExample): Example {
  const { halves: { around, play } } = example
  const part = splitHalf(example)
  const plan = { ...shellsPlan(part), motor: around, play }
  const shape = shapeFor(part, CRADLE, plan)
  const zone = edgeZone(part, CRADLE)
  return {
    feature: CRADLE, modifiers: false, start: { value: 0.6, modifier: undefined },
    show(place) {
      const made = { ...USUAL_SHELLS, place }
      const [depth] = shellsSliders('closed', part, CRADLE, made, plan, false, 'shaft')
      const offset = edgeMiddle(zone, { place, ripple: 0 })
      return {
        part, slider: { kind: 'part', ...(depth as Slider) }, words: shellsExampleWords(offset, { size: around.max, ...closing(plan, offset, around.max) }, play),
        scene: { kind: 'shells', plan, shape, mode: 'live', part, feature: CRADLE, made, view: 'closed', alone: true },
      }
    },
  }
}

function rowOn({ row: { size, count, room }, ...example }: RowExample): Example {
  const part = rowBlock({ row: { size, count, room }, ...example })
  const { plan, shape, made } = rowStanding(part, size, count, { from: room.min, to: room.max })
  return {
    feature: 'face', modifiers: false, start: { value: (size.min + size.max) / 2, modifier: undefined },
    show(value) {
      const row = made(value)
      return {
        part, words: rowExampleWords(row, 'block', plan.room),
        slider: { kind: 'part', key: 'size', label: 'Every block, as made', value, ...size, step: 0.01, spoken: `${formatMm(value)} millimetres`, readout: value.toFixed(2) },
        scene: { kind: 'row', plan: { row: plan }, mode: 'live', part, feature: 'face', made: { size: value }, view: 'row', shape, row, loose: false },
      }
    },
  }
}

function skinOn(example: SkinExample): Example {
  const { long, meets } = example.skin
  // One end high and the other low, so that each stretch is seen to have a zone of its own.
  const made = { ...usualSkin(panelPlan(skinPanel(example))), 'edge front': 1, 'edge rear': 0.7 }
  return {
    feature: FRONT, next: REAR, modifiers: false, start: { value: meets, modifier: undefined },
    show(value) {
      const part = skinPanel(example, value)
      const plan = panelPlan(part)
      return {
        part, words: skinExampleWords(part, plan),
        slider: { kind: 'drawing', key: 'meets', label: `Where ${plan.stretches[0]?.between[1] ?? ''} is on the drawing`, value, min: long * 0.25, max: long * 0.75, step: 5, spoken: `${formatMm(value)} millimetres from the end`, readout: formatMm(value) },
        scene: { kind: 'skin', plan, mode: 'live', part, feature: FRONT, made, view: FRONT },
      }
    },
  }
}

function gapOn(example: GapExample): Example {
  const { gap: { opening }, callout, modifiers } = example
  const on = (modifier: Modifier) => { const { rotor, body, cover, need } = pumpParts(example, { modifier }); return { cover, need, parts: [rotor, body, cover] } }
  const { need, parts: whole } = on(callout.position?.modifier)
  const fit = turboOf(need, (id) => whole.find((p) => p.id === id))
  if (!fit) throw new Error('These parts do not make a pump')
  const plan = { ...turboPlan(fit, whole), alone: true as const }
  // The bonus must not change the scale.
  const { parts: most } = on('M')
  const factor = turboFactor(plan, most, TOGETHER, most)
  return {
    feature: 'opening', modifiers, start: { value: (opening.min + opening.max) / 2, modifier: callout.position?.modifier },
    show(value, modifier) {
      const { cover, parts } = on(modifier)
      const made = { ...usualTurbo(plan), ...Object.fromEntries([fit.spigot.id, ...Object.values(plan.others)].map((id) => [offKey(id), 0])), [offKey(fit.wheel.id)]: 1, [offKey(fit.throat.id)]: 1, [sizeKey(fit.throat.id)]: value }
      const { gap = { narrow: 0, wide: 0 } } = readTurbo(parts, plan, made, TOGETHER, factor, 0)
      return {
        part: cover, words: gapWords(value, heldAt(cover, fit.throat.id)?.reach(value) ?? 0, gap, need),
        slider: { kind: 'part', key: 'size', label: 'Size of the opening, as made', value, ...opening, step: 0.01, spoken: `${formatMm(value)} millimetres`, readout: `⌀${formatMm(value)}` },
        scene: { kind: 'turbo', plan, parts, factor, mode: 'live', part: cover, feature: 'opening', made, view: TOGETHER },
      }
    },
  }
}

function slabOn(example: SlabExample): Example {
  const { slide } = example
  const { part, feature } = flatPart(example)
  const plan = { ...slabPlan(part, feature), alone: true }
  const shape = slabShapeFor(part, feature, plan)
  const usual = usualSlab(part, feature)
  return {
    feature, modifiers: false, start: { value: usual[slide], modifier: undefined },
    show(value) {
      // A page about tilt has no bow, so that the two are not mixed up.
      const made = { ...usual, ...(slide === 'tilt' && { bow: 0 }), [slide]: value }
      const slider = slabSliders('face', part, feature, made, plan, false).find((s) => s.key === slide)
      return {
        part, slider: { kind: 'part', ...(slider as Slider) }, words: slabExampleWords(part, feature, made, plan),
        scene: { kind: 'slab', plan, shape, mode: 'live', part, feature, made, view: 'face', alone: true },
      }
    },
  }
}

function screwsOn(example: ScrewExample): Example {
  const { slide, screws: { through, opening }, callout } = example
  const whole = tappedPart(example)
  const usual = screwPlan(whole, 'threads', undefined)
  const plan: ScrewPlan = { ...usual, opening, body: { ...usual.body, cover: through } }
  const { value = 0, projected = through } = callout.position ?? {}
  const [low, high] = slide === 'value' ? [0, 2 * value] : [4, through + 4]
  // The factor is chosen for the furthest that the rule can take a screw, so that sliding it does not change the scale.
  const widest = 2 * mostOff({ value: slide === 'value' ? high : value, diameter: true, datums: [], projected: slide === 'value' ? projected : low }, plan.body.depth, through)
  const shape = screwShapeFor(whole, 'threads', plan, widest)
  return {
    feature: 'threads', modifiers: false, start: { value: slide === 'value' ? value : projected, modifier: undefined },
    show(now) {
      const part = tappedPart(example, { [slide]: now })
      const readout = formatMm(now)
      return {
        part, words: screwExampleWords(part, 'threads', plan),
        slider: {
          kind: 'drawing', key: slide, label: slide === 'value' ? 'Position tolerance' : 'Height of the zone, after P', value: now, min: low, max: high, step: slide === 'value' ? 0.01 : 0.5,
          spoken: `${readout} millimetres`, readout: slide === 'value' ? `⌀${readout}` : readout,
        },
        scene: { kind: 'screws', plan, shape, mode: 'live', part, feature: 'threads', made: { ...usualScrews(part, 'threads'), lean: 1 }, view: 'screws', alone: true },
      }
    },
  }
}

function loweredOn(example: LoweredExample): Example {
  const { flange, cover, studs } = loweredParts(example)
  const plan = lowerPlan(flange, 'threads', cover, studs)
  const shape = lowerShapeFor(flange, plan)
  const usual = { ...usualLower(flange, plan), out: 1 }
  return {
    feature: 'threads', modifiers: false, start: { value: Math.round(studs.stands.max / 2), modifier: undefined },
    show(head) {
      const made = { ...usual, head }
      const [slider] = lowerSliders('lowering', flange, made, plan, false)
      return {
        part: flange, words: lowerExampleWords(example.lowered.outside / 2, head, readLower(flange, 'threads', made, 'lowering', plan, shape, 0), plan),
        slider: { kind: 'part', ...(slider as Slider), label: 'Cover, on its way down' },
        scene: { kind: 'lower', plan, shape, mode: 'live', part: flange, feature: 'threads', made, view: 'lowering' },
      }
    },
  }
}

function holesOn(example: HolesExample): Example {
  const { slide, holes, callout, modifiers, bolt } = example
  const whole = holesPlate(example)
  const plan: HolesPlan = {
    outline: whole.features.find((f): f is Edge => f.kind === 'edge')?.stations ?? [],
    centers: requireFeature(whole, 'holes', 'cylinders').centers, mate: bolt ? 'bolt' : 'pin', ...(bolt && { bolted: true }),
  }
  /** As far as a tolerance can be slid: well past the point where the bolts stop fitting. */
  const widest = bolt ? 2 * (holes.size.min - bolt) : 0
  // Smaller than any hole here, so that the zone, the clear ring and the wall are easy to tell apart.
  const reference = bolt ?? holes.size.min - 0.4
  const show = exaggerate(chooseFactor({ reference, size: holes.size, zone: Math.max(widest, callout.position?.value ?? 0) + holes.size.max - holes.size.min, room: 22 }), reference)
  const starts = { place: 0.5, lean: 0.6, size: (holes.size.min + holes.size.max) / 2, count: callout.count ?? 1, value: callout.position?.value ?? 0, square: callout.perpendicularity?.value ?? 0 }

  return {
    feature: 'holes', modifiers, start: { value: starts[slide], modifier: callout.position?.modifier },
    show(value, modifier) {
      const part = holesPlate(example, { modifier, ...(slide === 'count' && { count: value }), ...(slide === 'value' && { value }), ...(slide === 'square' && { square: value }) })
      const pattern = requireFeature(part, 'holes', 'cylinders')
      const made = { size: slide === 'size' ? value : holes.size.min, reach: slide === 'place' ? value : 1, lean: slide === 'lean' ? value : slide === 'square' ? 1 : 0, face: 0, outline: 0 }
      const position = axisFrames(part, 'holes').position
      const zone = position ? zoneDiameter(pattern, position, made.size) : 0
      const off = (value * zone) / 2
      const sliders = {
        value: (): Shown['slider'] => ({ kind: 'drawing', key: slide, label: 'Position tolerance', value, min: 0, max: widest, step: 0.01, spoken: `${formatMm(value)} millimetres`, readout: `⌀${formatMm(value)}` }),
        // Past the position tolerance too, where the second frame no longer does anything.
        square: (): Shown['slider'] => ({ kind: 'drawing', key: slide, label: 'Perpendicularity tolerance', value, min: 0.02, max: Number((1.4 * (callout.position?.value ?? 0)).toFixed(2)), step: 0.01, spoken: `${formatMm(value)} millimetres`, readout: `⌀${formatMm(value)}` }),
        count: (): Shown['slider'] => ({ kind: 'drawing', key: slide, label: 'Count on the callout', value, min: 1, max: pattern.centers.length, step: 1, spoken: `${value}X`, readout: `${value}X` }),
        size: (): Shown['slider'] => ({ kind: 'part', key: slide, label: 'Hole size, as made', value, ...holes.size, step: 0.01, spoken: `${formatMm(value)} millimetres`, readout: `⌀${formatMm(value)}` }),
        place: (): Shown['slider'] => ({ kind: 'part', key: slide, label: 'Hole position, as made', value, min: 0, max: 1, step: 0.02, ends: ['true position', 'edge of zone'], spoken: `${formatMm(off)} millimetres off`, readout: `${off.toFixed(2)} off` }),
        lean: (): Shown['slider'] => {
          const lean = value * leanRoom(part, 'holes', pattern, patternHold(part, 'holes'), made)
          return { kind: 'part', key: slide, label: 'Hole lean, as made', value, min: 0, max: 1, step: 0.02, ends: ['upright', 'most allowed'], spoken: `${formatMm(lean)} millimetres from end to end`, readout: `${lean.toFixed(2)} lean` }
        },
      }
      return {
        part, slider: sliders[slide](), words: slide === 'value' ? boltedWords(part, 'holes', bolt ?? 0) : exampleWords(slide, part, 'holes', made.size),
        scene: { kind: 'holes', plan, show, mode: 'live', part, feature: 'holes', made, view: slide === 'lean' || slide === 'square' ? 'lean' : 'place', alone: !bolt },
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
