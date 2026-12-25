import { describe, expect, it } from 'vitest'
import { actFor } from '../../src/app/acts'
import { aimDirector } from '../../src/app/acts/aim-bench'
import { boreDirector } from '../../src/app/acts/bore-bench'
import { builtDirector } from '../../src/app/acts/built-bench'
import type { Director, Moment } from '../../src/app/acts/director'
import { edgeDirector } from '../../src/app/acts/edge-bench'
import { holesDirector } from '../../src/app/acts/holes-bench'
import { lowerDirector } from '../../src/app/acts/lower-bench'
import { mountDirector } from '../../src/app/acts/mount-bench'
import { plugDirector } from '../../src/app/acts/plug-bench'
import { railDirector } from '../../src/app/acts/rail-bench'
import { rotorDirector } from '../../src/app/acts/rotor-bench'
import { rowDirector } from '../../src/app/acts/row-bench'
import { screwDirector } from '../../src/app/acts/screws-bench'
import { shaftDirector } from '../../src/app/acts/shaft-bench'
import { shellsDirector } from '../../src/app/acts/shells-bench'
import { skinDirector } from '../../src/app/acts/skin-bench'
import { slabDirector } from '../../src/app/acts/slab-bench'
import { turboDirector } from '../../src/app/acts/turbo-bench'
import type { Scene } from '../../src/app/acts/types'
import { turnedTo } from '../../src/app/Lens'
import { entries } from '../../src/app/puzzles'
import { answerToParts } from '../../src/puzzle/load'
import { RIGHT } from '../../src/stage/view'

const DIRECTORS = { aim: aimDirector, holes: holesDirector, edge: edgeDirector, bore: boreDirector, built: builtDirector, lower: lowerDirector, mount: mountDirector, plug: plugDirector, rail: railDirector, rotor: rotorDirector, row: rowDirector, skin: skinDirector, slab: slabDirector, screws: screwDirector, shaft: shaftDirector, shells: shellsDirector, turbo: turboDirector }
const momentOf = (scene: Scene): Moment<unknown> => (DIRECTORS[scene.kind] as unknown as Director<Scene, unknown>).moment(scene, 0)

const views = entries.flatMap(({ puzzle }) => {
  const act = actFor(puzzle)
  return act.views.map((view) => ({ puzzle, act, view, name: `${puzzle.id}, ${view.label}` }))
})

/** Views where the lens has a drawn glass of its own for the part of the drawing that they are about. */
const DRAWN = ['slab', 'shaft', 'rotor']
/** Where a view that is not of one part shows all of them, put together. */
const TOGETHER = ['row', 'turbo']
/** Of a view of one part among several, what that part alone would be. */
const kindOf = (scene: Scene) => (scene.kind === 'row' && scene.mode === 'live' && scene.solo ? scene.solo.kind : scene.kind)

describe('what a press on the drawing opens', () => {
  it.each(entries.map(({ puzzle }) => ({ puzzle, name: puzzle.id })))('is a view that exists, for every locked frame and the general note: $name', ({ puzzle }) => {
    const act = actFor(puzzle)
    const shown = act.views.map((v) => v.id)
    // Where the player has several parts, the view is one of the part that the frame is on.
    answerToParts(puzzle, {}).forEach(({ controls }, i, { length }) => {
      const on = length > 1 ? puzzle.own[i]?.feature : undefined
      for (const { characteristic, target } of controls) expect(shown).toContain(act.viewOf(characteristic, true, on ?? target.feature))
      expect(shown).toContain(act.viewOf('profile-of-a-surface', true, on))
    })
  })
})

describe('what the lens looks at', () => {
  it.each(views)('is what the rules change: $name', ({ puzzle, act, view }) => {
    // Without a frame nothing limits what is the player's, and then its rule moves nothing.
    const [part, ...also] = answerToParts(puzzle, view.own ? puzzle.reference : {})
    const desk = act.desk(part, view.id, {}, false, ...also)
    const { close, look } = momentOf(desk.scene)
    // Where everything is on the bench at once there is no one place that the drawn glass would look at.
    if (view.own && !(TOGETHER.includes(desk.scene.kind) && view.on === undefined)) {
      expect(close).toBeUndefined()
      return
    }
    if (!close) {
      // The glass of one that turns looks along its axis, at all of it.
      if (view.own && desk.scene.kind === 'turbo') return
      expect(DRAWN).toContain(kindOf(desk.scene))
      return
    }
    // Every rule in the view is one the lens can show, and moving it changes what is on the bench there.
    const keys = desk.sliders.map((s) => s.key)
    expect(close.length).toBeGreaterThan(0)
    for (const { slider, at } of close) {
      expect(keys).toContain(slider)
      expect(at.every(Number.isFinite)).toBe(true)
      const rule = desk.sliders.find((s) => s.key === slider)
      const moved = act.desk(part, view.id, { [slider]: rule?.value === rule?.min ? rule?.max ?? 1 : rule?.min ?? 0 }, false, ...also)
      expect(JSON.stringify(momentOf(moved.scene).look)).not.toBe(JSON.stringify(look))
      expect(moved.sliders.find((s) => s.key === slider)?.readout).not.toBe(rule?.readout)
    }
  })

  it('turns what is seen from above, so that right on the bench is right in the glass', () => {
    const angle = Number(/rotate\((.+)\)/.exec(turnedTo(RIGHT))?.[1]) * (Math.PI / 180)
    // A picture has its y the other way up, and turns clockwise.
    const [x, y] = [RIGHT[0], -RIGHT[1]]
    expect(x * Math.cos(angle) - y * Math.sin(angle)).toBeCloseTo(1, 4)
    expect(x * Math.sin(angle) + y * Math.cos(angle)).toBeCloseTo(0, 4)
  })
})
