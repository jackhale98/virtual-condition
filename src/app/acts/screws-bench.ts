import { zoneDiameter } from '../../engine'
import { formatMm, toHundredth } from '../../drawing/format'
import { axisFrames } from '../../stage/example'
import type { ScrewPose } from '../../stage/screw-film'
import { type ScrewLook, ScrewScenery } from '../../stage/screw-scenery'
import { axisAt } from '../../stage/screw-shape'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import type { Director, Moment } from './director'
import { plateCloseUps, type PlateView } from './plate-body'
import { readScrewLive, type ScrewMade, type ScrewView, zoneSpan } from './screws-live'
import type { ScrewScene } from './types'

const two = (mm: number) => formatMm(toHundredth(mm))

export const screwDirector: Director<ScrewScene, ScrewLook> = {
  scenery: ({ body }) => new ScrewScenery(body),
  spots: ({ body: { centers } }) => centers.map((_, i) => ({ name: `Screw ${i + 1}`, where: `screw ${i + 1} of ${centers.length}, at the top of the cover`, next: 'screw' })),
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

function moment({ plan: { body, letters }, shape }: ScrewScene, look: ScrewLook, lens: Moment<ScrewLook>['lens']): Moment<ScrewLook> {
  const { pose, zone } = look
  const { axes, lift, aside } = pose.base
  const [w, h] = body.size
  const face = lift + body.thickness
  const on = (x: number, y: number, z: number): Point3 => [...shape.toStage([x, y]), z]
  const put = (letter: string | undefined, at: Point3) => (letter ? [{ letter, at }] : [])
  return {
    look, view: pose.view, lens,
    spot: (i) => {
      const [axis, home] = [axes[i], shape.centers[i]]
      return axis && home && { now: [...axisAt(axis, body.cover), face + body.cover], home: [...home, face + body.cover] }
    },
    tie(note, project) {
      const reach = zone?.at.length ?? 0
      const held = axes.map((a, i) => ({ i, axis: a, row: shape.centers[i]?.[1] ?? 0, x: project([...a.at, face])[0] })).sort((a, b) => a.row - b.row || a.x - b.x)
      // A tag about loose threads hangs from a loose one, and the others from one that is held. Those in front are cut open,
      // and the tag about the lean goes to the right one, so that the two strings stay apart.
      const fits = held.filter(({ i }) => (note.about === 'loose' && reach < axes.length ? i >= reach : i < reach))
      const wanted = (note.about === 'lean' ? fits.filter(({ row }) => row === fits[0]?.row).at(-1) : fits[0]) ?? held[0]
      if (!wanted) return undefined
      switch (note.about) {
        case 'outline': return on(w, h * 0.3, face)
        case 'face': return on(w, h * 0.12, face)
        case 'sides': return on(w * 0.8, 2, face)
        case 'zone': return [...(zone?.at[wanted.i] ?? wanted.axis.at), face + ((zone?.from ?? 0) < 0 ? 0 : (zone?.to ?? 0) / 2)]
        default: return [...axisAt(wanted.axis, body.cover), face + body.cover]
      }
    },
    ...(Math.abs(aside) < 0.02 && Math.abs(pose.cover.aside) > 0.98 && pose.view < 0.02 && { flags: [...put(letters.face, on(w / 2, h / 2, face)), ...put(letters.long, on(w * 0.62, -5, face - 2)), ...put(letters.end, on(-5, h * 0.6, face - 2))] }),
  }
}

/** What the lens sees of one screw at the top of the cover, where it is furthest off. */
function glass({ pose, shape }: ScrewLook, i: number, height: number) {
  const [axis, center] = [pose.base.axes[i], shape.centers[i]]
  if (!axis || !center) return undefined
  const pin = { at: axisAt(axis, height), radius: axis.radius }
  const leans = Math.hypot(...axis.lean) * height > 0.05
  return { kind: 'hole' as const, center, pin, ...(leans && { far: { at: axisAt(axis, 0), radius: axis.radius } }) }
}

function liveMoment(scene: Extract<ScrewScene, { mode: 'live' }>, phase: number): Moment<ScrewLook> {
  const { part, feature, view, shape, plan } = scene
  // The act that made this scene filled in every value.
  const { look, zone, hold } = readScrewLive(part, feature, scene.made as ScrewMade, view as ScrewView, shape, plan.opening, phase)
  const lens = (i: number): LensView | undefined => {
    const seen = look.screws ? glass(look, i, plan.body.cover) : undefined
    if (!seen) return undefined
    const { center, pin } = seen
    const covered = i < hold.covered && zone !== undefined && !hold.free.length
    const off = Math.hypot(pin.at[0] - center[0], pin.at[1] - center[1]) / shape.factor
    const ring = look.ring ?? pin.radius * 2
    const bad = covered && look.ring !== undefined && off * shape.factor + pin.radius > ring + 0.005
    return {
      ...seen, hole: { at: center, radius: ring }, bad, caption: covered ? `${two(off)} off on top` : 'free to wander',
      ...(zone && i < hold.covered && { zone: { at: zone.at[i] ?? center, radius: zone.radius, stated: zone.radius, shape: zone.shape } }),
    }
  }
  const { lift } = look.pose.base
  const { body, letters } = plan
  return {
    ...moment(scene, look, lens),
    // Its seating face is the one on top, where the cover goes.
    ...(view !== 'screws' && { close: plateCloseUps(view as PlateView, body.size, letters, (p, at) => [...shape.toStage(p), at === 'seat' || view !== 'face' ? lift + body.thickness : lift]) }),
  }
}

function releaseMoment(scene: Extract<ScrewScene, { mode: 'release' }>): Moment<ScrewLook> {
  const { timeline, time, shape, plan, line, scrapping, drawing } = scene
  const pose: ScrewPose = timeline.poseAt(time)
  const feature = scene.plan.feature
  const { position } = axisFrames(drawing, feature)
  const threads = drawing.features.find((f) => f.id === feature)
  const [from, to] = zoneSpan(position, plan.body.depth)
  const radius = position && threads?.kind === 'cylinders' ? shape.show.length(zoneDiameter(threads, position, threads.size.max)) / 2 : 0
  const look: ScrewLook = { pose, shape, line, screws: true, zone: pose.check > 0.5 && Math.abs(pose.base.aside) < 0.02 ? { radius, shape: 'round', from, to, at: shape.centers } : undefined }
  const lens = (i: number): LensView | undefined => {
    const seen = glass(look, i, plan.body.cover)
    const hole = pose.cover.holes[i]
    if (!seen || !hole) return undefined
    const { pin, center } = seen
    const over = Math.abs(pose.cover.aside) < 0.02 && pose.cover.lift < 0.5
    const wall = { at: hole.top, radius: hole.radius }
    if (!over) return { kind: 'hole', center, hole: wall, caption: scrapping ? 'fits, but scrapped' : `hole in the ${plan.cover}` }
    const within = (at: readonly [number, number]) => hole.radius - pin.radius - Math.hypot(at[0] - hole.top[0], at[1] - hole.top[1])
    const gap = (2 * Math.min(within(pin.at), within(seen.far?.at ?? pin.at))) / shape.factor
    const [home, clash] = [pose.screws.lift < 0.5, pose.clash > 0.5]
    const caption = scrapping ? 'fits, but scrapped' : clash ? `overlap ${formatMm(-gap)}` : !home ? `hole in the ${plan.cover}` : gap > 5e-4 ? `${formatMm(gap)} to spare` : 'just touches'
    return { kind: 'hole', center, hole: wall, ...((home || clash) && { pin }), caption, bad: clash }
  }
  return moment(scene, look, lens)
}
