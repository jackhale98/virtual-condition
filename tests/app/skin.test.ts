import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { panelPlan, skinAct, skinPlan, skinSliders } from '../../src/app/acts/skin'
import { skinDirector } from '../../src/app/acts/skin-bench'
import { DATUMS, readSkinLive, REST, skinLimits, usualSkin } from '../../src/app/acts/skin-live'
import type { SkinScene } from '../../src/app/acts/types'
import { createJudge } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer, Drawn } from '../../src/puzzle/schema'
import { IN_WING, ON_PLATE, SCALE } from '../../src/stage/skin-shape'
import { gapUnderDial } from './dial'

const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p13-wing-panel/puzzle.yaml'), 'utf8'))
const plan = skinPlan(puzzle)
const act = skinAct(puzzle)
const zone = (value: number, unequal?: number, letters = 'ABC'): Answer => ({ 'profile-of-a-surface': { value, ...(unequal !== undefined && { unequal }), datums: [...letters].map((letter) => ({ letter })) } })
const drawn = (front: Answer, rear: Answer): Drawn => ({ front, rear })
const RIGHT = drawn(zone(1, 0.3), zone(1, 0.7))

const answers: [string, Drawn][] = [
  ['the answer', RIGHT], ['what the colleague drew', drawn(zone(1), zone(1))], ['only the rear edge right', drawn(zone(1), zone(1, 0.7))],
  ['both the wrong way', drawn(zone(1, 0.7), zone(1, 0.3))], ['too narrow', drawn(zone(0.6), zone(0.6))], ['too narrow at the rear', drawn(zone(1, 0.3), zone(0.6))],
]
const release = (answer: Drawn) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = act.film(drawing, verdict)
  if (!film) throw new Error('Expected a release')
  const scrapping = (time: number) => film.stops.find((s) => time <= s.at)?.step.kind === 'scrap'
  return { drawing, verdict, film, note: act.verdict(verdict, drawing), sceneAt: (time: number) => film.sceneAt(time, true, scrapping(time)) as Extract<SkinScene, { mode: 'release' }> }
}
const endOf = ({ film }: ReturnType<typeof release>, kind: string) => { const at = film.stops.find((s) => s.step.kind === kind)?.at; if (at === undefined) throw new Error(`There is no "${kind}"`); return at }

describe('the live skin', () => {
  const [ends, share] = [fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true })]
  const made = fc.record({ 'edge front': ends, 'ripple front': share, 'edge rear': ends, 'ripple rear': share, bow: share, front: share, side: share, wide: share, long: ends })

  // The picture may never show a surface outside the space that the drawing keeps it in.
  it.each(answers)('stays in the zone of its own stretch all the way along, and in both where they meet: %s', async (_name, answer) => {
    const part = answerToPart(puzzle, answer)
    const reach = plan.stretches.map(({ feature }) => {
      const { value, unequal = value / 2 } = answer[feature]?.['profile-of-a-surface'] ?? { value: 0 }
      return [-(value - unequal) - 1e-9, unequal + 1e-9] as const
    }) as [readonly [number, number], readonly [number, number]]
    await fc.assert(fc.property(made, fc.double({ min: 0, max: 40, noNaN: true }), fc.constantFrom('front', 'rear'), (as, phase, view) => {
      const { shape, off, look } = readSkinLive(part, as, view, plan, phase)
      shape.places.forEach((x, i) => {
        for (const [low, high] of [x <= shape.meets && reach[0], x >= shape.meets && reach[1]].filter((r) => r !== false)) {
          expect(off[i]).toBeGreaterThanOrEqual(low)
          expect(off[i]).toBeLessThanOrEqual(high)
        }
      })
      // It is one skin, without a step in it.
      off.slice(1).forEach((d, i) => { expect(Math.abs(d - (off[i] ?? 0))).toBeLessThan(0.35) })
      expect(look.panel.stance).toMatchObject({ u: 0, lift: ON_PLATE, roll: 0, yaw: 0, pitch: 0 })
      expect(look.zones.map((z) => z.filled)).toEqual([view === 'front', view === 'rear'])
    }), { numRuns: 120, seed: 13 })
  })

  it('has its edge exactly where the rule says it is', () => {
    const part = answerToPart(puzzle, RIGHT)
    for (const [edge, front, rear] of [[1, 0.3, 0.7], [-1, -0.7, -0.3], [0, -0.2, 0.2]] as const) {
      const as = { ...usualSkin(plan), 'edge front': edge, 'edge rear': edge }
      const { off } = readSkinLive(part, as, 'front', plan, 3)
      expect([off[0], off.at(-1)]).toEqual([expect.closeTo(front, 9), expect.closeTo(rear, 9)])
      const words = (d: number) => `${Math.abs(d).toFixed(2)} ${d > 0 ? 'up' : 'down'}`
      expect(['front', 'rear'].map((view) => skinSliders(view, part, as, plan, false)[0]?.readout)).toEqual([words(front), words(rear)])
    }
  })

  it('moves only the ways that its frame leaves free, and then shows no zone that stays behind', () => {
    const at = (letters: string, phase = 2) => readSkinLive(answerToPart(puzzle, drawn(zone(1, 0.3, letters), zone(1, 0.7))), usualSkin(plan), 'front', plan, phase).look
    const held = at('ABC').panel.stance
    expect(at('AB').panel.stance).toEqual(held)
    const slides = at('A')
    expect(slides.panel.stance).toMatchObject({ lift: held.lift, roll: 0, pitch: 0 })
    expect([slides.panel.stance.u, slides.panel.stance.yaw].every((d) => Math.abs(d) > 0.001)).toBe(true)
    expect(slides.zones).toHaveLength(1)
    const loose = at('').panel.stance
    expect(loose.lift).toBeGreaterThan(held.lift + 3)
    expect(Math.abs(loose.roll) + Math.abs(loose.pitch)).toBeGreaterThan(0.001)
    // It never slides into the stop that it was taken off.
    for (let phase = 0; phase < 60; phase += 0.3) expect(at('A', phase).panel.stance.u).toBeGreaterThan(0)
  })

  it('says that nothing holds a stretch without a frame', () => {
    const part = answerToPart(puzzle, drawn(zone(1, 0.3), {}))
    const desk = act.desk(part, 'rear', {}, false)
    expect(desk.sliders.map((s) => s.readout)).toEqual(['no limit', 'no limit'])
    expect(desk.notes.map((n) => n.head)).toEqual(['Nothing holds K ↔ L'])
    expect(readSkinLive(part, usualSkin(plan), 'rear', plan, 0).look.zones.map((z) => z.filled)).toEqual([false])
  })

  it('has a view and a rule for everything on the sheet', () => {
    const part = answerToPart(puzzle, RIGHT)
    const all = { ...usualSkin(plan), 'edge front': 1, 'ripple front': 1, 'edge rear': -1, 'ripple rear': 1, wide: 1, long: 1 }
    expect(['front', 'rear', DATUMS, REST].map((view) => skinSliders(view, part, all, plan, false).map((s) => s.readout))).toEqual([['0.30 up', '1.00'], ['0.30 down', '1.00'], ['0.050', '0.100', '0.100'], ['150.00', '0.30 back']])
    expect(act.views.map((v) => [v.label, v.on])).toEqual([['J ↔ K', 'front'], ['K ↔ L', 'rear'], ['A, B, C', undefined], ['The rest', undefined]])
    expect([act.viewOf('flatness', true, 'landing'), act.viewOf('profile-of-a-surface', true), act.viewOf('profile-of-a-surface', false, 'rear')]).toEqual([DATUMS, REST, 'rear'])
  })

  it('draws the three datums and the rest between their limits, and nothing of the skin', async () => {
    const part = answerToPart(puzzle, RIGHT)
    const limits = skinLimits(part, plan)
    await fc.assert(fc.property(made, (as) => {
      const { shape, look: { panel } } = readSkinLive(part, as, DATUMS, plan, 0)
      const k = SCALE * shape.factor
      for (const [, z] of panel.outline) if (z < 6) expect(z).toBeLessThanOrEqual(k * limits.bow + 1e-9)
      expect(Math.min(...panel.outline.map(([, z]) => z))).toBeCloseTo(0, 9)
      expect(Math.abs(panel.lean)).toBeLessThanOrEqual(k * limits.side + 1e-9)
      const rest = readSkinLive(part, as, REST, plan, 0)
      const wide = (rest.look.panel.sides[1] - rest.look.panel.sides[0]) / SCALE
      expect((limits.wide.max - wide) / rest.shape.factor).toBeCloseTo((limits.wide.max - limits.wide.min) * (1 - as.wide), 6)
    }), { numRuns: 60, seed: 7 })
  })
})

describe('the notes on a stretch', () => {
  const heads = (front: Answer) => act.desk(answerToPart(puzzle, drawn(front, zone(1))), 'front', {}, false).notes.map((n) => n.head)
  it('say how far it goes each way, and what holds it', () => {
    expect(heads(zone(1))).toEqual(['J ↔ K: 0.5 up or down', 'Held in place'])
    expect(heads(zone(1, 0.3))).toEqual(['J ↔ K: 0.3 up, 0.7 down', 'Held in place'])
    expect(heads(zone(1, 0.3, 'A'))).toEqual(['J ↔ K: 0.3 up, 0.7 down', 'Can slide and turn'])
    expect(heads(zone(1, 0.3, ''))).toEqual(['J ↔ K: 0.3 up, 0.7 down', 'Held to nothing'])
  })
})

describe('what the shop writes about a panel of a wing', () => {
  it('says at which edge the air breaks away, and what it does there', () => {
    const { note } = release(drawn(zone(1), zone(1)))
    expect(note.title).toBe('The yarn flutters')
    expect(note.lines.slice(1)).toEqual([
      'At its front edge the panel stands 0.6 above the wing. The air runs into that step, and it can take only 0.4.',
      'At its rear edge the panel lies 0.6 below the wing. The air runs into the skin of the wing behind it, and it can take only 0.4.',
    ])
    expect(release(drawn(zone(1), zone(1, 0.7))).note.lines).toHaveLength(2)
    // A panel that lies too low in front is no wall, but the air still falls off it.
    expect(release(drawn(zone(1.6, 0.3), zone(1, 0.7))).note.lines[1]).toBe('At its front edge the panel lies 1.4 below the wing. The air drops off that step, and it can take only 0.8.')
  })

  it('says how far a scrapped panel is off, with more than a hair', () => {
    const { note, verdict } = release(drawn(zone(0.6), zone(0.6)))
    expect(note.lines[1]).toMatch(/^But inspection scrapped \d+ of every 100 good ones\. On this one, [JK] ↔ [KL] is 0\.\d+ (high|low)\. The air can take that, but you allow only 0\.3\.$/)
    const off = Number(/ is (0\.\d+) /.exec(note.lines[1] ?? '')?.[1])
    expect(off).toBeGreaterThan(0.4)
    expect(verdict.rejectedPart).toBeDefined()
  })

  it('says both steps when the drawing is right, and which stretch is meant when it is sent back', () => {
    expect(release(RIGHT).note.lines).toEqual([
      'The worst panel you allow, in the worst wing: its front edge stands 0.4 above the skin next to it and its rear edge lies 0.4 below the skin next to it.',
      'That is the most that the air can take, and no good panel is wasted.',
    ])
    const back = (front: Answer, rear: Answer) => { const drawing = answerToPart(puzzle, drawn(front, rear)); return act.verdict(createJudge(puzzle.problem)(drawing), drawing).lines[0] }
    expect(back(zone(1, 0.3), {})).toMatch(/^The skin K ↔ L is not fully controlled/)
    expect(back(zone(1, 1.3), zone(1, 0.7))).toMatch(/^On the skin J ↔ K: /)
  })
})

describe('the release of a panel of a wing', () => {
  it.each(answers)('measures it, flies it, and then cuts it open: %s', (_name, answer) => {
    const { film, verdict } = release(answer)
    expect(film.stops.map((s) => s.label)).toEqual(['Seat on A', 'Seat on B', 'Seat on C', 'Measure it', 'In the wing', 'In the wind', 'Cut through', ...(verdict.outcome === 'wasteful' ? ['Scrap bin'] : [])])
    for (const { step } of film.stops) expect(act.step(step)).toMatch(/\.$/)
    expect(film.leftAt(film.duration)).toBe(0)
  })

  // The dial has to stand on the skin as it is drawn, at both edges, and so does the one that measures a scrapped panel.
  it.each(answers)('measures with a dial that touches the skin: %s', (_name, answer) => {
    const found = release(answer)
    const scenery = skinDirector.scenery(plan)
    const gaps: number[] = []
    for (let time = 0; time <= found.film.duration; time += 0.05) {
      const { probe } = found.sceneAt(time).timeline.poseAt(time)
      if (probe.raised > 0 || probe.aside !== 0) continue
      const gap = gapUnderDial(scenery, skinDirector.moment(found.sceneAt(time), 0).look)
      if (gap !== undefined) gaps.push(gap)
    }
    expect(gaps.length).toBeGreaterThan(30)
    for (const gap of gaps) expect(Math.abs(gap)).toBeLessThan(0.12)
  })

  it.each(answers)('lets the air break away behind the edges that failed, and nowhere else: %s', (_name, answer) => {
    const found = release(answer)
    const time = endOf(found, 'work') - 0.1
    const moment = skinDirector.moment(found.sceneAt(time), 0)
    const failed = (found.verdict.needs ?? []).map((n) => n.margin < -1e-6)
    expect(moment.look.air?.breaks).toHaveLength(failed.filter(Boolean).length)
    expect(moment.look.wing?.beyond).toHaveLength(failed.filter(Boolean).length)
    expect([0, 1].map((i) => moment.lens(i)?.bad ?? false)).toEqual(failed)
    expect(moment.look.panel.stance).toMatchObject({ lift: IN_WING, u: 0, v: 0, roll: 0, pitch: 0, yaw: 0 })
  })

  it('looks at the edge that decided it, and on a scrapped panel at the one that it was scrapped for', () => {
    const focus = (answer: Drawn, kind: string) => { const found = release(answer); return found.sceneAt(endOf(found, kind) - 0.05).focus }
    expect(focus(drawn(zone(1, 0.3), zone(1)), 'work')).toBe(1)
    expect(focus(drawn(zone(1), zone(1, 0.7)), 'work')).toBe(0)
    expect(focus(drawn(zone(1, 0.3), zone(0.6)), 'scrap')).toBe(1)
    expect(focus(drawn(zone(0.6), zone(1, 0.7)), 'scrap')).toBe(0)
  })
})

it('has a plan for a panel by itself, without a wing to go into', () => {
  const alone = panelPlan(answerToPart(puzzle, RIGHT))
  expect(alone.wing).toBeUndefined()
  expect(skinDirector.spots(alone).map((s) => s.name)).toEqual(['At K', 'Front edge', 'Rear edge'])
  expect(skinDirector.spots(plan).map((s) => s.name)).toEqual(['Front edge', 'Rear edge'])
})
