import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJudge, findLoose, requireFeature } from '../../src/engine'
import { isKit } from '../../src/parts/machines'
import { openingsOf } from '../../src/parts/built'
import { answerToPart, answerToParts, loadPuzzle, ofThickness } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const read = (id: string) => readFileSync(join(import.meta.dirname, `../../puzzles/${id}/puzzle.yaml`), 'utf8')
const change = (text: string, from: string | RegExp, to: string) => { const changed = text.replace(from, to); if (changed === text) throw new Error(`Nothing to change: ${String(from)}`); return changed }
const [bucket, reactor, brake] = [read('p01-bucket-pin'), read('p02-control-rod'), read('p06-brake-disc')]

describe('a machine takes its numbers from the parts and from what must hold', () => {
  it('so nothing has to be written twice', () => {
    for (const text of [bucket, reactor, brake]) {
      const { machine } = loadPuzzle(text)
      expect(machine && isKit(machine)).toBe(true)
    }
    const machine = loadPuzzle(change(brake, 'from: 9.9, to: 10.1 }', 'from: 9.7, to: 10.3 }')).machine
    expect(machine && isKit(machine) ? machine.sheet.notes.join(' ') : '').toContain('9.7 to 10.3 thick')
  })

  it('and says what is missing', () => {
    expect(() => loadPuzzle(change(brake, /^ {2}- thickness_within.*\n/m, ''))).toThrow(/thickness_within/)
    const noLimit = change(bucket, /^ {2}- max_clearance.*\n/m, '')
    expect(() => loadPuzzle(noLimit)).toThrow(/max_clearance/)
  })
})

describe('the ends of a rod, which are only drawn', () => {
  it('can only be wider than the rod where the rod does not have to follow', () => {
    expect(() => loadPuzzle(change(bucket, /foot: \[\[0, [\d.]+\], \[2\.5, [\d.]+\]\]/, 'foot: [[0, 17.5], [2.5, 21]]'))).toThrow(/foot/)
    // The head of a pin stays outside, but a control rod goes all the way into its tube.
    expect(() => loadPuzzle(bucket)).not.toThrow()
    expect(() => loadPuzzle(change(reactor, /\[11, [\d.]+\]/, '[11, 7.6]'))).toThrow(/tube/)
  })
})

describe('a disc with holes', () => {
  it('has as many as its drawing says, spread evenly and turned', () => {
    const { looks } = loadPuzzle(brake).problem.reference
    const holes = looks && 'holes' in looks ? looks.holes : []
    expect(holes).toHaveLength(1 + 4 + 3 * 12)
    const bolts = holes.filter((h) => Math.abs(h.radius - 5.25) < 1e-9)
    expect(bolts.map(({ at }) => Number(Math.hypot(...at).toFixed(6)))).toEqual([38.7, 38.7, 38.7, 38.7])
    expect(bolts[0]?.at[0]).toBeCloseTo(bolts[0]?.at[1] ?? NaN, 9)
  })
})

describe('a size that the player sets', () => {
  it('can be a thickness, and the outside is then as high as that', () => {
    const puzzle = loadPuzzle(brake)
    const part = answerToPart(puzzle, { size: { min: 9.7, max: 9.85 } })
    expect(requireFeature(part, 'top', 'slab').size).toEqual({ min: 9.7, max: 9.85 })
    const outside = requireFeature(puzzle.problem.reference, 'outside', 'cylinders')
    expect(requireFeature(part, 'outside', 'cylinders')).toEqual({ ...outside, height: { min: 9.7, max: 9.85 } })
    expect([ofThickness(puzzle), ofThickness(loadPuzzle(bucket))]).toEqual([true, false])
  })

  it('stays as it is drawn when the answer says nothing about it', () => {
    expect(requireFeature(answerToPart(loadPuzzle(brake), {}), 'top', 'slab').size).toEqual({ min: 9.8, max: 10.2 })
  })
})

describe('a puzzle that starts from a drawing someone else made', () => {
  const seal = readFileSync(join(import.meta.dirname, '../fixtures/sealing-cover.yaml'), 'utf8')
  const from = (drawn: string) => loadPuzzle(change(seal, /^reference:/m, `starts_from: ${drawn}\nreference:`))

  it('has that drawing as the first answer', () => {
    expect(from('{ flatness: { value: 0.05, attach: size, datums: [] } }').startsFrom).toEqual({ face: { flatness: { value: 0.05, attach: 'size', datums: [] } } })
    expect(loadPuzzle(seal).startsFrom).toBeUndefined()
  })

  it('only has on it what the player could have drawn', () => {
    expect(() => from('{ parallelism: { value: 0.05, datums: [A] } }')).toThrow(/parallelism/)
    expect(() => from('{ size: [7.9, 8.1] }')).toThrow(/size/)
    expect(() => from('{}')).toThrow(/starts_from/)
  })
})

describe('a pallet of parts that were turned down', () => {
  const drill = readFileSync(join(import.meta.dirname, '../../puzzles/p11-cordless-drill/puzzle.yaml'), 'utf8')
  const pallet = (rejects: string) => loadPuzzle(change(drill, /^rejects: .*$/m, `rejects: [${rejects}]`))

  it('has some that work and some that do not', () => {
    expect(pallet('-0.08, 0.07, -0.12').rejects).toEqual([-0.08, 0.07, -0.12])
    expect(() => pallet('-0.08, -0.07, -0.12')).toThrow(/some of them bad/)
    expect(() => pallet('0.08, 0.07, -0.22')).toThrow(/some of them bad/)
  })

  it('was turned down by the drawing that the puzzle starts from', () => {
    expect(() => pallet('-0.08, 0.07, -0.03')).toThrow(/-0.03.*starts_from accepts it/)
    expect(() => loadPuzzle(change(drill, /^starts_from: .*$/m, ''))).toThrow(/needs a starts_from/)
  })

  it('is sorted by the best drawing into what works and what does not', () => {
    const with_ = (value: number, unequal: number) => loadPuzzle(change(drill, /^reference: .*$/m, `reference: { profile-of-a-surface: { value: ${value}, unequal: ${unequal}, datums: [A, B, C] } }`))
    expect(() => with_(0.25, 0.05)).toThrow(/does not work, but the reference accepts it/)
    expect(() => with_(0.18, 0.05)).toThrow(/works, but the reference turns it down/)
  })

  it('only makes sense for halves that close around something', () => {
    const seal = readFileSync(join(import.meta.dirname, '../fixtures/sealing-cover.yaml'), 'utf8')
    expect(() => loadPuzzle(change(seal, /^reference:/m, 'rejects: [0.1, 0.2, 0.3]\nreference:'))).toThrow(/Only halves/)
  })
})

describe('a part made from pieces whose seating face is the player\'s', () => {
  const HEAD = `
id: p03-head
title: Head
standard: ASME-Y14.5-2018
teaches: [flatness]
brief: A head.
parts:
  head:
    use: built
    thickness: [44.8, 45.2]
    profile: 0.8
    layers:
      - { corners: [[0, 0, 0], [160, 0, 12], [160, 92, 12], [0, 92, 12]], to: 12 }
      - { corners: [[8, 8, 8], [152, 8, 8], [152, 84, 8], [8, 84, 8]], from: 12 }
    openings:
      - { at: [48, 46], size: 52, to: 10 }
      - { at: [48, 46], size: 10, from: 10 }
    face: {}
player: { part: head, feature: face, tools: [flatness] }
must_hold: [{ max_gap: { part: head, feature: face, limit: 0.05 } }]
batch: { kind: slab, seed: 1, size: [44.8, 45.2], bend_spread: 0.02 }
reference: { flatness: { value: 0.05, datums: [] } }
expect: [{ answer: {}, outcome: jams }]
`
  const answered = (answer: Answer) => { const puzzle = loadPuzzle(HEAD); return createJudge(puzzle.problem)(answerToPart(puzzle, answer)) }

  it('has a thickness with that face on it, and no frame on the face yet', () => {
    const part = answerToPart(loadPuzzle(HEAD), {})
    expect(requireFeature(part, 'face', 'slab').size).toEqual({ min: 44.8, max: 45.2 })
    expect(part.controls.map((c) => c.id)).not.toContain('flatness-face')
    expect(findLoose(part)).toEqual([])
    // Two pockets and holes are only drawn. The top of each is as high as the part, unless it says where it ends.
    expect(openingsOf(part)).toEqual([{ at: [48, 46], radius: 26, from: 0, to: 10 }, { at: [48, 46], radius: 5, from: 10, to: 45 }])
  })

  // The sums from the sealing cover: Rule 1 gives the spread, a frame beside the thickness its value and half the spread.
  it('is judged like any other face', () => {
    expect(answered({ flatness: { value: 0.05, datums: [] } })).toMatchObject({ outcome: 'solved' })
    expect(answered({}).margin).toBeCloseTo(-0.35, 6)
    expect(answered({ flatness: { value: 0.05, datums: [], attach: 'size' } }).margin).toBeCloseTo(-0.2, 6)
    // Beside the thickness, no value is small enough.
    expect(answered({ flatness: { value: 0.001, datums: [], attach: 'size' } })).toMatchObject({ outcome: 'jams' })
  })

  it('has its openings inside it', () => {
    expect(() => loadPuzzle(change(HEAD, 'at: [48, 46], size: 52', 'at: [300, 46], size: 52'))).toThrow(/opening.*outside/i)
    expect(() => loadPuzzle(change(HEAD, 'to: 10 }', 'to: 60 }'))).toThrow(/opening/i)
    // Half in one of the pieces, it would be drawn with a wall that stands in the open.
    expect(() => loadPuzzle(change(HEAD, 'openings:', 'openings:\n      - { at: [10, 46], size: 9 }'))).toThrow(/opening at 10, 46 .*edge/i)
    // Clear of the upper piece it is fine. It then only goes through the lower one.
    expect(openingsOf(answerToPart(loadPuzzle(change(change(HEAD, '[8, 8, 8], [152, 8, 8], [152, 84, 8], [8, 84, 8]', '[20, 8, 8], [152, 8, 8], [152, 84, 8], [20, 84, 8]'), 'openings:', 'openings:\n      - { at: [10, 46], size: 9 }')), {}))).toHaveLength(3)
  })
})

describe('a puzzle where only the datums can be changed', () => {
  const hinge = read('p04-aileron-hinge')
  const drawn = 'starts_from: { position: { value: 0.1, modifier: M, datums: [A, B, C] } }'

  it('starts from a drawing with everything else on it already', () => {
    const { player, startsFrom, reference } = loadPuzzle(hinge)
    expect(player.only).toBe('datums')
    const [drawnFirst, best] = [startsFrom?.['pin-hole']?.position, reference['pin-hole']?.position]
    expect(drawnFirst?.datums).toHaveLength(3)
    expect(drawnFirst?.value).toBe(best?.value)
    expect(() => loadPuzzle(change(hinge, drawn, ''))).toThrow(/starts_from/)
    expect(() => loadPuzzle(change(hinge, drawn, drawn.replace('0.1', '0.2')))).toThrow(/differ in something else/)
    expect(() => loadPuzzle(change(hinge, drawn, drawn.replace('modifier: M, ', '')))).toThrow(/differ in something else/)
  })

  it('expects nothing of an answer that nobody can give', () => {
    expect(() => loadPuzzle(change(hinge, /value: 0\.1, modifier: M, datums: \[C, A, B\]/, 'value: 0.05, modifier: M, datums: [C, A, B]'))).toThrow(/number 2 under expect/)
  })

  it('has one frame, and no size to set', () => {
    expect(() => loadPuzzle(change(hinge, 'tools: [position]', 'tools: [position, perpendicularity]'))).toThrow()
    expect(() => loadPuzzle(change(hinge, 'only: datums', 'only: datums\n  sets_size: true'))).toThrow()
  })
})

describe('a part made from pieces with letters in an order of their own', () => {
  const hinge = read('p04-aileron-hinge')
  const { reference: part } = loadPuzzle(hinge).problem

  it('seats in the order of its faces, whatever they are called', () => {
    expect(part.seating).toEqual(['A', 'C', 'B'])
    expect(part.datumFeatures.map((d) => [d.letter, d.feature])).toEqual([['A', 'face'], ['B', 'end-stop'], ['C', 'long-stop']])
    const frames = (feature: string) => part.controls.filter((c) => c.target.feature === feature).map((c) => c.segments[0]?.datums.map((d) => d.letter).join(''))
    expect([frames('long-stop'), frames('end-stop'), frames('edge')]).toEqual([['A'], ['AC'], ['ACB']])
  })

  it('says how much of a side is flat before it is rounded', () => {
    const side = (id: string) => requireFeature(part, id, 'plane')
    // The corner between the long side and the round end takes 16 of its 120.
    expect(side('long-stop')).toMatchObject({ length: 120 })
    expect(side('long-stop').flat).toBeCloseTo(104, 6)
    const square = requireFeature(loadPuzzle(change(hinge, '[120, 0, 16]', '[120, 0, 0]')).problem.reference, 'long-stop', 'plane')
    expect('flat' in square).toBe(false)
  })

  it('cannot give two of them the same letter', () => {
    expect(() => loadPuzzle(change(hinge, '{ face: A, long: C, end: B }', '{ face: A, long: C, end: C }'))).toThrow(/same letter/)
  })
})

describe('three of the same part in a row', () => {
  const hinge = read('p04-aileron-hinge')

  it('stand in a machine that knows their shape and the pin', () => {
    const { machine } = loadPuzzle(hinge)
    if (!machine || !isKit(machine)) throw new Error('No machine')
    expect(machine.feet).toHaveLength(3)
    expect(machine.sheet.notes.join(' ')).toContain('⌀12,')
  })

  it('need a part and a hole that are there', () => {
    expect(() => loadPuzzle(change(hinge, 'lines_up: { part: hinge-bracket, feature: pin-hole', 'lines_up: { part: hinge-bracket, feature: other'))).toThrow()
    expect(() => loadPuzzle(change(hinge, '- lines_up: { part: hinge-bracket, feature: pin-hole, pin: 12 }', '- passes_through: { part: hinge-bracket, feature: pin-hole, opening: 13, called: tube }'))).toThrow(/lines_up/)
  })
})

describe('a bore with a beam along it', () => {
  const laser = read('p05-survey-laser')

  it('gives the machine the mark and how far off it may be', () => {
    const { machine } = loadPuzzle(change(laser, 'distance: 19800, within: 20', 'distance: 24500, within: 30'))
    if (!machine || !isKit(machine)) throw new Error('No machine')
    expect(machine.beam?.ring).toBe(30)
    expect(machine.sheet.names.map((n) => n.text)).toContain('Mark, a ring of ⌀60')
    expect(machine.sheet.notes.join(' ')).toContain('24.5 m above the floor')
  })

  it('says what is missing, or in the way', () => {
    expect(() => loadPuzzle(change(laser, 'distance: 19800', 'distance: 40'))).toThrow(/distance/)
    expect(() => loadPuzzle(change(laser, 'feature: laser-bore, distance', 'feature: outline, distance'))).toThrow(/aims_at for a bore/)
    expect(() => loadPuzzle(change(laser, /^ {2}- aims_at.*\n/m, '  - passes_through: { part: laser-mount, feature: laser-bore, opening: 29 }\n'))).toThrow(/aims_at/)
  })
})

describe('a puzzle where the player chooses between finished drawings', () => {
  const rail = read('p12-fuel-rail')
  const quote = (from: string) => new RegExp(`^ {2}- \\{ from: ${from}.*\\n`, 'm')

  it('has three of them, and the best one is among them', () => {
    const { quotes, reference, player, startsFrom } = loadPuzzle(rail)
    expect(quotes?.map((q) => q.from)).toHaveLength(3)
    expect(quotes?.filter((q) => JSON.stringify(q.answer) === JSON.stringify(reference))).toHaveLength(1)
    expect([player.tools, startsFrom]).toEqual([[], undefined])
    expect(() => loadPuzzle(change(rail, quote('North'), ''))).toThrow()
    expect(() => loadPuzzle(change(rail, /^reference: .*$/m, 'reference: { position: { value: 0.61, modifier: L, datums: [A] } }'))).toThrow(/reference/)
  })

  it('has drawings that differ, each from a shop with a name of its own', () => {
    const first = quote('North').exec(rail)?.[0] ?? ''
    const second = quote('Harbor').exec(rail)?.[0] ?? ''
    expect(() => loadPuzzle(change(rail, second, first.replace('North', 'Harbor')))).toThrow(/same/)
    expect(() => loadPuzzle(change(rail, second, second.replace('Harbor', 'North')))).toThrow(/North/)
  })

  it('leaves nothing for the player to draw', () => {
    expect(() => loadPuzzle(change(rail, 'tools: []', 'tools: [position]'))).toThrow(/quotes/)
    expect(() => loadPuzzle(change(rail, 'tools: []', 'tools: []\n  sets_size: true'))).toThrow(/quotes/)
    expect(() => loadPuzzle(change(rail, /^reference:/m, 'starts_from: { position: { value: 0.4, datums: [A] } }\nreference:'))).toThrow(/quotes/)
    // Without the quotes there would be nothing to do at all.
    expect(() => loadPuzzle(change(rail, /^quotes:\n(?: {2}- .*\n)+/m, ''))).toThrow(/tool/)
  })

  it('stands the rail in an engine that knows its shape and the wall it needs', () => {
    const { machine } = loadPuzzle(rail)
    if (!machine || !isKit(machine)) throw new Error('No machine')
    expect(machine.sheet.notes.join(' ')).toContain('8.5')
    expect(() => loadPuzzle(change(rail, /^ {2}- min_wall.*\n/m, '  - max_offset: { part: fuel-rail, feature: bore, limit: 0.3 }\n'))).toThrow(/min_wall/)
  })
})

describe('a puzzle where the player controls several features of one part', () => {
  const SHAFT = `
id: p16-shaft
title: Shaft
standard: ASME-Y14.5-2018
teaches: [circular-runout]
brief: A shaft.
parts:
  shaft:
    use: stepped-shaft
    profile: 0.3
    journals: { size: [39.98, 40], long: 40, runout: 0.01 }
    steps:
      - { called: neck, size: [44.84, 45], long: 30 }
      - { across: 50, long: 150 }
      - { called: drum, size: [59.9, 60], long: 110 }
player: { part: shaft, feature: [neck, drum], tools: [circular-runout, total-runout] }
must_hold:
  - max_fim: { part: shaft, feature: neck, over: any-one-section, limit: 0.05 }
  - max_fim: { part: shaft, feature: drum, over: whole-surface, limit: 0.08 }
batch:
  neck: { kind: turned, seed: 1, count: 300, size: [44.86, 44.98], eccentric_spread: 0.007, taper_spread: 0.05 }
  drum: { kind: turned, seed: 2, count: 300, size: [59.92, 59.98], eccentric_spread: 0.007, taper_spread: 0.01 }
reference:
  neck: { circular-runout: { value: 0.05, datums: [A-B] } }
  drum: { total-runout: { value: 0.08, datums: [A-B] } }
expect:
  - { answer: { neck: { total-runout: { value: 0.05, datums: [A-B] } }, drum: { total-runout: { value: 0.08, datums: [A-B] } } }, outcome: wasteful }
`
  const runout = (kind: 'circular-runout' | 'total-runout', value: number): Answer => ({ [kind]: { value, datums: [{ letter: 'A-B' }] } })

  it('has an answer for each of them, by its name', () => {
    const puzzle = loadPuzzle(SHAFT)
    expect(puzzle.problem.player.features).toEqual(['neck', 'drum'])
    expect(puzzle.reference).toEqual({ neck: runout('circular-runout', 0.05), drum: runout('total-runout', 0.08) })
    expect(Object.keys(puzzle.problem.batch)).toEqual(['neck', 'drum'])
    const judge = createJudge(puzzle.problem)
    expect(judge(answerToPart(puzzle, puzzle.reference)).outcome).toBe('solved')
    expect(judge(answerToPart(puzzle, { ...puzzle.reference, drum: runout('total-runout', 0.09) })).margin).toBeCloseTo(-0.01, 6)
    // Whatever is left out is blank.
    expect(findLoose(answerToPart(puzzle, { neck: runout('circular-runout', 0.05) })).map((l) => l.feature)).toEqual(['drum'])
    expect(findLoose(answerToPart(puzzle, {})).map((l) => l.feature)).toEqual(['neck', 'drum'])
  })

  it('says which of them each frame is on, everywhere', () => {
    expect(() => answerToPart(loadPuzzle(SHAFT), runout('circular-runout', 0.05))).toThrow(/neck or drum/)
    expect(() => loadPuzzle(change(SHAFT, /^ {2}drum: \{ total.*\n/m, ''))).toThrow(/drum/)
    expect(() => loadPuzzle(change(SHAFT, '  drum: { total', '  dram: { total'))).toThrow(/dram/)
    expect(() => loadPuzzle(change(SHAFT, '  drum: { kind', '  dram: { kind'))).toThrow(/dram/)
    expect(() => loadPuzzle(change(SHAFT, 'feature: [neck, drum]', 'feature: [neck, neck]'))).toThrow(/twice/)
    expect(() => loadPuzzle(change(SHAFT, 'feature: [neck, drum]', 'feature: [neck, disc]'))).toThrow(/disc/)
  })

  it('can start from a drawing with something on each of them', () => {
    const from = (drawn: string) => loadPuzzle(change(SHAFT, /^reference:/m, `starts_from: ${drawn}\nreference:`))
    expect(from('{ neck: { total-runout: { value: 0.05, datums: [A-B] } } }').startsFrom).toEqual({ neck: runout('total-runout', 0.05), drum: {} })
    expect(() => from('{ neck: { flatness: { value: 0.05, datums: [] } } }')).toThrow(/flatness/)
    expect(() => from('{ neck: {}, drum: {} }')).toThrow(/starts_from/)
  })

  it('turns in a pump that knows the shaft, and what each surface needs', () => {
    const pump = change(SHAFT, /^batch:/m, 'machine: { use: feed-pump }\nbatch:')
    const { machine } = loadPuzzle(pump)
    if (!machine || !isKit(machine)) throw new Error('No machine')
    expect(Object.entries(machine.runsIn ?? {}).map(([feature, { touch }]) => [feature, touch])).toEqual([['neck', 'lip'], ['drum', 'sleeve']])
    expect(machine.sheet.notes.join(' ')).toMatch(/moves 0\.05\..*more than 0\.08 /)
    // The seal is the one that needs a single ring, and it comes first.
    expect(() => loadPuzzle(change(pump, 'feature: neck, over: any-one-section', 'feature: neck, over: whole-surface'))).toThrow(/feed pump/)
    expect(() => loadPuzzle(change(pump, '      - { across: 50, long: 150 }\n', ''))).toThrow(/feed pump/)
  })

  it('reads a frame that is misspelled as a mistake in the file', () => {
    expect(() => loadPuzzle(change(SHAFT, 'neck: { circular-runout', 'neck: { circular-runoff'))).toThrow(/circular-runoff/)
  })
})

describe('a puzzle where the player controls several parts', () => {
  const text = read('p17-battery-module')
  const best = { face: { size: { min: 25.95, max: 26.05 } }, 'bolt-hole': { position: { value: 0.3, datums: ['A', 'D', 'C'].map((letter) => ({ letter })) } } }

  it('gives each of them its own tools, and says which of them are the player\'s', () => {
    const { problem, own, reference, player } = loadPuzzle(text)
    expect([problem.player, problem.also?.map(({ part, features }) => ({ part, features }))]).toEqual([{ part: 'cell', features: ['face'] }, [{ part: 'end-plate', features: ['bolt-hole'] }]])
    expect(own.map(({ part, feature, tools, sets_size }) => [part, feature, tools, sets_size])).toEqual([['cell', 'face', [], true], ['end-plate', 'bolt-hole', ['position', 'perpendicularity'], undefined]])
    // Together they are what the puzzle needs pages for in the handbook.
    expect(player.tools).toEqual(['position', 'perpendicularity'])
    expect(reference).toEqual(best)
  })

  it('puts every answer on the part that it is about', () => {
    const puzzle = loadPuzzle(text)
    const [cell, plate, ...none] = answerToParts(puzzle, best)
    expect(none).toEqual([])
    expect(requireFeature(cell, 'face', 'slab').size).toEqual({ min: 25.95, max: 26.05 })
    expect(cell.controls.some((c) => c.target.feature === 'bolt-hole')).toBe(false)
    expect(plate?.controls.find((c) => c.target.feature === 'bolt-hole')?.segments[0]?.value).toBe(0.3)
    expect([cell, plate]).toEqual([puzzle.problem.reference, puzzle.problem.also?.[0]?.reference])
    expect(answerToPart(puzzle, best)).toEqual(cell)
    expect([ofThickness(puzzle, 'face'), ofThickness(puzzle, 'bolt-hole')]).toEqual([true, false])
    expect(createJudge(puzzle.problem)(...answerToParts(puzzle, best)).outcome).toBe('solved')
    // Before the player starts, there is only one of them that says nothing.
    expect(answerToParts(puzzle, {}).map((p) => findLoose(p).map((l) => l.feature))).toEqual([[], ['bolt-hole']])
  })

  it('reads the row of parts from what must hold', () => {
    const [need] = loadPuzzle(text).problem.requirements
    expect(need).toEqual({ type: 'leaves-room', from: 0, to: 2, links: [
      { part: 'cooling-plate', from: 'left', to: 'right', times: 1, gives: true }, { part: 'end-plate', from: 'bolt-hole', to: 'long-stop', times: 2, gives: false }, { part: 'cell', across: 'face', times: 12, gives: false },
    ] })
    expect(() => loadPuzzle(change(text, 'to: D, times', 'to: E, times'))).toThrow('E')
  })

  it('and says what is wrong with a file', () => {
    expect(() => loadPuzzle(change(text, 'part: end-plate, feature: bolt-hole, tools', 'part: end-plates, feature: bolt-hole, tools'))).toThrow('end-plates')
    expect(() => loadPuzzle(change(text, 'part: end-plate, feature: bolt-hole, tools', 'part: end-plate, feature: face, tools'))).toThrow('face twice')
    expect(() => loadPuzzle(change(text, 'tools: [], sets_size: true', 'tools: []'))).toThrow('needs a tool')
    expect(() => loadPuzzle(change(text, /reference:\n {2}face.*\n/, 'reference:\n'))).toThrow('nothing on face')
    expect(() => loadPuzzle(change(text, 'tools: [position, perpendicularity] }', 'tools: [position], sets_size: true }'))).not.toThrow()
  })
})
