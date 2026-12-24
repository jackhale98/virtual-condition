import { describe, expect, it } from 'vitest'
import { entries } from '../../src/app/puzzles'
import { layoutDrill } from '../../src/drawing/drill-layout'
import { layoutHalf } from '../../src/drawing/half-layout'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { through } from '../../src/drawing/place'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const drill = entries.map((e) => e.puzzle).find((p) => p.problem.reference.features.some((f) => f.kind === 'cradle'))
if (!drill) throw new Error('No puzzle with half of a housing')
const to = (letters: string) => [...letters].map((letter) => ({ letter }))
const answers: [string, Answer][] = [
  ['nothing', {}], ['a short frame', { 'profile-of-a-surface': { value: 0.1, datums: to('A') } }], ['a long frame', { 'profile-of-a-surface': { value: 0.25, unequal: 0.05, datums: to('ABC') } }],
]
const sizes = [[512, 480], [512, 385], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [860, 560], [1100, 700]] as const
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('the sheet of half a housing', () => {
  it.each(answers.flatMap(([name, answer]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, answer, w, h] as const)))('keeps everything on it, clear of the rest: %s', (_name, answer, width, height) => {
    const { boxes, leads, lead, width: w, height: h, front, side } = layoutHalf(answerToPart(drill, answer), width, height)
    expect(width / w).toBeGreaterThan(0.45)
    const names = Object.keys(boxes)
    for (const name of names) {
      const b = boxes[name] as Box
      expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w + 0.5, b.y + b.height <= h + 0.5]).toEqual([name, true, true, true, true])
    }
    // Some callouts stand beside the grip, where the outline leaves room, and the player's frame is part of its callout.
    const own = Object.keys(boxes).filter((n) => n.startsWith('profile-of-a-surface'))
    const apart = names.filter((n) => n !== 'front' && !own.includes(n))
    expect(apart.flatMap((a, i) => apart.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    for (const [name, points] of Object.entries(leads)) {
      const hits = names.filter((n) => n !== 'front' && n !== 'side' && !name.startsWith(n) && points.slice(1).some((p, i) => through(points[i] as readonly [number, number], p, boxes[n] as Box)))
      expect([name, hits]).toEqual([name, []])
    }
    // The first hole is told apart from the section, so its leader stays out of that.
    expect(leads['first-hole']?.slice(1).some((p, i) => through(leads['first-hole']?.[i] as readonly [number, number], p, side))).toBe(false)
    expect(front.x + front.width).toBeLessThan(side.x)
    expect(crowded({ ...leads, groove: lead })).toEqual([])
  })

  it('leaves the rest of the sheet where it is while the player draws', () => {
    for (const [w, h] of sizes) {
      const [bare, framed] = [answers[0], answers[2]].map((a) => layoutHalf(answerToPart(drill, a?.[1] ?? {}), w, h))
      expect(framed?.front).toEqual(bare?.front)
      expect(framed?.holes.map((x) => x.size)).toEqual(bare?.holes.map((x) => x.size))
    }
  })
})

describe('the sheet of the drill', () => {
  it.each(sizes)('fits at %d × %d', (width, height) => {
    const { machine } = drill
    if (!machine || !('use' in machine) || machine.use !== 'cordless-drill') throw new Error('No drill')
    const { boxes } = layoutDrill(machine, width, height)
    for (const [name, b] of Object.entries(boxes)) expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= width + 0.5, b.y + b.height <= height + 0.5]).toEqual([name, true, true, true, true])
    const names = Object.keys(boxes)
    expect(names.flatMap((a, i) => names.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
  })
})
