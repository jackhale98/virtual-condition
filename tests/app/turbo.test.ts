import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { exampleFor } from '../../src/app/acts/example'
import { turboAct } from '../../src/app/acts/turbo'
import { offKey, readTurbo, REST, sizeKey, skinKey, TOGETHER, turboFactor, turboPlan, usualTurbo } from '../../src/app/acts/turbo-live'
import type { Chosen } from '../../src/app/acts/types'
import { pages } from '../../src/app/handbook'
import { entries } from '../../src/app/puzzles'
import { createJudge, type Vec2 } from '../../src/engine'
import { SCALE, turboOf } from '../../src/parts/turbo'
import { answerToParts } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const puzzle = entries.find((e) => e.puzzle.id === 'p18-turbocharger')?.puzzle
const need = puzzle?.problem.requirements.find((r) => r.type === 'keeps-gap')
if (!puzzle || !need) throw new Error('No turbocharger')
const [act, judge] = [turboAct(puzzle), createJudge(puzzle.problem)]
const usual = answerToParts(puzzle, puzzle.reference)
const fit = turboOf(need, (id) => usual.find((p) => p.id === id))
if (!fit) throw new Error('These parts do not make a turbocharger')
const plan = turboPlan(fit, usual)

const datums = (letters: string) => [...letters].map((letter) => ({ letter }))
const at = (value: number, letters: string, modifier?: 'M' | 'L'): Answer => ({ position: { value, datums: datums(letters), ...(modifier && { modifier }) } })
const wheel = (value: number): Answer => ({ 'circular-runout': { value, datums: [{ letter: 'A-B' }] } })
const drawn = (w: Answer, spigot: Answer, throat: Answer) => answerToParts(puzzle, { wheel: w, spigot, throat })
const good = drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AB'))
const live = (parts: ReturnType<typeof drawn>, view: string) => {
  const factor = turboFactor(plan, parts, view, usual)
  return { factor, by: SCALE * factor, read: (made: Chosen = {}, phase = 0) => readTurbo(parts, plan, { ...usualTurbo(plan), ...made }, view, factor, phase) }
}
const share = fc.double({ min: -1, max: 1, noNaN: true })
const phases = fc.double({ min: 0, max: 40, noNaN: true })
/** Every rule of the bench, anywhere between its ends. */
const settings = fc.record(Object.fromEntries([
  ...[fit.wheel, fit.spigot, fit.throat].map(({ id, size: { min, max } }) => [sizeKey(id), fc.double({ min, max, noNaN: true })]),
  ...[fit.spigot.id, fit.throat.id, ...Object.values(plan.others)].map((id) => [offKey(id), share]), [offKey(fit.wheel.id), fc.double({ min: 0, max: 1, noNaN: true })],
]) as Record<string, fc.Arbitrary<number>>)
const far = ([x, y]: Vec2, [a, b]: Vec2 = [0, 0]) => Math.hypot(x - a, y - b)

describe('the turbocharger on the bench', () => {
  // What the judge accepts may never look as if it touches or leaks, whatever the rules are set to.
  it('never shows a gap out of its limits on drawings that are right', async () => {
    const { read } = live(good, TOGETHER)
    await fc.assert(fc.property(settings, phases, (made, phase) => {
      const { gap, look } = read(made, phase)
      expect([gap && gap.narrow >= 0.1 - 1e-6, gap && gap.wide <= 0.9 + 1e-6, gap?.bad, look.band?.clash]).toEqual([true, true, false, 0])
    }), { numRuns: 300, seed: 1801 })
  })

  it('draws the wheel no nearer to the throat than the numbers say, and as near at some moment', async () => {
    const { read, by } = live(good, TOGETHER)
    await fc.assert(fc.property(settings, (made) => {
      const all = Array.from({ length: 240 }, (_, i) => read(made, (i / 240) * 20 * Math.PI))
      const gap = all[0]?.gap
      const seen = all.map(({ wheel: w, throat }) => (throat.radius - far(w.at, throat.at) - w.radius) / by)
      if (!gap) throw new Error('All of them are held')
      expect(Math.min(...seen)).toBeGreaterThanOrEqual(gap.narrow - 1e-6)
      expect(Math.min(...seen)).toBeLessThan(gap.narrow + 0.02)
      expect(Math.max(...all.map(({ wheel: w, throat }) => (throat.radius + far(w.at, throat.at) - w.radius) / by))).toBeLessThanOrEqual(gap.wide + 1e-6)
    }), { numRuns: 40, seed: 1802 })
  })

  it('ends the band where the gap would be too narrow and too wide', () => {
    const { throat } = live(good, TOGETHER).read()
    const { by } = live(good, TOGETHER)
    expect([(throat.radius - throat.outer) / by, (throat.radius - throat.inner) / by]).toEqual([expect.closeTo(0.1, 9), expect.closeTo(0.9, 9)])
  })

  it('shows what is wrong as soon as the rules are set to the worst', () => {
    const worst = { [offKey('wheel')]: 1, [offKey('spigot')]: 1, [offKey('throat')]: 1, [offKey(plan.others.housing)]: -1, [offKey(plan.others.cover)]: 1, [sizeKey('spigot')]: 89.92 }
    const narrow = (parts: ReturnType<typeof drawn>, made: Chosen) => live(parts, TOGETHER).read({ ...worst, ...made }).gap
    // The same as the judge finds, but for the register, which is not on any rule.
    expect(narrow(good, { [sizeKey('wheel')]: 52.05, [sizeKey('throat')]: 52.95 })?.narrow).toBeCloseTo(0.1 + 0.005, 6)
    expect(narrow(drawn(wheel(0.1), at(0.25, 'AB'), at(0.15, 'AB')), { [sizeKey('wheel')]: 52.05, [sizeKey('throat')]: 52.95 })).toMatchObject({ narrow: expect.closeTo(-0.05 + 0.005, 6) as number, bad: true })
    expect(narrow(drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AC')), { [sizeKey('wheel')]: 52.05, [sizeKey('throat')]: 52.95 })).toMatchObject({ narrow: expect.closeTo(-0.1 + 0.005, 6) as number, bad: true })
    expect(narrow(drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AB', 'M')), { [sizeKey('wheel')]: 51.95, [sizeKey('throat')]: 53.05 })).toMatchObject({ wide: expect.closeTo(0.95 - 0.005, 6) as number, bad: true })
  })

  it.each([[plan.others.housing, 'spigot', 'C'], [plan.others.cover, 'throat', 'C'], ['', 'spigot', 'AB'], ['', 'throat', 'AB']])('keeps every axis in its zone, and the zone where it is measured from: %s, %s to %s', async (other, own, letters) => {
    const parts = drawn(wheel(0.1), at(0.25, own === 'spigot' ? letters : 'C'), at(0.15, own === 'throat' ? letters : 'AB'))
    const { read, by } = live(parts, own)
    await fc.assert(fc.property(settings, phases, (made, phase) => {
      const { seen: { axis, from, zone, other: beside }, look } = read(made, phase)
      expect(far(axis, from)).toBeLessThanOrEqual((zone ?? 0) + 1e-9)
      // It goes along with what it is measured from, or it stays where it is.
      expect(from).toEqual(other ? beside : [0, 0])
      expect(look.zones[0]?.at).toEqual(from)
      expect(zone).toBeCloseTo(by * (own === 'spigot' ? 0.125 : 0.075), 9)
    }), { numRuns: 60, seed: 1803 })
  })

  it('lets go of what no drawing holds, and has no gap to show then', () => {
    for (const parts of [drawn({}, at(0.25, 'C'), at(0.15, 'AB')), drawn(wheel(0.1), {}, at(0.15, 'AB')), drawn(wheel(0.1), at(0.25, 'C'), { perpendicularity: { value: 0.05, datums: datums('A') } })]) {
      const { read } = live(parts, TOGETHER)
      const [now, later] = [read({}, 0), read({}, 3)]
      expect([now.gap, now.look.band?.clash]).toEqual([undefined, 0])
      expect(JSON.stringify(later.look)).not.toBe(JSON.stringify(now.look))
      const [note] = act.desk(parts[0], TOGETHER, {}, false, ...parts.slice(1)).notes
      expect(note?.head).toMatch(/could be anywhere$/)
    }
  })

  it('draws the surfaces that only the general note holds as thick as their rule says', () => {
    const { read, by } = live(good, REST)
    const thick = read({ [skinKey('rotor')]: 1, [skinKey('housing')]: -1, [skinKey('cover')]: 0 }).look
    expect([thick.rotor?.skin, thick.housing?.skin, thick.cover?.skin]).toEqual([expect.closeTo((by * fit.rotor.general) / 2, 9), expect.closeTo((-by * fit.housing.general) / 2, 9), 0])
  })
})

describe('the words about a turbocharger', () => {
  const answers = [puzzle.reference, ...puzzle.expect.map((e) => e.answer)].map((answer) => answerToParts(puzzle, answer))

  it('are whole in every view of every answer', () => {
    for (const [first, ...also] of answers) for (const view of act.views) for (const small of [false, true]) {
      const { notes, sliders, scale } = act.desk(first, view.id, {}, small, ...also)
      // As long as one of the parts could be anywhere, there is nothing to say about the gap but that.
      expect([notes.length, sliders.length > 0]).toEqual([notes[0]?.about === 'loose' && view.id === TOGETHER ? 1 : 2, true])
      for (const words of [scale, ...notes.flatMap((n) => [n.head, n.body]), ...sliders.flatMap((s) => [s.label, s.readout, s.spoken])]) {
        expect(words.length).toBeGreaterThan(1)
        expect(words).not.toMatch(/undefined|NaN|\s\s|-\d/)
      }
      for (const { head, body } of notes) { expect(head.length).toBeLessThanOrEqual(40); expect(body).toMatch(/\.$/) }
    }
  })

  const lines = (...parts: ReturnType<typeof drawn>) => act.verdict(judge(...parts), ...parts).lines.join(' ')
  it('say what was forgotten, and by how much', () => {
    expect(lines(...drawn(wheel(0.1), at(0.25, 'AB'), at(0.15, 'AB')))).toMatch(/0\.05 less than nothing.*needs 0\.1\. 0\.15 of that .* spigot is not measured from the bearing bore/)
    expect(lines(...drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AC')))).toMatch(/0\.1 less than nothing.*0\.2 of that .* throat is measured from the inlet/)
    expect(lines(...drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AB', 'M')))).toMatch(/widest the gap is 0\.95, and only 0\.9 is allowed\. Ⓜ let the throat be 0\.05 further off/)
    expect(lines(...drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AB', 'L')))).toMatch(/narrowest the gap is 0\.05.* Ⓛ let the throat be 0\.05 further off/)
    expect(lines(...good)).toBe('With the worst parts you allow, the gap stays between 0.1 and 0.9. That is all that is allowed, so no good part is wasted.')
  })

  // One that is a hair outside says nothing, and neither does the end of an axis that is still inside.
  it.each([['spigot', 0.1, 0.12, 0.15, 0.06], ['throat', 0.1, 0.25, 0.05, 0.025], ['throat', 0.1, 0.25, 0.08, 0.04], ['wheel', 0.04, 0.25, 0.15, 0.02], ['spigot', 0.166, 0.166, 0.166, 0.083]])('give the number that a scrapped part was over by: %s of %d, %d and %d', (feature, w, s, t, allows) => {
    const parts = drawn(wheel(w), at(s, 'C'), at(t, 'AB'))
    const verdict = judge(...parts)
    expect([verdict.outcome, verdict.rejectedPart?.feature]).toEqual(['wasteful', feature])
    const [, off, allowed] = /is (\d\.\d+) off, which would have been fine\. You allow (\d\.\d+)/.exec(lines(...parts)) ?? []
    expect(Number(allowed)).toBeCloseTo(allows, 9)
    expect(Number(off) / Number(allowed)).toBeGreaterThan(1.2)
    // The reference takes it, so it is no further off than that lets it be.
    expect(Number(off)).toBeLessThanOrEqual({ wheel: 0.05, spigot: 0.125, throat: 0.075 }[feature] ?? 0)
  })

  it('say at which end of the limits a bonus is', () => {
    const body = (parts: ReturnType<typeof drawn>, view: string) => act.desk(parts[0], view, {}, false, ...parts.slice(1)).notes[0]?.body
    expect(body(drawn(wheel(0.1), at(0.25, 'C', 'L'), at(0.15, 'AB', 'M')), 'spigot')).toContain('Ⓛ gives 0.02 of that, at its largest.')
    expect(body(drawn(wheel(0.1), at(0.25, 'C', 'M'), at(0.15, 'AB', 'L')), 'spigot')).toContain('Ⓜ gives 0.02 of that, at its smallest.')
    expect(body(drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AB', 'M')), 'throat')).toContain('Ⓜ gives 0.05 of that, at its largest.')
    expect(body(drawn(wheel(0.1), at(0.25, 'C'), at(0.15, 'AB', 'L')), 'throat')).toContain('Ⓛ gives 0.05 of that, at its smallest.')
  })
})

describe('the pump in the handbook', () => {
  const page = pages.find((p) => p.page.id === 'gap-through-parts')?.page
  if (!page) throw new Error('No page')
  const example = exampleFor(page)

  it('stays within its limits with a plain zone, and not with a bonus either way', () => {
    const says = (value: number, modifier?: 'M' | 'L') => example.show(value, modifier).words
    expect(says(41)).toBe('At ⌀41 the opening may be 0.1 off. The gap is then 0.35 on one side and 0.65 on the other. Anything from 0.3 to 0.9 is allowed.')
    expect(says(41.4)).toMatch(/0\.55 on one side and 0\.85 on the other\. Anything/)
    expect(says(41.4, 'M')).toMatch(/may be 0\.3 off\. .* 0\.35 on one side and 1\.05 on the other, and only 0\.9 is allowed\.$/)
    expect(says(41, 'L')).toMatch(/may be 0\.3 off\. .* 0\.15 on one side and 0\.85 on the other, and it needs at least 0\.3\.$/)
  })

  it('shows what it says, without the parts that the page is not about', () => {
    const { scene } = example.show(41.4, 'M')
    if (scene.kind !== 'turbo' || scene.mode !== 'live') throw new Error('Not a pump')
    const { look, gap, wheel: w, throat } = readTurbo(scene.parts, scene.plan, scene.made, scene.view, scene.factor, 0)
    expect([look.housing, look.machine, look.rotor?.single, look.band?.clash]).toEqual([undefined, undefined, true, 1])
    expect((throat.radius - far(w.at, throat.at) - w.radius) / (SCALE * scene.factor)).toBeCloseTo(gap?.narrow ?? NaN, 9)
    // The scale stays when the bonus is taken away.
    const plain = example.show(41.4, undefined).scene
    expect(plain.kind === 'turbo' && plain.mode === 'live' && plain.factor).toBe(scene.factor)
  })
})
