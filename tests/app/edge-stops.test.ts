import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { edgeAct } from '../../src/app/acts/edge'
import { edgeDirector } from '../../src/app/acts/edge-bench'
import type { EdgeScene } from '../../src/app/acts/types'
import type { Vec2 } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import { PAST } from '../../src/stage/edge-scenery'
import type { Answer } from '../../src/puzzle/schema'

const profile = (value: number, letters: string) => ({ 'profile-of-a-surface': { value, datums: [...letters].map((letter) => ({ letter })) } })
const answers: [string, Answer][] = [
  ['no frame yet', {}], ['no datums', profile(0.4, '')], ['only A', profile(0.4, 'A')], ['A and B', profile(0.4, 'AB')], ['A and C', profile(0.4, 'AC')],
  ['all three', profile(0.4, 'ABC')], ['a wide zone', profile(1.5, 'A')],
]
const puzzles = ['flush-edge', 'never-proud'].map((name) => loadPuzzle(readFileSync(join(import.meta.dirname, `../fixtures/${name}.yaml`), 'utf8')))

describe('a cover against its stops, as drawn', () => {
  it.each(puzzles.flatMap((puzzle) => answers.map(([name, answer]) => [`${puzzle.title}, ${name}`, puzzle, answer] as const)))('never goes into a stop, however the edge wanders: %s', (_name, puzzle, answer) => {
    const act = edgeAct(puzzle)
    const part = answerToPart(puzzle, answer)
    for (const chosen of [{}, { place: 1, ripple: 0 }, { place: -1, ripple: 0 }, { ripple: 1 }]) {
      const scene = act.desk(part, 'edge', chosen, false).scene as Extract<EdgeScene, { mode: 'live' }>
      const [w, h] = scene.shape.size
      // The stops stand at the left and at the back of the plate on the stage.
      const past = ([x, y]: Vec2) => Math.max(-h / 2 - x, y - w / 2)
      let points = 0
      for (let phase = 0; phase < 40; phase += 0.37) {
        const { look } = edgeDirector.moment(scene, phase)
        const { outline } = look.pose.cover
        const drawn = [outline, look.under ?? [], ...look.zones.flatMap((z) => [z.outer, z.inner]), ...look.profile]
        for (const p of drawn.flat()) if (past(p) > 0.4) throw new Error(`${past(p).toFixed(2)} into a stop at ${phase.toFixed(2)}`)
        for (const p of outline) if (past(p) > 1e-6) throw new Error(`The cover is ${past(p).toFixed(2)} into a stop at ${phase.toFixed(2)}`)
        // Nor does it hang over the end of one.
        for (const [x, y] of outline) if (Math.max(x - h / 2, -w / 2 - y) > PAST) throw new Error(`The cover hangs over the end of a stop at ${phase.toFixed(2)}`)
        // It still sits against both of them.
        expect(outline.filter(([x]) => Math.abs(x + h / 2) < 1e-6).length).toBeGreaterThan(1)
        expect(outline.filter(([, y]) => Math.abs(y - w / 2) < 1e-6).length).toBeGreaterThan(1)
        if (look.under) expect(look.under.length).toBe(outline.length)
        points += outline.length
      }
      expect(points).toBeGreaterThan(5000)
    }
  })
})
