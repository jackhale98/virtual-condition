import { type CylinderPattern, featureBounds, firstSegment, controlsOn, type Part, type Problem, profileZone, requireFeature, type Segment, zoneDiameter } from '../src/engine'
import { formatMm } from '../src/drawing/format'

export type Step = { says: string; sum: string }
export type Calculation = { asks: string; steps: Step[]; margin: number; means: string }

const mm = formatMm
const sum = (a: number, sign: '+' | '−', b: number) => {
  const result = sign === '+' ? a + b : a - b
  return `${mm(a)} ${sign} ${mm(b)} = ${mm(result)}`
}

function frameOn(part: Part, feature: string, name: string): Segment {
  const control = controlsOn(part, feature).find((c) => c.characteristic === name)
  if (!control) throw new Error(`${part.id} has no ${name} frame to explain`)
  return firstSegment(control)
}

/** The size at which this pattern takes up the most room, and the zone it then has. */
function extreme(part: Part, side: 1 | -1) {
  const pattern = part.features.find((f): f is CylinderPattern => f.kind === 'cylinders')
  if (!pattern) throw new Error(`${part.id} has no pins or holes`)
  const frame = frameOn(part, pattern.id, 'position')
  const at = [pattern.size.min, pattern.size.max].map((size) => ({ size, zone: zoneDiameter(pattern, frame, size) }))
  const [a, b] = at as [(typeof at)[number], (typeof at)[number]]
  const beyond = side * (a.size + side * a.zone) - side * (b.size + side * b.zone)
  // With a modifier both sizes reach the same boundary. The one with no bonus is easier to follow.
  const worst = Math.abs(beyond) < 1e-9 ? (a.zone <= b.zone ? a : b) : beyond > 0 ? a : b
  return { ...worst, pattern, frame, bounds: featureBounds(pattern, frame) }
}

const zoneWords = (frame: Segment, zone: number) =>
  frame.modifier && zone > frame.value + 1e-9 ? `its zone of ⌀${mm(zone)}, bonus included` : `its zone of ⌀${mm(zone)}`

/**
 * The worst case for each requirement, worked by hand in small steps for the reviewer to follow. It is
 * written apart from the judge, and a test checks that both end with the same margin.
 */
export function explain(problem: Problem, drawing: Part): Calculation[] {
  const part = (id: string): Part => {
    const found = id === drawing.id ? drawing : problem.parts.find((p) => p.id === id)
    if (!found) throw new Error(`No part called ${id}`)
    return found
  }
  return problem.requirements.map((need): Calculation => {
    switch (need.type) {
      case 'assembles': {
        const sides = need.parts.map(part)
        const isPin = (p: Part) => p.features.some((f) => f.kind === 'cylinders' && f.material === 'external')
        const [pins, holes] = [sides.find(isPin), sides.find((p) => !isPin(p))]
        if (!pins || !holes) throw new Error('An assembly needs pins on one part and holes on the other')
        const [pin, hole] = [extreme(pins, 1), extreme(holes, -1)]
        const [outer, inner] = [pin.size + pin.zone, hole.size - hole.zone]
        const margin = inner - outer
        return {
          asks: `The ${holes.id} must go over the ${pins.id} every time.`,
          steps: [
            { says: `The most room a pin on the ${pins.id} can take: a ⌀${mm(pin.size)} pin, plus ${zoneWords(pin.frame, pin.zone)}. This is its ${pin.bounds.outer.name}.`, sum: sum(pin.size, '+', pin.zone) },
            { says: `The least room a hole in the ${holes.id} can leave: a ⌀${mm(hole.size)} hole, less ${zoneWords(hole.frame, hole.zone)}. This is its ${hole.bounds.inner.name}.`, sum: sum(hole.size, '−', hole.zone) },
            { says: 'What is left between them.', sum: sum(inner, '−', outer) },
          ],
          margin,
          means: 'on diameter: how much smaller every hole could be and still go on',
        }
      }
      case 'bolts-through': {
        const [one, two] = need.parts.map((id) => extreme(part(id), -1)) as [ReturnType<typeof extreme>, ReturnType<typeof extreme>]
        const same = need.parts[0] === need.parts[1]
        const [a, b] = [one.size - one.zone, two.size - two.zone]
        const opening = (a + b) / 2
        return {
          asks: same ? `Two of these plates go face to face. ⌀${mm(need.bolt)} bolts must pass through both every time.` : `⌀${mm(need.bolt)} bolts must pass through the ${need.parts.join(' and the ')} every time.`,
          steps: [
            { says: `The least room a hole can leave: a ⌀${mm(one.size)} hole, less ${zoneWords(one.frame, one.zone)}. This is its ${one.bounds.inner.name}.`, sum: sum(one.size, '−', one.zone) },
            ...(same ? [] : [{ says: `The same for the ${need.parts[1]}: a ⌀${mm(two.size)} hole, less ${zoneWords(two.frame, two.zone)}.`, sum: sum(two.size, '−', two.zone) }]),
            { says: `Two such holes pushed opposite ways leave an opening midway between their boundaries.`, sum: `(${mm(a)} + ${mm(b)}) ÷ 2 = ${mm(opening)}` },
            { says: 'What is left around the thickest bolt.', sum: sum(opening, '−', need.bolt) },
          ],
          margin: Math.min(opening, one.pattern.size.min, two.pattern.size.min) - need.bolt,
          means: 'on diameter: how much thicker every bolt could be and still go through',
        }
      }
      case 'max-clearance': {
        const patterns = need.parts.map((id) => part(id).features.find((f): f is CylinderPattern => f.kind === 'cylinders'))
        const [pin, hole] = [patterns.find((p) => p?.material === 'external'), patterns.find((p) => p?.material === 'internal')]
        if (!pin || !hole) throw new Error('Play needs a pin and a hole')
        const play = hole.size.max - pin.size.min
        return {
          asks: `No pin may have more than ${mm(need.limit)} of play in its hole.`,
          steps: [
            { says: 'The most play: the largest hole over the smallest pin. Position does not matter here.', sum: sum(hole.size.max, '−', pin.size.min) },
            { says: 'Left of what is allowed.', sum: sum(need.limit, '−', play) },
          ],
          margin: need.limit - play,
          means: 'on diameter: how much larger every hole could be',
        }
      }
      case 'max-offset': {
        const { size } = requireFeature(part(need.part), need.feature, 'cylinders')
        const pattern = requireFeature(part(need.part), need.feature, 'cylinders')
        const frame = frameOn(part(need.part), need.feature, 'position')
        const extra = frame.modifier ? size.max - size.min : 0
        const zone = frame.value + extra
        return {
          asks: `The axis of the ${pattern.id} may be ${mm(need.limit)} at most from where it belongs, at any ${pattern.id} size.`,
          steps: [
            extra ? { says: `The widest the zone can get, with the whole bonus from the ${frame.modifier === 'M' ? 'largest' : 'smallest'} ${pattern.id}.`, sum: sum(frame.value, '+', extra) }
              : { says: `The zone is ⌀${mm(zone)} at every ${pattern.id} size.`, sum: mm(zone) },
            { says: 'The axis can be off by half of that, any way.', sum: `${mm(zone)} ÷ 2 = ${mm(zone / 2)}` },
            { says: 'Left of what is allowed.', sum: sum(need.limit, '−', zone / 2) },
          ],
          margin: need.limit - zone / 2,
          means: 'how much further off the axis could be',
        }
      }
      case 'min-wall': {
        const body = part(need.part)
        const [outer, inner] = [requireFeature(body, need.outer, 'cylinders'), requireFeature(body, need.feature, 'cylinders')]
        const frame = frameOn(body, need.feature, 'position')
        const at = [inner.size.min, inner.size.max].map((size) => ({ size, zone: zoneDiameter(inner, frame, size) }))
        const worst = at.reduce((a, b) => (b.size + b.zone > a.size + a.zone + 1e-9 ? b : a.zone <= b.zone || a.size + a.zone > b.size + b.zone + 1e-9 ? a : b))
        const reach = worst.size + worst.zone
        const wall = (outer.size.min - reach) / 2
        return {
          asks: `The wall between the ${need.feature} and the outside of the ${need.outer} must be at least ${mm(need.limit)}.`,
          steps: [
            { says: `The furthest the ${need.feature} can reach: a ⌀${mm(worst.size)} ${need.feature}, plus ${zoneWords(frame, worst.zone)}. This is its ${featureBounds(inner, frame).outer.name}.`, sum: sum(worst.size, '+', worst.zone) },
            { says: `What the smallest ${need.outer} leaves on one side.`, sum: `(${mm(outer.size.min)} − ${mm(reach)}) ÷ 2 = ${mm(wall)}` },
            { says: 'More than is needed.', sum: sum(wall, '−', need.limit) },
          ],
          margin: wall - need.limit,
          means: 'how much thinner the wall could be',
        }
      }
      case 'max-step': {
        const [own, other] = [need.part, need.against].map((id) => profileZone(frameOn(part(id), need.feature, 'profile-of-a-surface')))
        if (!own || !other) throw new Error('A step needs two edges')
        const [proud, back] = [own.outside + other.inside, own.inside + other.outside]
        return {
          asks: `The ${need.part} may stand proud of the ${need.against} by ${mm(need.proud)}, or sit back from it by ${mm(need.recessed)}.`,
          steps: [
            { says: `Furthest proud: the ${need.part} is as far out as its zone allows, and the ${need.against} as far in.`, sum: sum(own.outside, '+', other.inside) },
            { says: `Left of the ${mm(need.proud)} allowed.`, sum: sum(need.proud, '−', proud) },
            { says: `Furthest back: the ${need.part} is as far in as its zone allows, and the ${need.against} as far out.`, sum: sum(own.inside, '+', other.outside) },
            { says: `Left of the ${mm(need.recessed)} allowed.`, sum: sum(need.recessed, '−', back) },
          ],
          margin: Math.min(need.proud - proud, need.recessed - back),
          means: 'the smaller of the two amounts left',
        }
      }
      case 'max-fim': {
        const body = part(need.part)
        const { size } = requireFeature(body, need.feature, 'turned')
        const taper = (size.max - size.min) / 2
        const whole = need.over === 'whole-surface'
        const frames = controlsOn(body, need.feature)
          .filter((c) => c.characteristic === 'circular-runout' || c.characteristic === 'total-runout')
          .map((c) => ({ value: firstSegment(c).value, loose: whole && c.characteristic === 'circular-runout', name: c.characteristic.replace('-', ' ') }))
        const movement = (f: (typeof frames)[number]) => f.value + (f.loose ? taper : 0)
        const tightest = frames.reduce((a, b) => (movement(b) < movement(a) ? b : a))
        const steps: Step[] = tightest.loose
          ? [
              { says: 'Circular runout holds each ring by itself, so the size limits still let the radius change from one end to the other.', sum: `(${mm(size.max)} − ${mm(size.min)}) ÷ 2 = ${mm(taper)}` },
              { says: 'The most an indicator can move as it travels along the turning surface.', sum: sum(tightest.value, '+', taper) },
            ]
          : [{ says: `The most an indicator can move ${whole ? 'as it travels along the turning surface' : 'at any one ring'} is the ${tightest.name} value itself.`, sum: mm(tightest.value) }]
        return {
          asks: `The surface may move ${mm(need.limit)} at most, ${whole ? 'over its whole length' : 'at any one ring'}.`,
          steps: [...steps, { says: 'Left of what is allowed.', sum: sum(need.limit, '−', movement(tightest)) }],
          margin: need.limit - movement(tightest),
          means: 'the indicator movement still allowed',
        }
      }
    }
  })
}
