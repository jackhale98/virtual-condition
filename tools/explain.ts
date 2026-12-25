import { axesOf, type Axis, type CylinderPattern, enclosing, featureBounds, firstSegment, controlsOn, lowering, type Part, type Problem, profileZone, type Reseated, requireFeature, type Segment, sidesOf, skewShift, zoneDiameter } from '../src/engine'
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
 * How much of the room two brackets take away between them because they are not measured the way they seat. Worked out
 * for each end of the bore in turn, from how far each side can be off over its own length.
 */
function lostInRow(seat: Reseated, letter: (axis: Axis) => string): [number, Step[]] {
  const { sides: { long, end, thickness }, order } = seat
  const first = (a: Axis, b: Axis) => order.indexOf(a) < order.indexOf(b)
  const parts: Step[] = [
    ...(first('y', 'z') ? [{ says: `${letter('y')} comes before ${letter('z')}, so the bracket leans with side ${letter('y')}: up to ${mm(long.within)} over its thickness of ${mm(thickness)}.`, sum: `${mm(long.within)} ÷ ${mm(thickness)} = ${(long.within / thickness).toFixed(5)}` }] : []),
    ...(first('x', 'z') ? [{ says: `${letter('x')} comes before ${letter('z')}, so it leans the other way with side ${letter('x')}: up to ${mm(end.within)} over its thickness.`, sum: `${mm(end.within)} ÷ ${mm(thickness)} = ${(end.within / thickness).toFixed(5)}` }] : []),
    ...(first('x', 'y') ? [{ says: `${letter('x')} comes before ${letter('y')}, so the bracket turns with side ${letter('x')}: up to ${mm(end.within)} over its length of ${mm(end.length)}. The bore is ${mm(seat.center[0])} away from that side.`, sum: `${mm(end.within)} ÷ ${mm(end.length)} × ${mm(seat.center[0])} = ${mm(end.within / end.length * seat.center[0])}` }] : []),
  ]
  // Two brackets, each with its sides off as far as they go one way or another. The pin has to miss the metal at both ends of both bores.
  const by = [-1, 0, 1]
  const skews = by.flatMap((a) => [[0, 0], ...[-1, 1].flatMap((s) => [[s, 0], [0, s]])].map(([tip = 0, turn = 0]) => ({ long: a * long.within, end: tip * end.within, turn: turn * end.within })))
  const ends = skews.map((skew) => skewShift(seat, skew))
  const lost = Math.max(...ends.flatMap((a, i) => ends.slice(i).map((b) => 2 * enclosing([...a, ...b]).radius)))
  return [lost, [...parts, { says: 'Two brackets that are off opposite ways put the ends of their bores this far apart.', sum: mm(lost) }]]
}

type Link = Extract<Problem['requirements'][number], { type: 'leaves-room' }>['links'][number]
/** The shortest and the longest that one part of a row can be, from the numbers on its drawing. */
function linkOf(own: Part, link: Link): { link: Link; ends: [number, number]; steps: Step[] } {
  const name = own.id.replaceAll('-', ' ')
  if ('across' in link) {
    const { size: { min, max } } = requireFeature(own, link.across, 'slab')
    const bent = controlsOn(own, link.across).find((c) => c.target.attach === 'size')
    const more = bent ? firstSegment(bent).value : 0
    return { link, ends: [min, max + more], steps: [{ says: bent ? `One ${name}. The frame on its thickness replaces Rule #1, so a thick one can be bent as well.` : `One ${name}, by its limits. By Rule #1 a bent one takes no more room than a thick one.`, sum: `${mm(min)} to ${mm(max + more)}` }] }
  }
  const pattern = requireFeature(own, link.from, 'cylinders')
  const [x = 0, y = 0] = pattern.centers[0] ?? []
  const widest = (id: string) => { const p = requireFeature(own, id, 'cylinders'); return Math.max(...[p.size.min, p.size.max].map((s) => zoneDiameter(p, frameOn(own, id, 'position'), s))) }
  const [zone, end] = [widest(link.from), own.features.find((f) => f.id === link.to)]
  const hole = link.from.replaceAll('-', ' ')
  if (end?.kind === 'cylinders') {
    const [to = 0, up = 0] = end.centers[0] ?? []
    const [basic, other] = [Math.hypot(to - x, up - y), widest(end.id)]
    const off = zone / 2 + other / 2
    return { link, ends: [basic - off, basic + off], steps: [{ says: `From hole to hole on the ${name}. Each of the two can be off by half of its zone of ⌀${mm(zone)}${other === zone ? '' : ` or ⌀${mm(other)}`}.`, sum: `${mm(basic)} ± ${mm(off)}` }] }
  }
  if (end?.kind !== 'plane') throw new Error(`Nothing on the ${own.id} is called ${link.to}`)
  const letter = (id: string) => own.datumFeatures.find((d) => d.feature === id)?.letter ?? ''
  const basic = end.normal === 'y' ? y : x
  const named = frameOn(own, link.from, 'position').datums.map((d) => d.letter)
  // The frame can start from the side across from the one that touches the others.
  const behind = own.features.find((f) => f.kind === 'plane' && f.behind === end.id && named.includes(letter(f.id)))
  const zoneSays = `The axis of its ${hole} can be off by half of its zone of ⌀${mm(zone)}.`
  if (!behind) return { link, ends: [basic - zone / 2, basic + zone / 2], steps: [{ says: `From the ${hole} to side ${letter(end.id)} of one ${name}. ${zoneSays}`, sum: `${mm(basic)} ± ${mm(zone / 2)}` }] }
  const { outside, inside } = profileZone(frameOn(own, behind.id, 'profile-of-a-surface'))
  const ends: [number, number] = [basic - zone / 2 - inside, basic + zone / 2 + outside]
  return { link, ends, steps: [
    { says: `The frame on the ${hole} of the ${name} starts from side ${letter(behind.id)}, but the others touch side ${letter(end.id)}. Between the two is the whole ${name}, and its profile lets that be ${mm(outside)} thicker or ${mm(inside)} thinner.`, sum: `${mm(outside)} and ${mm(inside)}` },
    { says: `From the ${hole} to side ${letter(end.id)}. ${zoneSays}`, sum: `${mm(ends[0])} to ${mm(ends[1])}` },
  ] }
}

type Gap = Extract<Problem['requirements'][number], { type: 'keeps-gap' }>
/**
 * The narrowest and the widest that the gap around a wheel gets, one part after the other. Of whatever has two limits, the one
 * that is worse is taken by itself for each of the two.
 */
function gapSteps({ turns, through, from, to }: Gap, part: (id: string) => Part): { steps: Step[]; margin: number } {
  const name = (id: string) => id.replaceAll('-', ' ')
  const rotor = part(turns.part)
  const wheel = requireFeature(rotor, turns.feature, 'turned').size
  const runout = frameOn(rotor, turns.feature, controlsOn(rotor, turns.feature)[0]?.characteristic ?? '').value
  /** How far the axis of this may be off at this size, and how far at the size where that is most. */
  const off = (own: Part, id: string, size: number) => zoneDiameter(requireFeature(own, id, 'cylinders'), frameOn(own, id, 'position'), size) / 2
  const sizes = (own: Part, id: string) => { const { min, max } = requireFeature(own, id, 'cylinders').size; return [min, max] as const }
  const most = (own: Part, id: string) => Math.max(...sizes(own, id).map((s) => off(own, id, s)))
  const ends = through.map((link) => ({ link, own: part(link.part) }))
  const last = ends.at(-1)
  if (!last) throw new Error('Nothing is around the wheel')
  const around = last.link.to

  const lost: { says: string; of: number }[] = [
    { says: `The ${name(turns.feature)} turns about its bearings with a runout of ${mm(runout)}, so its middle is off by half of that.`, of: runout / 2 },
    { says: `The play of ${mm(turns.play)} in the bearings lets the shaft lie half of that to one side.`, of: turns.play / 2 },
    ...ends.flatMap(({ link, own }, i) => {
      const letters = frameOn(own, link.to, 'position').datums.map((d) => own.datumFeatures.find((f) => f.letter === d.letter)).filter((d) => d !== undefined)
      const start = letters.find((d) => own.features.some((f) => f.id === d.feature && f.kind === 'cylinders'))
      const placed = (id: string) => controlsOn(own, id).some((c) => c.characteristic === 'position')
      const between = start?.feature === link.from ? [] : [link.from, start?.feature ?? ''].filter(placed)
      const before = ends[i - 1]
      const fits = before && ([[before.own, before.link.to], [own, link.from]] as const).map(([p, id]) => sizes(p, id))
      /** The next part goes on this one, so a bonus counts only together with the room that goes with it. */
      const next = ends[i + 1]
      const zone = next ? Math.max(...sizes(own, link.to).map((s) => off(own, link.to, s) - s / 2)) + sizes(own, link.to)[0] / 2 : 0
      return [
        ...(fits ? [{ says: `The largest ${name(link.from)} on the smallest ${name(before.link.to)} leaves room to one side: half of ${mm(fits[1]?.[1] ?? 0)} − ${mm(fits[0]?.[0] ?? 0)}.`, of: ((fits[1]?.[1] ?? 0) - (fits[0]?.[0] ?? 0)) / 2 }] : []),
        ...between.map((id) => ({ says: `The ${name(link.to)} is measured from ${letters.map((d) => d.letter).join(' and ')}, but what has to be in line with it is the ${name(link.from)}. So where the ${name(id)} is counts too: half of its zone.`, of: most(own, id) })),
        ...(next ? [{ says: frameOn(own, link.to, 'position').modifier ? `The axis of the ${name(link.to)} is off by half of its zone, bonus included, at the size where that and the room around it come to the most.` : `The axis of the ${name(link.to)} is off by half of its zone.`, of: zone }] : []),
      ]
    }),
  ]
  const all = lost.reduce((total, l) => total + l.of, 0)
  const zoneAt = (s: number) => off(last.own, around, s)
  const [tight, loose] = [-1, 1].map((way) => sizes(last.own, around).map((s) => ({ s, reach: zoneAt(s) + (way * s) / 2 })).reduce((a, b) => (b.reach > a.reach ? b : a)).s) as [number, number]
  const narrow = tight / 2 - wheel.max / 2 - zoneAt(tight) - all
  const wide = loose / 2 - wheel.min / 2 + zoneAt(loose) + all
  return {
    margin: Math.min(narrow - from, to - wide),
    steps: [
      ...lost.map((l) => ({ says: l.says, sum: mm(l.of) })),
      { says: 'All of these can point the same way.', sum: `${lost.map((l) => mm(l.of)).join(' + ')} = ${mm(all)}` },
      { says: `Narrowest: a ${name(around)} of ⌀${mm(tight)} around a wheel of ⌀${mm(wheel.max)}, off by half of its own zone${frameOn(last.own, around, 'position').modifier ? ' at that size' : ''} and by all of the rest.`, sum: `${mm(tight / 2)} − ${mm(wheel.max / 2)} − ${mm(zoneAt(tight))} − ${mm(all)} = ${mm(narrow)}` },
      { says: `The blades need ${mm(from)}.`, sum: sum(narrow, '−', from) },
      { says: `Widest, on the other side: ⌀${mm(loose)} around ⌀${mm(wheel.min)}.`, sum: `${mm(loose / 2)} − ${mm(wheel.min / 2)} + ${mm(zoneAt(loose))} + ${mm(all)} = ${mm(wide)}` },
      { says: `More than ${mm(to)} costs the boost. The smaller of the two decides.`, sum: sum(to, '−', wide) },
    ],
  }
}

/**
 * The worst case for each requirement, worked by hand in small steps for the reviewer to follow. It is
 * written apart from the judge, and a test checks that both end with the same margin.
 */
export function explain(problem: Problem, ...drawings: Part[]): Calculation[] {
  const part = (id: string): Part => {
    const found = [...drawings, ...problem.parts].find((p) => p.id === id)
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
      case 'screws-through': {
        const [base, cover] = need.parts.map(part) as [Part, Part]
        const threads = base.features.find((f): f is CylinderPattern => f.kind === 'cylinders')
        if (!threads || !base.thickness || !cover.thickness) throw new Error('Screws need tapped holes, and both parts need a thickness')
        const frame = frameOn(base, threads.id, 'position')
        const hole = extreme(cover, -1)
        const [screw, length, tall] = [threads.size.max, base.thickness.min, cover.thickness.max]
        const inner = hole.size - hole.zone
        const { projected } = frame
        const [zone, past] = projected === undefined ? [length, tall] : [projected, Math.max(0, tall - projected)]
        const room = frame.value * (1 + (2 * past) / zone)
        const where = projected === undefined ? `The zone is inside the ${base.id}, over a thread that can be as short as ${mm(length)}.` : `The zone stands ${mm(projected)} up from the face.`
        return {
          asks: `Every screw must go through the ${cover.id} and into the ${base.id}, every time.`,
          steps: [
            past > 0
              ? { says: `${where} A screw can cross it from one side to the other, and goes on leaning for another ${mm(past)}, to the top of the thickest ${cover.id}. There it can be anywhere in a circle this wide.`, sum: `${mm(frame.value)} × (1 + 2 × ${mm(past)} ÷ ${mm(zone)}) = ${mm(room)}` }
              : { says: `${where} That is past the top of the thickest ${cover.id}, ${mm(tall)}, so the screw stays in the zone all the way.`, sum: mm(room) },
            { says: `The most room a screw can take: ⌀${mm(screw)}, plus that.`, sum: sum(screw, '+', room) },
            { says: `The least room a hole in the ${cover.id} can leave: a ⌀${mm(hole.size)} hole, less ${zoneWords(hole.frame, hole.zone)}. This is its ${hole.bounds.inner.name}.`, sum: sum(hole.size, '−', hole.zone) },
            { says: 'What is left between them.', sum: sum(inner, '−', screw + room) },
          ],
          margin: inner - screw - room,
          means: 'on diameter: how much smaller every hole could be and still take its screw',
        }
      }
      case 'lowers-over':
      case 'seats-in': {
        const [base, over] = need.parts.map(part) as [Part, Part]
        const seated = need.type === 'seats-in'
        const { threads, frame, depth, stud, stands, hole, holeFrame, through, lip } = lowering(base, over, need.studs, seated)
        const inner = featureBounds(hole, holeFrame).inner
        const tall = lip ? Math.min(stands, lip.high + through) : stands
        const { projected } = frame
        const [long, past] = projected === undefined ? [depth, tall] : [projected, Math.max(0, tall - projected)]
        const room = zoneDiameter(threads, frame, stud) * (1 + (2 * past) / long)
        const lost = lip ? Math.max(0, lip.shift - lip.play) : 0
        const highest = seated ? `the top of the thickest ${over.id} as its lip goes in, ${mm(tall)} up` : `the tip of the longest stud, ${mm(tall)} up`
        const from = lip && lip.shift > 0 ? `The threads are not measured from what the lip goes into, but from something that can be anywhere in a circle of ⌀${mm(lip.shift)} around it.` : undefined
        return {
          asks: seated ? `Then the lip of the ${over.id} must go into the ${base.id} every time, with the studs in its holes.` : `The ${over.id} must come down over every stud in the ${base.id}, every time.`,
          steps: [
            past > 0
              ? { says: `${projected === undefined ? `The zone is inside the ${base.id}, over a thread that can be as short as ${mm(depth)}.` : `The zone stands ${mm(projected)} up from the face.`} A stud can cross it from one side to the other, and goes on leaning for another ${mm(past)}, to ${highest}. There it can be anywhere in a circle this wide.`, sum: `${mm(zoneDiameter(threads, frame, stud))} × (1 + 2 × ${mm(past)} ÷ ${mm(long)}) = ${mm(room)}` }
              : { says: `The zone stands ${mm(projected ?? 0)} up from the face. That is as high as ${highest}, or higher, so the studs stay in it all the way.`, sum: mm(room) },
            { says: `The most room a stud can take: ⌀${mm(stud)}, plus that.`, sum: sum(stud, '+', room) },
            { says: `The least room a hole in the ${over.id} can leave. This is its ${inner.name}.`, sum: `⌀${mm(inner.diameter)}` },
            ...(from ? [{ says: `${from} All the studs are off together by as much. The lip has ${mm(lip?.play ?? 0)} of room, so the ${over.id} can only follow by that.`, sum: sum(lip?.shift ?? 0, '−', lip?.play ?? 0) }] : []),
            { says: 'What is left between them.', sum: lost ? `${mm(inner.diameter)} − ${mm(stud + room)} − ${mm(lost)} = ${mm(inner.diameter - stud - room - lost)}` : sum(inner.diameter, '−', stud + room) },
          ],
          margin: inner.diameter - stud - room - lost,
          means: 'on diameter: how much smaller every hole could be and still go over its stud',
        }
      }
      case 'passes-through': {
        const own = part(need.part)
        const feature = requireFeature(own, need.feature, 'cylinders')
        const control = controlsOn(own, need.feature).find((c) => c.target.attach === 'size')
        const other = typeof need.opening === 'string' ? part(need.opening).features.find((f): f is CylinderPattern => f.kind === 'cylinders' && f.material === 'internal') : undefined
        const opening = typeof need.opening === 'number' ? need.opening : other?.size.min ?? NaN
        const what = need.feature === 'boss' ? 'boss' : own.id
        const { min, max } = feature.size
        const frame = control && firstSegment(control)
        const at = [max, min].map((size) => ({ size, zone: frame ? zoneDiameter(feature, frame, size) : 0 })) as [{ size: number; zone: number }, { size: number; zone: number }]
        // Both reach the same with MMC. The one with no bonus is easier to follow.
        const worst = at[1].size + at[1].zone > at[0].size + at[0].zone + 1e-9 ? at[1] : at[0]
        const needs = worst.size + worst.zone
        return {
          asks: `Every ${what} must go into ${other ? `every ${String(need.opening)}` : `a ⌀${mm(opening)} opening as long as itself`}.`,
          steps: [
            ...(other ? [{ says: `The smallest hole in the ${String(need.opening)}. By Rule #1 it is a perfect one.`, sum: `⌀${mm(opening)}` }] : []),
            frame
              ? { says: `The most room the ${what} can need: at ⌀${mm(worst.size)}, plus ${zoneWords(frame, worst.zone)}. This is its ${featureBounds(feature, frame).outer.name}.`, sum: sum(worst.size, '+', worst.zone) }
              : { says: `The most room the ${what} can need. No frame is on its size, so by Rule #1 it stays inside a perfect one of its largest size.`, sum: `⌀${mm(needs)}` },
            { says: 'What is left between them.', sum: sum(opening, '−', needs) },
          ],
          margin: opening - needs,
          means: 'on diameter: how much smaller the opening could be',
        }
      }
      case 'max-clearance': {
        const from = (material: CylinderPattern['material'], id: string) => part(id).features.find((f): f is CylinderPattern => f.kind === 'cylinders' && f.material === material)
        // A bushing is round outside too, so the part with a hole is found first, and the pin is on the other.
        const holed = need.parts.find((id) => from('internal', id))
        const [hole, pin] = [from('internal', holed ?? ''), from('external', need.parts.find((id) => id !== holed) ?? '')]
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
      case 'center-distance': {
        const own = part(need.part)
        const [from, to] = [need.from, need.to].map((id) => requireFeature(own, id, 'cylinders'))
        const letter = own.datumFeatures.find((d) => d.feature === need.from)?.letter
        if (!from || !to) throw new Error('A distance needs two bores')
        const frame = frameOn(own, need.to, 'position')
        const widest = (pattern: CylinderPattern, segment: Segment) => Math.max(...[pattern.size.min, pattern.size.max].map((s) => zoneDiameter(pattern, segment, s)))
        const zone = widest(to, frame)
        const place = letter === undefined ? -1 : frame.datums.findIndex((d) => d.letter === letter)
        const upright = controlsOn(own, need.from).find((c) => c.characteristic === 'perpendicularity')
        const first = widest(from, frameOn(own, need.from, 'position'))
        const lean = upright ? Math.min(first, widest(from, firstSegment(upright))) : first
        const share = place < 0 ? first / 2 : place === 0 ? 0 : lean / 2
        const off = zone / 2 + share
        return {
          asks: `The axes of bores ${need.from} and ${need.to} may be ${mm(need.limit)} at most nearer or further than their basic distance, at either face.`,
          steps: [
            { says: `The ${need.to} axis can be off by half of its zone of ⌀${mm(zone)}.`, sum: `${mm(zone)} ÷ 2 = ${mm(zone / 2)}` },
            place < 0 ? { says: `Its frame does not name the ${need.from} bore, so that one can be off as well, by half of its own zone of ⌀${mm(first)}.`, sum: `${mm(first)} ÷ 2 = ${mm(share)}` }
              : place === 0 ? { says: `The frame starts from datum ${String(letter)}, so the zone leans with that bore and nothing else comes in.`, sum: mm(0) }
              : { says: `The zone stands square to the face, at the middle of datum ${String(letter)}. That bore can lean ${mm(lean)} from end to end, so at a face it is half of that away.`, sum: `${mm(lean)} ÷ 2 = ${mm(share)}` },
            { says: 'Both at once, straight toward each other or straight apart.', sum: sum(zone / 2, '+', share) },
            { says: 'Left of what is allowed.', sum: sum(need.limit, '−', off) },
          ],
          margin: need.limit - off,
          means: 'how much further off the distance could be',
        }
      }
      case 'lines-up': {
        const own = part(need.part)
        const { zone, size, frame, bounds } = extreme(own, -1)
        const sides = sidesOf(own)
        const [center] = requireFeature(own, need.feature, 'cylinders').centers
        const named = axesOf(own, frame.datums.map((d) => d.letter))
        const seated = axesOf(own, own.seating)
        if (!sides || !center || !named || !seated) throw new Error(`${own.id} is not measured from its face and two sides`)
        const order = [...named, ...seated.filter((a) => !named.includes(a))]
        const letter = (axis: Axis) => own.seating[seated.indexOf(axis)] ?? ''
        const words = (axes: readonly Axis[]) => axes.map(letter).join(', then ')
        const right = order.join() === seated.join()
        const [lost, how] = right ? [0, []] : lostInRow({ sides, order, center }, letter)
        const open = size - zone
        return {
          asks: `One straight ⌀${mm(need.pin)} pin must go through any three of these brackets, mounted in a row.`,
          steps: [
            { says: `The least room one bore can leave: ⌀${mm(size)}, less ${zoneWords(frame, zone)}. This is its ${bounds.inner.name}.`, sum: sum(size, '−', zone) },
            { says: right ? `The frame names the datums in the order the bracket seats: ${words(order)}. Each bore is then where the drawing says once the bracket is mounted, whatever its sides are like.`
              : `The bracket seats on ${words(seated)}, but the frame measures it from ${words(order)}. So every bracket lies a little differently where it is used than where it was measured.`, sum: right ? 'nothing lost' : 'see below' },
            ...how,
            ...(right ? [] : [{ says: 'What is left for the pin.', sum: sum(open, '−', lost) }]),
            { says: 'What is left around the pin.', sum: sum(open - lost, '−', need.pin) },
          ],
          margin: open - lost - need.pin,
          means: 'on diameter: how much thicker the pin could be and still go through all three',
        }
      }
      case 'aims-at': {
        const own = part(need.part)
        const { thickness: deep } = own
        if (!deep) throw new Error(`Nothing says how deep ${need.feature} is`)
        const pattern = requireFeature(own, need.feature, 'cylinders')
        const place = frameOn(own, need.feature, 'position')
        const square = controlsOn(own, need.feature).find((c) => c.characteristic === 'perpendicularity')
        const upright = square && firstSegment(square)
        const at = [pattern.size.min, pattern.size.max].map((size) => {
          const zone = zoneDiameter(pattern, place, size)
          const held = upright && zoneDiameter(pattern, upright, size)
          return { size, zone, held, lean: Math.min(zone, held ?? Infinity) }
        })
        const above = need.distance - deep.min
        const missed = ({ zone, lean }: (typeof at)[number]) => zone / 2 + (lean * above) / deep.min
        const worst = at.reduce((a, b) => (missed(b) > missed(a) + 1e-9 ? b : a))
        const { size, zone, held, lean } = worst
        const grown = (lean * above) / deep.min
        const bonus = (frame: Segment, value: number) => (value > frame.value + 1e-9 ? `, bonus of a ⌀${mm(size)} bore included` : '')
        return {
          asks: `A beam along the axis of the ${need.feature.replaceAll('-', ' ')} must land within ${mm(need.limit)} of its mark, ${mm(need.distance)} above the face that the part stands on.`,
          steps: [
            { says: `Where the beam leaves the bore, it can be off by half of the position zone of ⌀${mm(zone)}${bonus(place, zone)}.`, sum: `${mm(zone)} ÷ 2 = ${mm(zone / 2)}` },
            held !== undefined && held <= zone + 1e-9 && upright
              ? { says: `Perpendicularity lets the axis lean by ${mm(lean)} from end to end${bonus(upright, held)}.`, sum: mm(lean) }
              : { says: 'Nothing holds the axis more upright than the position zone does, so it can lean from one side of that to the other.', sum: mm(lean) },
            { says: `The shortest bore is ${mm(deep.min)} long, and the mark is ${mm(above)} above its top. So the beam leans on by this much more.`, sum: `${mm(lean)} × ${mm(above)} ÷ ${mm(deep.min)} = ${mm(grown)}` },
            { says: 'Both together, the same way.', sum: sum(zone / 2, '+', grown) },
            { says: 'What is left of the ring.', sum: sum(need.limit, '−', zone / 2 + grown) },
          ],
          margin: need.limit - zone / 2 - grown,
          means: 'how much further off the beam could land',
        }
      }
      case 'closes-on': {
        const { radius } = requireFeature(part(need.part), need.feature, 'cradle')
        const { value, unequal } = frameOn(part(need.part), need.feature, 'profile-of-a-surface')
        const { outside, inside } = profileZone({ value, unequal })
        const what = need.feature.replaceAll('-', ' ')
        const [least, most] = [2 * (radius - outside), 2 * (radius + inside)]
        const [tight, loose] = [least - need.size.max, need.play - (most - need.size.min)]
        return {
          asks: `Two halves made to this drawing, one of them as its mirror image, must close around a motor of ⌀${mm(need.size.min)} to ⌀${mm(need.size.max)}. It may have ${mm(need.play)} of room at most, straight across.`,
          steps: [
            { says: `The zone is ${mm(value)} wide. ${unequal === undefined ? 'Without Ⓤ, half of it is on each side of the true profile' : `${mm(outside)} of it is outside the true profile, as the number after Ⓤ says`}. Outside is toward the motor, where there should be no material.`, sum: `${mm(outside)} toward it, ${mm(inside)} away` },
            { says: `The least room: the ${what} of both halves is as shallow as it may be.`, sum: `2 × (${mm(radius)} − ${mm(outside)}) = ${mm(least)}` },
            { says: 'What the largest motor leaves of that. Below zero, the halves stay open.', sum: sum(least, '−', need.size.max) },
            { says: `The most room: the ${what} of both halves is as deep as it may be.`, sum: `2 × (${mm(radius)} + ${mm(inside)}) = ${mm(most)}` },
            { says: 'What the smallest motor has around it then.', sum: sum(most, '−', need.size.min) },
            { says: 'Left of the room it may have. The smaller of the two decides.', sum: sum(need.play, '−', most - need.size.min) },
          ],
          margin: Math.min(tight, loose),
          means: 'how much larger the motor could be, or how much more room it could have, whichever is less',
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
          asks: `The wall between the ${need.feature} and the outside${need.outer === 'outside' ? '' : ` of the ${need.outer}`} must be at least ${mm(need.limit)}.`,
          steps: [
            { says: `The furthest the ${need.feature} can reach: a ⌀${mm(worst.size)} ${need.feature}, plus ${zoneWords(frame, worst.zone)}. This is its ${featureBounds(inner, frame).outer.name}.`, sum: sum(worst.size, '+', worst.zone) },
            { says: `What the smallest ${need.outer} leaves on one side.`, sum: `(${mm(outer.size.min)} − ${mm(reach)}) ÷ 2 = ${mm(wall)}` },
            { says: 'More than is needed.', sum: sum(wall, '−', need.limit) },
          ],
          margin: wall - need.limit,
          means: 'how much thinner the wall could be',
        }
      }
      case 'max-gap':
      case 'max-variation': {
        const own = part(need.part)
        const { size, from } = requireFeature(own, need.feature, 'slab')
        const gap = need.type === 'max-gap'
        const spread = size.max - size.min
        const frames = controlsOn(own, need.feature).map((c) => ({ name: c.characteristic, onSize: c.target.attach === 'size', segment: firstSegment(c) }))
        const middle = from === undefined ? frames.find((f) => f.onSize)?.segment : undefined
        const bySize = !middle ? { reach: spread, step: { says: gap ? 'By Rule #1 the whole part fits between two planes at its largest thickness. The thinnest part has the most room to bend there.' : 'The thickness alone lets one side be this much thicker than the other. A face that is only held flat can still tilt that far.', sum: sum(size.max, '−', size.min) } }
          : middle.modifier === 'M' ? { reach: middle.value + spread, step: { says: 'The frame on the thickness replaces Rule #1. At MMC the thinnest part gets the whole bonus.', sum: sum(middle.value, '+', spread) } }
          : { reach: middle.value + spread / 2, step: { says: 'The frame on the thickness replaces Rule #1. It holds the plane halfway through, and the face can be off from there by half of the thickness limits.', sum: `${mm(middle.value)} + ${mm(spread)} ÷ 2 = ${mm(middle.value + spread / 2)}` } }
        const onFace = frames.filter((f) => !f.onSize && (gap || f.name === 'parallelism')).sort((a, b) => a.segment.value - b.segment.value)[0]
        const [reach, step] = onFace && onFace.segment.value < bySize.reach ? [onFace.segment.value, { says: `The most the face can ${gap ? 'be off a flat plane' : 'rise from one side to the other'} is the ${onFace.name} value itself.`, sum: mm(onFace.segment.value) }] as const : [bySize.reach, bySize.step] as const
        return {
          asks: gap ? `No gap under the face may be wider than ${mm(need.limit)}.` : `The height of the face may change by ${mm(need.limit)} at most, measured from the face it stands on.`,
          steps: [step, { says: 'Left of what is allowed.', sum: sum(need.limit, '−', reach) }],
          margin: need.limit - reach,
          means: gap ? 'how much wider the gap could be' : 'how much more it could vary',
        }
      }
      case 'thickness-within': {
        const { size } = requireFeature(part(need.part), need.feature, 'slab')
        const [over, under] = [need.to - size.max, size.min - need.from]
        return {
          asks: `The ${need.part} may be ${mm(need.from)} to ${mm(need.to)} thick, everywhere.`,
          steps: [
            { says: 'What is left at its thickest. The thickness limits count at every place, and no frame on the face changes them.', sum: sum(need.to, '−', size.max) },
            { says: 'What is left at its thinnest. The smaller of the two decides.', sum: sum(size.min, '−', need.from) },
          ],
          margin: Math.min(over, under),
          means: 'how much thicker or thinner it could be',
        }
      }
      case 'max-step': {
        const [own, other] = [need.part, need.against].map((id) => profileZone(frameOn(part(id), need.feature, 'profile-of-a-surface')))
        if (!own || !other) throw new Error('A step needs two edges')
        const [proud, back] = [own.outside + other.inside, own.inside + other.outside]
        const which = need.at === undefined ? `The ${need.part}` : `At its ${need.feature} edge, the ${need.part}`
        return {
          asks: `${which} may stand proud of the ${need.against} by ${mm(need.proud)}, or sit back from it by ${mm(need.recessed)}.`,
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
        const bySize = (size.max - size.min) / 2
        const whole = need.over === 'whole-surface'
        // With one surface there is nothing to mix it up with.
        const several = problem.requirements.filter((r) => r.type === 'max-fim').length > 1
        const own = controlsOn(body, need.feature)
        const form = Math.min(Infinity, ...own.filter((c) => c.characteristic === 'cylindricity').map((c) => firstSegment(c).value))
        const taper = Math.min(bySize, form)
        const frames = own
          .filter((c) => c.characteristic === 'circular-runout' || c.characteristic === 'total-runout')
          .map((c) => ({ value: firstSegment(c).value, loose: whole && c.characteristic === 'circular-runout', name: c.characteristic.replace('-', ' ') }))
        const movement = (f: (typeof frames)[number]) => f.value + (f.loose ? taper : 0)
        const tightest = frames.reduce((a, b) => (movement(b) < movement(a) ? b : a))
        const steps: Step[] = tightest.loose
          ? [
              { says: 'Circular runout holds each ring by itself, so the size limits still let the radius change from one end to the other.', sum: `(${mm(size.max)} − ${mm(size.min)}) ÷ 2 = ${mm(bySize)}` },
              ...(form < bySize ? [{ says: 'Cylindricity lets the radius change by less than that.', sum: mm(form) }] : []),
              { says: 'The most an indicator can move as it travels along the turning surface.', sum: sum(tightest.value, '+', taper) },
            ]
          : [{ says: `The most an indicator can move ${whole ? 'as it travels along the turning surface' : 'at any one ring'} is the ${tightest.name} value itself.`, sum: mm(tightest.value) }]
        return {
          asks: `The ${several ? need.feature.replaceAll('-', ' ') : 'surface'} may move ${mm(need.limit)} at most, ${whole ? 'over its whole length' : 'at any one ring'}.`,
          steps: [...steps, { says: 'Left of what is allowed.', sum: sum(need.limit, '−', movement(tightest)) }],
          margin: need.limit - movement(tightest),
          means: 'the indicator movement still allowed',
        }
      }
      case 'keeps-gap': {
        const { steps, margin } = gapSteps(need, part)
        return {
          asks: `All the way around the ${need.turns.feature.replaceAll('-', ' ')}, the gap has to stay between ${mm(need.from)} and ${mm(need.to)} while it turns.`,
          steps, margin, means: 'how much of the gap is left over on one side',
        }
      }
      case 'leaves-room': {
        const rows = need.links.map((link) => linkOf(part(link.part), link))
        const [least, most] = (['least', 'most'] as const).map((which) => rows.reduce((left, { link, ends }) => left + (link.gives ? 1 : -1) * link.times * ends[(which === 'least') === link.gives ? 0 : 1], 0)) as [number, number]
        // The room there is comes first, and everything that takes some of it follows.
        const row = (which: 0 | 1) => rows.map(({ link, ends }, i) => `${i ? (link.gives ? ' + ' : ' − ') : ''}${link.times > 1 ? `${link.times} × ` : ''}${mm(ends[link.gives ? which : which ? 0 : 1])}`).join('')
        return {
          asks: `When all of them stand in a row, ${mm(need.from)} to ${mm(need.to)} of room must be left over.`,
          steps: [
            ...rows.flatMap((r) => r.steps),
            { says: 'The least room that is left: the gap as short as it may be, and everything in it as long.', sum: `${row(0)} = ${mm(least)}` },
            { says: `More than the ${mm(need.from)} it needs. Below zero, the last one doesn't go in.`, sum: sum(least, '−', need.from) },
            { says: 'The most room that is left: the gap as long as it may be, and everything in it as short.', sum: `${row(1)} = ${mm(most)}` },
            { says: `Left of the ${mm(need.to)} it may be. The smaller of the two decides.`, sum: sum(need.to, '−', most) },
          ],
          margin: Math.min(least - need.from, need.to - most),
          means: 'how much less, or how much more, room there could be',
        }
      }
    }
  })
}
