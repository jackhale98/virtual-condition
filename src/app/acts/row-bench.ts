import type { MountLook } from '../../stage/mount-scenery'
import { perched } from '../../stage/row-film'
import { onRow, type RowLook, RowScenery } from '../../stage/row-scenery'
import type { RowMade } from '../../stage/row-shape'
import { SeveralScenery, type Shown } from '../../stage/several-scenery'
import type { SlabLook } from '../../stage/slab-scenery'
import type { Point3 } from '../../stage/stage'
import { mm } from '../words'
import type { CloseUp, Director, Moment } from './director'
import { mountDirector } from './mount-bench'
import { readRowLive, roomIn, wander } from './row-live'
import { slabDirector } from './slab-bench'
import type { SlabPlan } from './slab-words'
import type { RowBenchPlan, RowScene } from './types'

/** Each of the player's parts by itself, and all of them in their machine. */
type Looks = { cell: SlabLook; sides: SlabLook; plate: MountLook; row: RowLook }
type Look = Shown<Looks>

export const rowDirector: Director<RowScene, Look> = {
  scenery: ({ row, cell, plate }) => new SeveralScenery<Looks>({
    row: new RowScenery(row), ...(cell && { cell: slabDirector.scenery(facing(cell)), sides: slabDirector.scenery(cell) }), ...(plate && { plate: mountDirector.scenery(plate) }),
  }, 'row'),
  // The whole row has close-ups instead, and each part by itself has the places of its own act.
  spots: () => [],
  moment(scene, phase) {
    if (scene.mode === 'release') return releaseMoment(scene)
    const { solo, feature } = scene
    if (!solo) return liveMoment(scene, phase)
    const face = solo.kind === 'slab' && solo.view === 'face'
    const own = solo.kind === 'slab' ? shown(face ? 'cell' : 'sides', slabDirector.moment(face ? { ...solo, plan: facing(solo.plan) } : solo, phase), slabDirector.spots(solo.plan)) : shown('plate', mountDirector.moment(solo, phase), mountDirector.spots(solo.plan))
    // The rules on the screen go by longer names than they do in there.
    return { ...own, ...(own.close && { close: own.close.map((c) => ({ ...c, slider: `${feature}/${c.slider}` })) }) }
  },
}

/** With the terminals toward the viewer, so that it looks like what it is. The sides that are datums are then at the back. */
const facing = (plan: SlabPlan): SlabPlan => ({ ...plan, body: { ...plan.body, ...(plan.body.pieces && { pieces: { ...plan.body.pieces, turned: true } }) } })

const shown = <K extends keyof Looks>(on: K, { look, spots, ...rest }: Moment<Looks[K]>, usual: Moment<Look>['spots']): Moment<Look> => ({ ...rest, look: { on, look } as Look, spots: spots ?? usual })

/** Close to the front of the row, where the last part ends, and at one of the holes. */
function closeUps({ look: { pose, shape }, room, reach, near }: { look: RowLook; room: string; reach: string; near: string | undefined }): CloseUp[] {
  const { plan } = shape
  const { row, cut } = pose
  const { floor, scale, cell, plate } = plan
  const front = cut ? -0.4 : -(scale * cell.deep) / 2
  const stuck = perched(plan, row)
  const end = row.cells.at(-1)?.[1] ?? row.inside[0]
  const gap: Point3 = stuck && !cut ? onRow(row.inside[1], front, floor + scale * plate.high) : onRow((end + row.inside[1]) / 2, front, floor + scale * cell.high - 4)
  return [
    { name: 'Room left', where: 'the room that is left', at: gap, slider: 'cells', caption: room },
    { name: 'Hole', where: 'the hole of the right end plate', at: onRow((row.places[1] + row.inside[1]) / 2, cut ? -0.4 : 0, floor + scale * plate.high - (cut ? 6 : 0)), slider: 'plates', caption: near === undefined ? reach : `${reach} to side ${near}` },
  ]
}

/** The letters of the two sides of an end plate that can be measured from. The row touches the first. */
function flags({ letters }: RowBenchPlan, { pose: { row }, shape: { plan } }: RowLook): Moment<Look>['flags'] {
  if (!letters) return []
  const { near, behind } = letters
  const { scale, floor, plate, cell } = plan
  const out = Math.min(...plate.outline.map(([u]) => u))
  const at = (u: number): Point3 => onRow(u, -(scale * cell.deep) / 2, floor + scale * plate.high)
  return [{ letter: near, at: at(row.inside[0]) }, ...(behind === undefined ? [] : [{ letter: behind, at: at(row.places[0] + scale * out) }])]
}

function moment(look: RowLook, plan: RowBenchPlan, room: string, reach: string, view = 0): Moment<Look> {
  const { pose, shape } = look
  const { floor, scale, cell, plate } = shape.plan
  const { row } = pose
  const half = (scale * cell.deep) / 2
  return {
    look: { on: 'row', look }, view, spot: () => undefined, lens: () => undefined, close: closeUps({ look, room, reach, near: plan.letters?.near }),
    tie(note) {
      switch (note.about) {
        case 'loose': return onRow(row.places[0], 0, floor + scale * plate.high)
        case 'shares': { const [a, b] = row.cells[2] ?? row.inside; return onRow((a + b) / 2, half * 0.3, floor + scale * cell.high) }
        default: return onRow(row.inside[1] - row.left / 2, half * 0.5, floor + scale * cell.high)
      }
    },
  }
}

const captions = (made: Pick<RowMade, 'span' | 'reach' | 'cells'>, from: number): [string, string] => {
  const room = roomIn(made)
  return [room < from - 1e-6 ? `${mm(from - room)} too little` : mm(room), mm(made.reach[1])]
}

function liveMoment({ shape, row: made, loose, plan }: Extract<RowScene, { mode: 'live'; solo?: undefined }>, phase: number): Moment<Look> {
  // Nothing holds the plates, so they wander on their pins and the room that is left goes with them.
  const now: RowMade = loose ? { ...made, reach: wander(shape, phase) } : made
  const look = readRowLive(shape, now)
  const [room, reach] = captions(now, shape.plan.room.from)
  return { ...moment(look, plan, loose ? 'could be any' : room, loose ? 'anywhere' : reach), flags: flags(plan, look) }
}

function releaseMoment({ timeline, time, shape, plan, worst, scrapping }: Extract<RowScene, { mode: 'release' }>): Moment<Look> {
  const pose = timeline.poseAt(time)
  const look = { pose, shape }
  const reach = worst.links.find((l) => !l.link.gives && 'from' in l.link)?.length ?? 0
  // It says nothing before the picture has shown it.
  const told = pose.start > 0 || pose.clash > 0.5
  const room = !told ? 'as the shop made it' : worst.room < worst.from - 1e-6 ? `${mm(worst.from - worst.room)} too little` : mm(worst.room)
  const standing = pose.plates.every((up) => up < 0.05) && pose.start === 0
  const { close, ...rest } = moment(look, plan, room, mm(reach), pose.view)
  return { ...rest, ...(!scrapping && { close }), ...(standing && { flags: flags(plan, look) }) }
}
