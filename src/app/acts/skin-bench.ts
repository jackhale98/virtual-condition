import type { Vec2 } from '../../engine'
import { needleAt } from '../../stage/needle'
import type { Point3 } from '../../stage/stage'
import { type SkinLook, onSkin, SkinScenery } from '../../stage/skin-scenery'
import { CUT, heightOn, IN_WING, ON_PLATE, placed, type SkinPlan, type Skins, type SkinShaped, skinShape } from '../../stage/skin-shape'
import type { LensView } from '../Lens'
import type { Director, Moment, Spot } from './director'
import { DATUMS, holesOn, readSkinLive, REST } from './skin-live'
import { intoIt } from './skin-words'
import type { SkinScene } from './types'

/** How far around its middle the lens sees, in mm on the stage. Steps are small. */
const REACH = 8.5
/** Rows of yarn: ahead of the panel, on it, and behind it. In real mm from its front edge. */
const ROWS = [-46, 17, 66, 219, 266]

/** What the lens can look at: the two edges that meet the wing, or on a page of the handbook first where the two stretches meet. */
type Place = Spot & { at: 'start' | 'end' | 'meets' }
const placesOf = ({ stretches, wing }: Pick<SkinPlan, 'stretches' | 'wing'>): Place[] => {
  const edges = stretches.map((s): Place => {
    const [name, letter] = s.meets === 'end' ? ['Rear edge', s.between[1]] : ['Front edge', s.between[0]]
    return { name, where: `the ${name.toLowerCase()} of the panel, at ${letter}`, next: 'place', at: s.meets }
  })
  const letter = stretches[0]?.between[1] ?? ''
  return wing ? edges : [{ name: `At ${letter}`, where: `the skin at ${letter}, where the two stretches meet`, next: 'place', at: 'meets' }, ...edges]
}
const spotsOf = (plan: Pick<SkinPlan, 'stretches' | 'wing'>): Spot[] => placesOf(plan).map(({ name, where, next }) => ({ name, where, next }))

export const skinDirector: Director<SkinScene, SkinLook> = {
  scenery: (plan) => new SkinScenery(plan),
  spots: spotsOf,
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** Where the lens looks: at the skin next to one of the two edges, seen from the front with the air from the left. */
const edgeAt = (shape: SkinShaped, i: number, off = 0): Vec2 => skinPoint(shape, i ? 'end' : 'start', off)
const skinPoint = (shape: SkinShaped, at: Place['at'], off = 0): Vec2 => { const x = { start: 0, meets: shape.meets, end: shape.long }[at]; return [shape.along(x), shape.high(x, off)] }

function flags({ letters }: SkinPlan, shape: SkinShaped): NonNullable<Moment<SkinLook>['flags']> {
  const [near] = shape.sides
  const [front, rear] = [shape.along(0), shape.along(shape.long)]
  return [
    { letter: letters.landing, at: onSkin(rear + 4, near + 10, ON_PLATE) },
    { letter: letters.front, at: onSkin(front - 4, near + 18, ON_PLATE + 4) },
    { letter: letters.side, at: onSkin(front + 26, near - 4, ON_PLATE + 2) },
  ]
}

function liveMoment({ part, made, view, plan }: Extract<SkinScene, { mode: 'live' }>, phase: number): Moment<SkinLook> {
  const { shape, off, look, own } = readSkinLive(part, made, view, plan, phase)
  const { stance, outline, sides } = look.panel
  const [near, far] = sides
  const at = (u: number, v: number, z: number): Point3 => placed(stance, [u, v, z])
  const index = Math.max(0, plan.stretches.findIndex((s) => s.feature === view))
  const usual = placesOf(plan)
  // The edge that the rules move is the first that the lens looks at.
  const order = plan.wing && index ? usual.toReversed() : usual
  const back = Math.max(...outline.map((p) => p[0]))
  const offAt = (at: Place['at']) => off[{ start: 0, meets: shape.places.indexOf(shape.meets), end: off.length - 1 }[at]] ?? 0
  /** The zones of the stretches that this place is on. */
  const zoneOf = (at: Place['at']) => {
    const [front, rear] = [0, shape.meets].map((x) => look.zones.find((z) => z.upper[0]?.[0] === shape.along(x)))
    if (at !== 'meets') return (at === 'start' ? front : rear)?.outline
    return front && rear && shape.strip([...front.upper, ...rear.upper], [...front.lower, ...rear.lower])
  }
  const front = shape.along(0)
  return {
    look, view: 0, flags: flags(plan, shape), spots: order,
    ...(view === DATUMS && {
      close: [
        { name: `Face ${plan.letters.landing}`, where: `the middle of face ${plan.letters.landing}`, at: at(0, near, 1), slider: 'bow' },
        { name: `Face ${plan.letters.front}`, where: `the top of face ${plan.letters.front}`, at: at(front, near, shape.high(0)), slider: 'front' },
        { name: `Face ${plan.letters.side}`, where: `the top of face ${plan.letters.side}`, at: at(shape.along(shape.long * 0.75), near, shape.high(shape.long * 0.75)), slider: 'side' },
      ],
    }),
    ...(view === REST && {
      close: [
        { name: 'Width', where: 'the far side of the panel', at: at(shape.along(shape.long * 0.3), far, shape.high(shape.long * 0.3)), slider: 'wide' },
        { name: 'Rear edge', where: 'the rear edge of the panel', at: at(back, near, shape.high(shape.long)), slider: 'long' },
      ],
    }),
    spot: (n) => {
      const { at: here } = order[n] ?? usual[0] as Place
      const [[u, z], [, home]] = [skinPoint(shape, here, offAt(here)), skinPoint(shape, here)]
      return { now: at(u, near, z), home: at(u, near, home) }
    },
    lens(n): LensView | undefined {
      if (!own) return undefined
      const { at: here } = order[n] ?? usual[0] as Place
      const free = !own.zone.limited || own.hold.free.length > 0
      const d = offAt(here)
      return {
        kind: 'edge', front: true, center: skinPoint(shape, here), reach: REACH, cover: outline, profile: look.profile, zone: zoneOf(here),
        caption: free && here === plan.stretches[index]?.meets ? 'free to wander' : Math.abs(d) < 5e-3 ? 'on true profile' : `${Math.abs(d).toFixed(2)} ${d > 0 ? 'up' : 'down'}`,
      }
    },
    tie(note) {
      const zone = look.zones.find((z) => z.filled)
      const on = (x: number, line: readonly Vec2[] = outline) => { const u = shape.along(x); const p = line.reduce((a, b) => (Math.abs(b[0] - u) < Math.abs(a[0] - u) ? b : a)); return at(p[0], near, p[1]) }
      const x = index ? shape.long * 0.8 : shape.long * 0.2
      switch (note.about) {
        case 'zone': return on(x, zone?.upper)
        case 'loose': return on(x, shape.top(off))
        case 'held': return onSkin(front - 7, near + 24, ON_PLATE + 2)
        case 'face': return at(shape.along(shape.long * 0.12), near, 0.4)
        case 'sides': return at(front + 0.4, near + 14, shape.high(0) * 0.6)
        case 'lengths': return at(shape.along(shape.long * 0.12), far, shape.high(shape.long * 0.12))
        default: return on(x)
      }
    },
  }
}

function releaseMoment({ timeline, time, plan, factor, made, scrap, around, needs, scrapping }: Extract<SkinScene, { mode: 'release' }>): Moment<SkinLook> {
  const pose = timeline.poseAt(time)
  const shape = skinShape(plan, factor)
  const { scrapped, ...stance } = pose.panel
  const skins: Skins = scrapped && scrap ? scrap : made
  const off = shape.spread(skins)
  const outline = shape.panel(off)
  const flat = shape.level(0)
  const mounted = !scrapped && Math.abs(pose.wing.aside) < 0.02 && stance.lift < IN_WING + 0.05
  const steps = plan.stretches.map((_, i) => shape.step(i, plan.wing?.steps[i] ?? { proud: 0, recessed: 0 }, off, around))
  // The judge has the last word. This only says at which edge it goes wrong.
  const bad = needs.map((n) => n.margin < -1e-6)
  const zones = plan.stretches.map((s, i) => { const zone = pose.zones > 0.5 ? zoneIn(timeline, s.feature) : undefined; return zone && { ...shape.zone(i, zone), filled: true } })
  /** Whether the edge of a scrapped panel is outside the zone that it was measured against. */
  const missed = (i: number) => { const [d, zone] = [(i ? off.at(-1) : off[0]) ?? 0, zoneIn(timeline, plan.stretches[i]?.feature ?? '')]; return zone !== undefined && (d > zone.outside + 1e-6 || d < -zone.inside - 1e-6) }
  const wing = shape.wingAt(around)
  const edges = [shape.along(0), shape.along(shape.rear)]
  const breaks = bad.flatMap((b, i) => (b ? [edges[i] as number] : []))
  const skinLine = (): Vec2[] => {
    if (!wing) return []
    const tops = (from: number, to: number) => Array.from({ length: 25 }, (_, i): Vec2 => { const x = from + ((to - from) * i) / 24; return [shape.along(x), wing.skin(x)] })
    return [...tops(-0.48 * shape.long, -0.5), ...shape.top(off), ...tops(shape.rear + 0.5, 1.75 * shape.long)]
  }

  const probeAt = (): SkinLook['probe'] => {
    if (Math.abs(pose.probe.aside) >= 1 || pose.wing.aside < 1) return undefined
    const i = pose.probe.on > 0.5 ? 1 : 0
    const inset = 1.6
    const u = shape.along(0) + inset + (shape.along(shape.long) - shape.along(0) - 2 * inset) * pose.probe.on
    const now = (i ? off.at(-1) : off[0]) ?? 0
    const zone = zoneIn(timeline, plan.stretches[i]?.feature ?? '')
    const lift = 15 * pose.probe.raised
    return {
      body: shape.high(0),
      at: { u, tip: heightOn(shape.top(off), u) + lift, lift, aside: pose.probe.aside, needle: zone ? needleAt(now + zone.inside, zone.outside + zone.inside) : 0, allowed: true },
    }
  }

  /** Where the skin of the panel is on the stage, next to one of its edges. */
  const shift = -13 * pose.wide
  const at = (i: number, d: number): Point3 => { const [u, z] = edgeAt(shape, i, d); return placed({ ...stance, u: stance.u + shift }, [u, pose.cut ? CUT : shape.sides[0], z]) }
  return {
    look: {
      panel: { outline, sides: shape.sides, lean: 0, stance, holes: holesOn(shape, off) },
      plate: pose.plate, crate: pose.crate, marks: pose.marks, probe: probeAt(), zones: zones.filter((z) => z !== undefined), profile: pose.zones > 0.5 ? shape.top(flat) : [], limits: [],
      wing: Math.abs(pose.wing.aside) < 1 ? {
        aside: pose.wing.aside, skins: around, factor, screws: pose.screws,
        steps: pose.steps > 0.5 ? steps.map((s) => s.allowed) : [],
        beyond: pose.clash > 0.5 ? steps.flatMap((s, i) => (bad[i] && s.beyond ? [s.beyond] : [])) : [],
      } : undefined,
      air: wing && pose.yarn > 0 ? {
        skin: skinLine(), rows: ROWS.map((x) => shape.along(x)), breaks, yarn: pose.yarn, wind: pose.wind, seconds: pose.seconds, from: pose.cut ? CUT : -Infinity,
      } : undefined,
      cut: pose.cut, wide: pose.wide,
    },
    view: pose.view,
    ...(pose.plate.aside === 0 && pose.wide < 0.01 && stance.aside === 0 && { flags: flags(plan, shape) }),
    spot: (i) => (Math.abs(stance.aside) < 1 ? { now: at(i, (i ? off.at(-1) : off[0]) ?? 0), home: at(i, 0) } : undefined),
    lens(i): LensView | undefined {
      const [need, step] = [needs[i], steps[i]]
      if (!need || !step) return undefined
      const d = (i ? off.at(-1) : off[0]) ?? 0
      const red = mounted && pose.clash > 0.5 && bad[i] === true
      const height = `${Math.abs(need.step).toFixed(2)} step ${intoIt(i > 0, need.step) ? 'up' : 'down'}`
      return {
        kind: 'edge', front: true, center: edgeAt(shape, i), reach: REACH, cover: outline, profile: shape.top(flat), bad: red,
        ...(mounted && wing ? { housing: wing.open } : {}),
        ...(mounted ? pose.steps > 0.5 || red ? { zone: step.allowed } : {} : pose.zones > 0.5 ? { zone: zones[i]?.outline } : {}),
        ...(red && step.beyond && { beyond: step.beyond }),
        caption: mounted ? height : scrapping && missed(i) ? 'fine for the air, but scrapped' : Math.abs(d) < 5e-4 ? 'on true profile' : `${Math.abs(d).toFixed(2)} ${d > 0 ? 'up' : 'down'}`,
      }
    },
    tie: () => undefined,
  }
}

/** The zone that inspection measured a stretch against. */
function zoneIn(timeline: Extract<SkinScene, { mode: 'release' }>['timeline'], feature: string) {
  for (const { step } of timeline.stops) if (step.kind === 'measure') return step.readings.find((r) => r.feature === feature)
  return undefined
}
