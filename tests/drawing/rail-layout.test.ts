import { describe, expect, it } from 'vitest'
import { entries } from '../../src/app/puzzles'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { through } from '../../src/drawing/place'
import { layoutRail } from '../../src/drawing/rail-layout'
import { answerToPart } from '../../src/puzzle/load'

const found = entries.map((e) => e.puzzle).find((p) => p.quotes)
if (!found?.quotes) throw new Error('No puzzle with quotes')
const { quotes } = found
const sizes = [[512, 480], [512, 385], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [860, 560], [1100, 700]] as const
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('the sheet of a rail', () => {
  it.each(quotes.flatMap(({ from, answer }) => sizes.map(([w, h]) => [`${from} at ${w} × ${h}`, answer, w, h] as const)))('keeps everything on it, clear of the rest: %s', (_name, answer, width, height) => {
    const { boxes, leads, width: w, height: h, end, side } = layoutRail(answerToPart(found, answer), width, height)
    expect(width / w).toBeGreaterThan(0.45)
    const names = Object.keys(boxes)
    for (const name of names) {
      const b = boxes[name] as Box
      expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w + 0.5, b.y + b.height <= h + 0.5]).toEqual([name, true, true, true, true])
    }
    // The two views have dents that a callout may stand in, so it is the parts of them that are kept clear.
    const apart = names.filter((n) => n !== 'end' && n !== 'side')
    expect(apart.flatMap((a, i) => apart.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    for (const [name, points] of Object.entries(leads)) {
      const hits = apart.filter((n) => points.slice(1).some((p, i) => through(points[i] as readonly [number, number], p, boxes[n] as Box)))
      expect([name, hits]).toEqual([name, []])
    }
    expect(end.x + end.width).toBeLessThan(side.x)
    expect(crowded(leads)).toEqual([])
  })

  it('leaves everything where it is from one quote to the next', () => {
    for (const [w, h] of sizes) {
      const [one, ...others] = quotes.map((q) => layoutRail(answerToPart(found, q.answer), w, h))
      for (const other of others) expect([other.side, other.sizes.bore.x, other.sizes.bore.y, other.leads]).toEqual([one?.side, one?.sizes.bore.x, one?.sizes.bore.y, one?.leads])
    }
  })
})
