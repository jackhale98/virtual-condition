import type { Vec2 } from '../../engine'
import { formatMm, toHundredth } from '../../drawing/format'
import { atTop, clearance, type ShownCylinder } from '../../stage/exaggerate'
import { coverHeight, type PlateLook, PlateScenery } from '../../stage/plate-scenery'
import type { Point3 } from '../../stage/stage'
import type { Pose } from '../../stage/timeline'
import type { LensView } from '../Lens'
import type { CloseUp, Director, Moment } from './director'
import { type Live, livePose, type Made, readLive, type View } from './holes-live'
import type { HolesScene } from './types'

const two = (mm: number) => formatMm(toHundredth(mm))

export const holesDirector: Director<HolesScene, PlateLook> = {
  scenery: (plan) => new PlateScenery(plan),
  spots: ({ centers }) => centers.map((_, i) => ({ name: `Hole ${i + 1}`, where: `hole ${i + 1} of ${centers.length}`, next: 'hole' })),
  moment(scene, phase) {
    if (scene.mode === 'release') {
      const pose = scene.timeline.poseAt(scene.time)
      return moment(scene, pose, { pose, axes: false, section: scene.section }, (i) => releaseLens(scene, pose, i))
    }
    const { part, feature, show, alone } = scene
    // The act that made this scene filled in every value.
    const made = scene.made as Made
    const live = readLive(part, feature, made.size, scene.view as View, show)
    const { pose, body } = livePose(live, made, show, phase, { alone, bolted: scene.plan.bolted })
    return { ...moment(scene, pose, { pose, body, bounds: live.bounds, axes: true }, (i) => liveLens(scene, pose, live, i), live), close: closeUps(scene, pose.cover.lift) }
  },
}

/** Where the lens looks while the rules change the rest of the plate. */
function closeUps({ plan, view }: Extract<HolesScene, { mode: 'live' }>, lift: number): CloseUp[] | undefined {
  const [x, y] = plan.outline.reduce(([a, b], [px, py]) => [Math.max(a, px), Math.max(b, py)], [0, 0])
  const top = lift + coverHeight(plan)
  switch (view as View) {
    case 'face': return [{ name: 'Face', where: 'the edge of the seating face', at: [0, -y, lift], slider: 'face' }, { name: 'Thickness', where: 'the corner of the plate', at: [x, -y, top], slider: 'thick' }]
    case 'outline': return [{ name: 'Outline', where: 'the left corner of the outline', at: [-x, -y, top], slider: 'outline' }, { name: 'Outline', where: 'the right corner of the outline', at: [x, y, top], slider: 'outline' }]
    default: return undefined
  }
}

function moment({ plan }: HolesScene, pose: Pose, look: PlateLook, lens: Moment<PlateLook>['lens'], live?: Live): Moment<PlateLook> {
  const { centers, outline } = plan
  const { holes, lift } = pose.cover
  const top = lift + coverHeight(plan)
  return {
    look, view: pose.view, lens,
    spot: (i) => {
      const [home, now] = [centers[i], holes[i]?.top]
      return home && { now: [...(now ?? home), top] as Point3, home: [...home, top] as Point3 }
    },
    tie(note, project) {
      const reach = live?.hold.covered ?? 0
      const held = holes.map((h, i) => ({ i, x: project([h.top[0], h.top[1], top])[0] })).sort((a, b) => a.x - b.x)
      // A tag about loose holes hangs from a loose one, and the others from a hole that is held.
      const wanted = held.find(({ i }) => (note.about === 'loose' && reach < holes.length ? i >= reach : i < reach)) ?? held[0]
      if (!wanted) return undefined
      const [x, y] = centers[wanted.i] as Vec2
      const axis = (holes[wanted.i]?.top ?? [x, y]) as Vec2
      const [ex, ey] = outline.reduce(([a, b], [px, py]) => [Math.max(a, px), Math.max(b, py)], [0, 0])
      const clear = Math.SQRT1_2 * (live?.clear?.radius ?? 0)
      switch (note.about) {
        case 'outline': return [-ex, -ey * 0.4, top]
        case 'face': return [-ex * 0.45, -ey, lift]
        case 'zone': return [x, y, top + (live?.zone?.short ? 1 : 24)]
        case 'boundary': return [x - clear, y - clear, top + 0.6]
        default: return [axis[0], axis[1], top]
      }
    },
  }
}

/** The largest thing that can pass through two holes, one over the other, as drawn. */
const opening = (a: ShownCylinder, b: ShownCylinder): number =>
  2 * Math.min(a.radius, b.radius, (a.radius + b.radius - Math.hypot(a.top[0] - b.top[0], a.top[1] - b.top[1])) / 2)

function releaseLens({ plan, show, ...scene }: Extract<HolesScene, { mode: 'release' }>, pose: Pose, index: number): LensView | undefined {
  const [center, wall] = [plan.centers[index], pose.cover.holes[index]]
  if (!center || !wall) return undefined
  const dowel = Math.abs(pose.base.aside) < 0.5 ? pose.base.pins[index] : undefined
  const gauge = Math.abs(pose.gauge.aside) < 0.5 && pose.gauge.rise > 0.5 ? { top: center, bottom: center, radius: pose.gauge.radius } : undefined
  const pin = dowel ?? gauge
  const lower = dowel && pose.base.holes?.[index]
  // On diameter, like every other number in the game. A loose bolt has whatever opening the two holes leave it.
  const gap = pin && (lower ? opening(lower, wall) - 2 * pin.radius : 2 * clearance(pin, wall)) / show.factor
  const bad = gap !== undefined && gap < -5e-4 && pose.clash > 0.5
  const step = scene.timeline.stops.find((s) => scene.time <= s.at + 1e-6)?.step
  const play = step?.kind === 'play' || step?.kind === 'play-section' ? step : undefined
  if (play && dowel) {
    const over = play.margin < -5e-4
    return { kind: 'hole', center, hole: atTop(wall), pin: atTop(dowel), caption: `${formatMm(play.clearance)} of play${over ? `, ${formatMm(play.limit)} allowed` : ''}`, bad: over }
  }
  const caption = scene.scrapping ? 'fits, but scrapped' : gap === undefined ? 'as the shop made it' : gap > 5e-4 ? `${formatMm(gap)} to spare`
    : gap > -5e-4 ? 'just touches' : bad ? `overlap ${formatMm(-gap)}` : `${plan.mate} in the way`
  return { kind: 'hole', center, hole: atTop(wall), pin: pin && atTop(pin), gauge: !dowel, ...(lower && { under: atTop(lower) }), caption, bad }
}

function liveLens({ plan, show, view }: Extract<HolesScene, { mode: 'live' }>, pose: Pose, live: Live, index: number): LensView | undefined {
  const [center, wall] = [plan.centers[index], pose.cover.holes[index]]
  if (!center || !wall) return undefined
  const { top, bottom, radius } = wall
  const lean = Math.hypot(top[0] - bottom[0], top[1] - bottom[1])
  const off = Math.hypot(top[0] - center[0], top[1] - center[1]) / show.factor
  const covers = live.zone?.members.includes(index)
  const [bolt, lower] = [plan.bolted && pose.base.pins[index], pose.base.holes?.[index]]
  if (covers && bolt && lower && view !== 'lean') {
    const room = show.reference + (opening(lower, wall) - show.reference) / show.factor
    const tight = room < show.reference - 5e-4
    return { kind: 'hole', center, hole: atTop(wall), under: atTop(lower), pin: atTop(bolt), caption: `opening ⌀${two(room)}`, bad: tight }
  }
  return {
    kind: 'hole', center, hole: atTop(wall),
    ...(lean > 0.05 && { far: { at: bottom, radius } }),
    zone: covers ? live.zone : undefined,
    clear: covers ? live.clear?.radius : undefined,
    caption: !covers ? 'free to wander' : view === 'lean' ? `${two(off)} off, leans ${two(lean / show.factor)}` : `axis ${two(off)} off`,
  }
}
