import type { Vec2 } from '../../engine'
import { formatMm } from '../../drawing/format'
import { atTop, clearance } from '../../stage/exaggerate'
import { type PlateLook, PlateScenery } from '../../stage/plate-scenery'
import type { Point3 } from '../../stage/stage'
import { HEIGHTS, type Pose } from '../../stage/timeline'
import type { LensView } from '../Lens'
import type { Director, Moment } from './director'
import { type Live, livePose, type Made, readLive, type View } from './holes-live'
import type { HolesScene } from './types'

const two = (mm: number) => formatMm(Math.round(mm * 100) / 100)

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
    const { pose, body } = livePose(live, made, show, phase, alone)
    return moment(scene, pose, { pose, body, bounds: live.bounds, axes: true }, (i) => liveLens(scene, pose, live, i), live)
  },
}

function moment({ plan }: HolesScene, pose: Pose, look: PlateLook, lens: Moment<PlateLook>['lens'], live?: Live): Moment<PlateLook> {
  const { centers, outline } = plan
  const { holes, lift } = pose.cover
  const top = lift + HEIGHTS.cover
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

function releaseLens({ plan, show, ...scene }: Extract<HolesScene, { mode: 'release' }>, pose: Pose, index: number): LensView | undefined {
  const [center, wall] = [plan.centers[index], pose.cover.holes[index]]
  if (!center || !wall) return undefined
  const dowel = Math.abs(pose.base.aside) < 0.5 ? pose.base.pins[index] : undefined
  const gauge = Math.abs(pose.gauge.aside) < 0.5 && pose.gauge.rise > 0.5 ? { top: center, bottom: center, radius: pose.gauge.radius } : undefined
  const pin = dowel ?? gauge
  // On diameter, like every other number in the game.
  const gap = pin && (2 * clearance(pin, wall)) / show.factor
  const bad = gap !== undefined && gap < -5e-4 && pose.clash > 0.5
  const caption = scene.scrapping ? 'fits, but scrapped' : gap === undefined ? 'as the shop made it' : gap > 5e-4 ? `${formatMm(gap)} to spare`
    : gap > -5e-4 ? 'just touches' : bad ? `overlap ${formatMm(-gap)}` : `${plan.mate} in the way`
  return { kind: 'hole', center, hole: atTop(wall), pin: pin && atTop(pin), gauge: !dowel, caption, bad }
}

function liveLens({ plan, show, view }: Extract<HolesScene, { mode: 'live' }>, pose: Pose, live: Live, index: number): LensView | undefined {
  const [center, wall] = [plan.centers[index], pose.cover.holes[index]]
  if (!center || !wall) return undefined
  const { top, bottom, radius } = wall
  const lean = Math.hypot(top[0] - bottom[0], top[1] - bottom[1])
  const off = Math.hypot(top[0] - center[0], top[1] - center[1]) / show.factor
  const covers = live.zone?.members.includes(index)
  return {
    kind: 'hole', center, hole: atTop(wall),
    ...(lean > 0.05 && { far: { at: bottom, radius } }),
    zone: covers ? live.zone : undefined,
    clear: covers ? live.clear?.radius : undefined,
    caption: !covers ? 'free to wander' : view === 'lean' ? `${two(off)} off, leans ${two(lean / show.factor)}` : `axis ${two(off)} off`,
  }
}
