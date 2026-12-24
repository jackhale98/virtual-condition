import { describe, expect, it } from 'vitest'
import { actFor } from '../../src/app/acts'
import { answerWords } from '../../src/app/answer-words'
import { entries } from '../../src/app/puzzles'
import { createJudge } from '../../src/engine'
import { isKit } from '../../src/parts/machines'
import { answerToPart } from '../../src/puzzle/load'
import type { Fate } from '../../src/parts/machines/kit'
import type { AimPose } from '../../src/stage/aim-film'
import type { MountPose } from '../../src/stage/mount-film'
import type { PlugPose } from '../../src/stage/plug-film'
import type { RailPose } from '../../src/stage/rail-film'
import type { Drilled } from '../../src/stage/rail-shape'
import type { RotorPose } from '../../src/stage/rotor-film'
import type { RotorMade } from '../../src/stage/rotor-shape'
import type { SlabPose } from '../../src/stage/slab-film'

type Pose = PlugPose | SlabPose | MountPose | AimPose | (RailPose & { part: { state: Drilled; lift: number; aside: number } }) | (RotorPose & { part: { state: RotorMade; lift: number; aside: number } })
/** What lies on its side has a film that says how high its feet or its axis are, instead of how far it is lifted. */
const poseOf = (pose: PlugPose | SlabPose | MountPose | AimPose | RailPose | RotorPose, foot: number): Pose =>
  ('rail' in pose ? { ...pose, part: { state: pose.rail.bore, lift: pose.rail.foot - foot, aside: pose.rail.aside } }
    : 'rotor' in pose ? { ...pose, part: { state: pose.rotor.made, lift: pose.rotor.height - foot, aside: pose.rotor.aside } } : pose)

/*
 * Every puzzle whose part works in a machine that is made from pieces, with every answer that its file
 * expects something of. A new machine puzzle is covered as soon as its folder is there.
 */
const played = entries.flatMap(({ puzzle }) => {
  const { machine } = puzzle
  if (!machine || !isKit(machine)) return []
  const judge = createJudge(puzzle.problem)
  return [...puzzle.expect.filter((e) => e.outcome !== 'sent-back').map((e) => e.answer), puzzle.reference].map((answer) => {
    const drawing = answerToPart(puzzle, answer)
    return { name: `${puzzle.id}: ${answerWords(puzzle, answer)}`, puzzle, machine, drawing, verdict: judge(drawing) }
  })
})

it('has machines to look at', () => { expect(new Set(played.map((p) => p.puzzle.id)).size).toBeGreaterThanOrEqual(3) })

describe.each(played.map((p) => [p.name, p] as const))('%s', (_name, { puzzle, machine, drawing, verdict }) => {
  const act = actFor(puzzle)
  const film = act.film(drawing, verdict)
  if (!film) throw new Error('Nothing to show')
  const scene = film.sceneAt(0, false, false)
  if ((scene.kind !== 'plug' && scene.kind !== 'slab' && scene.kind !== 'mount' && scene.kind !== 'aim' && scene.kind !== 'rail' && scene.kind !== 'rotor') || scene.mode !== 'release') throw new Error('This act has no machine')
  const { timeline } = scene
  const poses: Pose[] = Array.from({ length: 901 }, (_, i) => poseOf(timeline.poseAt((i / 900) * timeline.duration), machine.holds.foot))
  const jams = verdict.outcome === 'jams'

  it('shows the machine at work before anything is measured, or shows why it cannot', () => {
    const kinds = timeline.stops.map((s) => s.step.kind)
    const shown = poses.some((p) => p.run > 0.99)
    const fates = new Set(poses.map((p) => p.fate))
    expect(new Set(timeline.stops.map((s) => s.label)).size).toBe(kinds.length)
    expect(timeline.stops.at(-1)?.at).toBe(timeline.duration)
    // What does not go in never gets to run. It is only pushed or knocked.
    const goes = machine.runs === 'after' && !fates.has('tight')
    if (goes) expect(shown).toBe(true)
    if (goes) expect(kinds.some((k) => k === 'work' || k === 'close' || k === 'play')).toBe(true)
    expect(fates.has('works')).toBe(!jams)
  })

  it('gives the shop the words of the machine', () => {
    const { title, lines } = act.verdict(verdict, drawing)
    const fate = poses[0]?.fate as Fate
    expect(title).toBe(verdict.outcome === 'wasteful' ? title : machine.says[fate]?.title)
    if (verdict.outcome === 'wasteful') expect(title).toMatch(/wasteful$/)
    for (const words of [title, ...lines, ...timeline.stops.map((s) => act.step(s.step))]) {
      expect(words.length).toBeGreaterThan(5)
      expect(words).not.toMatch(/undefined|NaN|\s\s/)
    }
  })

  it('counts movements down, moves nothing in jumps, and only changes a part that nobody can see', () => {
    poses.slice(1).forEach((pose, i) => {
      const before = poses[i] as Pose
      expect(pose.left).toBeLessThanOrEqual(before.left)
      if (JSON.stringify(pose.part.state) !== JSON.stringify(before.part.state)) expect(Math.abs(pose.part.aside)).toBeGreaterThan(0.9)
      if (Math.abs(pose.part.aside) > 0.9) return
      // In mm each second, as it is drawn.
      const each = timeline.duration / 900
      expect(Math.abs(pose.part.lift - before.part.lift) / each).toBeLessThan(260)
      expect(Math.abs(pose.run - before.run) / each).toBeLessThan(1.5)
    })
  })

  it('shows red only when it is past its limit', () => { expect(Math.max(...poses.map((p) => p.clash))).toBe(jams ? 1 : 0) })

  it('runs the machine only while the part is in it', () => {
    for (const p of poses) if (p.run > 0.001 && p.run < 0.999 && machine.runs === 'after' && p.fate !== 'tight') expect([Math.abs(p.part.lift) < 0.5, Math.abs(p.part.aside) < 1e-6]).toEqual([true, true])
  })
})

describe('the sliders of a part whose size the player sets', () => {
  it.each(played.map((p) => [p.name, p] as const).filter(([, p]) => p.puzzle.player.sets_size))('stay between its limits: %s', (_name, { puzzle, drawing }) => {
    const act = actFor(puzzle)
    const size = drawing.features.find((f) => f.id === puzzle.problem.player.features[0])
    if (!size || !('size' in size)) throw new Error('No size')
    for (const wild of [-100, 1000]) {
      const [first] = act.desk(drawing, act.views[0]?.id ?? '', { size: wild }, false).sliders
      expect([first?.min, first?.max]).toEqual([size.size.min, size.size.max])
      expect(first?.value).toBe(wild < 0 ? size.size.min : size.size.max)
    }
  })
})

it('writes a thickness without the sign for a diameter', () => {
  const words = (id: string) => { const found = played.find((p) => p.puzzle.id === id); if (!found) throw new Error(id); return answerWords(found.puzzle, found.puzzle.reference) }
  expect(words('p06-brake-disc')).toMatch(/^9\.9–10\.1 thick/)
  expect(words('p01-bucket-pin')).toMatch(/^⌀/)
})
