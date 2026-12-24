import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { layoutBuilt } from '../../src/drawing/built-layout'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { crosses, through } from '../../src/drawing/place'
import { answerToPart, answerToParts, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const source = readFileSync(join(import.meta.dirname, '../../puzzles/p07-robot-wrist/puzzle.yaml'), 'utf8')
const puzzle = loadPuzzle(source)
const to = (letters: string) => [...letters].map((letter) => ({ letter }))
const answers: [string, Answer][] = [
  ['nothing', {}], ['a position', { position: { value: 0.08, datums: to('ADB') } }], ['a long position', { position: { value: 0.125, modifier: 'M', datums: to('ADB') } }],
  ['two frames', { position: { value: 0.125, modifier: 'M', datums: to('ADB') }, perpendicularity: { value: 0.02, datums: to('A') } }],
  ['one on the surface', { position: { value: 0.08, datums: to('ADB') }, perpendicularity: { value: 0.02, datums: to('A'), attach: 'surface' } }],
]
// What the paper measures on a desktop, a tablet and a phone, upright and on its side, and when it is enlarged.
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [560, 480], [860, 560], [1100, 700]] as const
const all = answers.flatMap(([name, answer]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, answerToPart(puzzle, answer), w, h] as const))
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// Another housing, to show that nothing on the sheet was placed for this one alone: the bores side by side, and D to the right.
const other = loadPuzzle(source
  .replace(/- \{ corners: \[\[0, 0, 0\].*\n/, '- { corners: [[0, 0, 0], [104, 0, 12], [104, 58, 12], [0, 58, 6]], to: 8 }\n')
  .replace(/- \{ corners: \[\[24, 7, 10\].*\n/, '- { corners: [[8, 6, 8], [96, 6, 8], [96, 52, 8], [8, 52, 8]], from: 8, to: 21 }\n')
  .replaceAll('[54, 28]', '[72, 28]').replaceAll('[30, 60]', '[32, 28]'))
const variants = sizes.map(([w, h]) => [`another housing at ${w} × ${h}`, answerToPart(other, answers[1]?.[1] ?? {}), w, h] as const)

// An end plate that is far wider than it is deep, with a letter on the side across from another, and the plate that it goes on.
const module = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p17-battery-module/puzzle.yaml'), 'utf8'))
const placed = (letters: string, extra = {}) => answerToParts(module, { 'bolt-hole': { position: { value: 0.125, modifier: 'M', datums: to(letters) }, ...extra } })[1]
const plate = module.problem.parts.find((p) => p.id === 'cooling-plate')
if (!plate) throw new Error('It goes on nothing')
const plates = ([['an end plate', answerToParts(module, {})[1]], ['an end plate with a frame', placed('ADC')], ['an end plate with two', placed('ABC', { perpendicularity: { value: 0.02, datums: to('A') } })], ['a cooling plate', plate]] as const)
  .flatMap(([name, part]) => (part ? sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, part, w, h] as const) : []))

describe('the sheet of a part made from pieces', () => {
  it.each([...all, ...variants, ...plates])('keeps everything on it, clear of the rest, with leaders that are easy to tell apart: %s', (_name, part, width, height) => {
    const { boxes, leads, front, side, width: w, height: h, scale } = layoutBuilt(part, width, height, part.id === 'end-plate' ? 'bolt-hole' : 'output')
    // Drawn smaller where it has to be, but never too small to read. The end plate is the widest sheet there is, on the narrowest paper.
    expect(width / w).toBeGreaterThan(part.id === 'end-plate' ? 0.57 : 0.6)
    expect(scale).toBeGreaterThan(0.6)
    const names = Object.keys(boxes)
    for (const name of names) {
      const b = boxes[name] as Box
      expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w, b.y + b.height <= h]).toEqual([name, true, true, true, true])
    }
    expect(names.flatMap((a, i) => names.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    for (const [name, points] of Object.entries(leads)) {
      const hits = names.filter((n) => n !== 'front' && n !== 'side' && points.slice(1).some((p, i) => through(points[i] as readonly [number, number], p, boxes[n] as Box)))
      expect([name, hits]).toEqual([name, []])
      // Across the view that it does not point at, a leader would read as one of the lines there.
      const [x, y] = points.at(-1) as readonly [number, number]
      const away = (v: Box) => x < v.x - 1 || x > v.x + v.width + 1 || y < v.y - 1 || y > v.y + v.height + 1
      expect([name, [front, side].filter((v) => away(v) && crosses(points, v)).length]).toEqual([name, 0])
    }
    expect(crowded(leads)).toEqual([])
  })

  it('finds a place for everything on a sheet of any size, however small', () => {
    // What the paper measured where the whole page once went blank: small tablets and phones, and short windows on a laptop.
    const tight = [[346, 335], [370, 281], [360, 266], [375, 266], [320, 266], [495, 154], [540, 121], [201, 121]] as const
    for (const [w, h] of tight) for (const [, answer] of answers) expect(Object.keys(layoutBuilt(answerToPart(puzzle, answer), w, h, 'output').leads)).toContain('output')
  })

  it('leaves the rest of the sheet where it is while the player adds frames', () => {
    for (const [w, h] of sizes) {
      const [bare, framed] = ([{}, { position: { value: 0.08, datums: to('ADB') } }] as Answer[]).map((a) => layoutBuilt(answerToPart(puzzle, a), w, h, 'output'))
      expect(framed?.front).toEqual(bare?.front)
      expect(framed?.locked.map((f) => [f.x, f.y])).toEqual(bare?.locked.map((f) => [f.x, f.y]))
    }
  })

  it('has a place for every frame on the part', () => {
    const part = answerToPart(puzzle, puzzle.reference)
    const { boxes } = layoutBuilt(part, 560, 560, 'output')
    for (const { id } of part.controls) expect(Object.keys(boxes)).toContain(id)
  })
})
