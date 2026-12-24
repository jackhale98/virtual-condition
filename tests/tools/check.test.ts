import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkPuzzle, fingerprint, reviewProblems } from '../../tools/check'
import { newPuzzle, TEMPLATES } from '../../tools/new'

const root = join(import.meta.dirname, '../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const topics = readdirSync(join(root, 'handbook'))
const good = read('puzzles/p08-dowel-cover/puzzle.yaml')
const check = (text: string, extra: { folder?: string; review?: string; needed?: boolean } = {}) =>
  checkPuzzle({ folder: 'p08-dowel-cover', text, review: 'status: draft\n', topics, ...extra })
const change = (from: string, to: string): string => {
  if (!good.includes(from)) throw new Error(`The puzzle no longer contains: ${from}`)
  return good.replace(from, to)
}
const reference = 'reference: { count: 4, position: { value: 0.2, modifier: M, datums: [A] } }'

const sound = check(good)

describe('a sound puzzle', () => {
  it('has nothing to report', () => {
    expect(sound.problems).toEqual([])
  })
})

/** Each of these is wrong on purpose, in a way a tired author could manage. */
describe('a wrong puzzle is caught', () => {
  it.each<[string, string, RegExp]>([
    ['the reference is too loose', change(reference, reference.replace('0.2', '0.21')), /reference answer.*jams/],
    ['the reference is tighter than it needs to be', change(reference, reference.replace('0.2', '0.15')), /0\.16 .*still works/],
    ['the reference has no count', change(reference, reference.replace('count: 4, ', '')), /reference answer.*count-matches/],
    ['an outcome is wrong', change('datums: [A] } }, outcome: jams, margin: -0.1 }', 'datums: [A] } }, outcome: solved, margin: -0.1 }'), /expected solved.*jams/],
    ['a margin is wrong', change('margin: 0.15', 'margin: 0.1'), /margin.*0\.1\b.*0\.15/],
    ['a rule is misspelled', change('rule: zero-needs-modifier', 'rule: zero-needs-modifer'), /zero-needs-modifer.*no such rule/i],
    ['the wrong rule is named', change('rule: zero-needs-modifier', 'rule: datum-exists'), /datum-exists/],
    ['the locked part is not finished', change('count: 4\n      controls', 'count: 3\n      controls'), /base breaks count-matches/],
    ['the dowels can never fit', change('size: [9.8, 10.0]', 'size: [9.8, 10.1]'), /reference answer.*jams/],
    ['a word is misspelled', change('must_hold:', 'must_hld:'), /must_hld/],
    ['a topic has no page', change('teaches: [position,', 'teaches: [postion,'), /postion.*handbook/],
    ['the text is unfinished', change('The cover must drop', 'TODO The cover must drop'), /TODO/],
  ])('%s', (_name, text, expected) => {
    expect(check(text).problems.join('\n')).toMatch(expected)
  })

  // Every line of the file agrees with itself here. Only the sweep can tell that Ⓜ would be better.
  it('a better answer exists', () => {
    const plain = '{ count: 4, position: { value: 0.2, datums: [A] } }'
    const text = change(reference, `reference: ${plain}`).replace(/expect:[^]*?hints:/, `expect:\n  - { answer: ${plain}, outcome: solved }\nhints:`)
    expect(check(text).problems.join()).toMatch(/Ⓜ A scores higher/)
  })

  // Leaving a datum out can be sound, such as the face for a bore that starts from another one. The author then has to say so.
  it('something is missing from an answer that works, unless the puzzle lists it', () => {
    const wrist = read('puzzles/p07-robot-wrist/puzzle.yaml')
    const known = /\n.*datums: \[D, B\].*(?=\n)/
    expect(wrist).toMatch(known)
    const of = (text: string) => checkPuzzle({ folder: 'p07-robot-wrist', text, review: 'status: draft\n', topics: [...topics, 'bore-as-datum'] }).problems
    // That the puzzle itself has nothing to put right is tested with all the others.
    expect(of(wrist.replace(known, '')).join()).toMatch(/D \| B: something is missing/)
  })

  it('the folder has another name', () => {
    expect(check(good, { folder: 'p08-dowels' }).problems.join()).toMatch(/p08-dowels/)
  })

  // Puzzles that cannot be played yet may still be waiting for their pages.
  it('says which pages are still to come when the puzzle is not in the game yet', () => {
    const { problems, notes } = check(change('teaches: [position,', 'teaches: [bent-pins,'), { needed: false })
    expect(problems).toEqual([])
    expect(notes.join()).toMatch(/bent.pins/)
  })
})

describe('approval', () => {
  const content = sound.content ?? ''
  const approved = (more: string) => `status: approved\n${more}`

  it('holds while nothing has changed', () => {
    expect(content).toMatch(/^[0-9a-f]{12}$/)
    expect(reviewProblems(approved(`reviewer: A. Reviewer\ndate: 2026-12-23\ncontent: ${content}\n`), content)).toEqual([])
  })

  // YAML would read a mark such as 123456789012 or 1234e5678901 as a number.
  it('reads a mark made only of digits', () => {
    expect(reviewProblems(approved('reviewer: A. Reviewer\ndate: 2026-12-23\ncontent: "012345678901"\n'), '012345678901')).toEqual([])
  })

  it('lapses when the puzzle changes', () => {
    const later = check(change('What is the largest boundary', 'What is the biggest boundary')).content ?? ''
    expect(later).not.toBe(content)
    expect(reviewProblems(approved(`reviewer: A. Reviewer\ndate: 2026-12-23\ncontent: ${content}\n`), later).join()).toMatch(/changed since/)
  })

  it('does not lapse over a comment', () => {
    expect(check(`# A note to self.\n${good}`).content).toBe(content)
  })

  it('lapses when a judgement or the words of a rule change, and not for anything else in the code', () => {
    const facts = { file: { id: 'x' }, outcomes: [['a', 'solved', 0, 1]], messages: { rule: 'Some words.' } }
    expect(fingerprint({ messages: { rule: 'Some words.' }, outcomes: [['a', 'solved', 0, 1]], file: { id: 'x' } })).toBe(fingerprint(facts))
    expect(fingerprint({ ...facts, outcomes: [['a', 'jams', 0, 1]] })).not.toBe(fingerprint(facts))
    expect(fingerprint({ ...facts, messages: { rule: 'Other words.' } })).not.toBe(fingerprint(facts))
  })

  it.each([
    ['no name', 'date: 2026-12-23\ncontent: MARK\n', /reviewer/],
    ['no date', 'reviewer: A. Reviewer\ncontent: MARK\n', /date/],
    ['no mark', 'reviewer: A. Reviewer\ndate: 2026-12-23\n', /content/],
  ])('needs a full record: %s', (_name, more, expected) => {
    expect(reviewProblems(approved(more.replace('MARK', content)), content).join()).toMatch(expected)
  })

  it('refuses a status it does not know', () => {
    expect(reviewProblems('status: aproved\n', content).join()).toMatch(/status/)
  })
})

describe('puzzle:new', () => {
  it.each(TEMPLATES)('makes a %s puzzle that works, apart from the words left to write', (kind) => {
    const { puzzle, review } = newPuzzle({ id: 'p17-something-new', title: 'Something new', kind })
    const { problems } = checkPuzzle({ folder: 'p17-something-new', text: puzzle, review, topics, needed: false })
    expect(problems.length).toBeGreaterThan(0)
    expect(problems.filter((p) => !p.includes('TODO'))).toEqual([])
    expect(review).toContain('status: draft')
  })

  it.each(['17-new', 'p7-new', 'p17-New', 'p17_new'])('refuses the name %s', (id) => {
    expect(() => newPuzzle({ id, title: 'New', kind: 'plates' })).toThrow(/p17-loose-bracket/)
  })

  it('refuses a number that is taken', () => {
    expect(() => newPuzzle({ id: 'p08-other', title: 'Other', kind: 'plates', taken: ['p08-dowel-cover'] })).toThrow(/p08-dowel-cover/)
  })
})

describe('the drawing that a puzzle starts from', () => {
  const seal = read('tests/fixtures/sealing-cover.yaml')
  const from = (drawn: string) => {
    const text = seal.replace(/^reference:/m, `starts_from: ${drawn}\nreference:`)
    return checkPuzzle({ folder: 'p03-sealing-cover', text, review: 'status: draft\n', topics }).problems.join('\n')
  }

  it('is wrong, and the puzzle says what happens to it', () => {
    expect(from('{ flatness: { value: 0.05, attach: size, datums: [] } }')).toBe('')
    expect(from('{ flatness: { value: 0.05, datums: [] } }')).toMatch(/starts from.*solves/)
    expect(from('{ flatness: { value: 0.03, datums: [] } }')).toMatch(/starts from.*works/)
    expect(from('{ flatness: { value: 0.07, attach: size, datums: [] } }')).toMatch(/starts from.*expect/)
  })

  it('may work where a pallet of rejects is there to get back, as long as it wastes good parts', () => {
    const drill = read('puzzles/p11-cordless-drill/puzzle.yaml')
    const check = (text: string) => checkPuzzle({ folder: 'p11-cordless-drill', text, review: 'status: draft\n', topics }).problems.join('\n')
    expect(check(drill)).toBe('')
    expect(check(drill.replace(/^rejects: .*$/m, ''))).toMatch(/starts from.*works/)
  })
})

describe('a choice between quotes', () => {
  const rail = read('puzzles/p12-fuel-rail/puzzle.yaml')
  const check = (text: string) => checkPuzzle({ folder: 'p12-fuel-rail', text, review: 'status: draft\n', topics, needed: false }).problems.join('\n')
  const swap = (from: string, to: string) => { if (!rail.includes(from)) throw new Error(`No ${from}`); return rail.replaceAll(from, to) }

  it('has one that is right, one that bursts and one that is wasteful', () => {
    expect(check(rail)).toBe('')
    // A tighter Harbor never bursts, and then there are two that only waste.
    const safe = swap('value: 0.4, modifier: M, datums: [A] } }, outcome: jams, margin: -0.05', 'value: 0.3, modifier: M, datums: [A] } }, outcome: wasteful, margin: 0').replace('from: Harbor, answer: { position: { value: 0.4,', 'from: Harbor, answer: { position: { value: 0.3,')
    expect(check(safe)).toMatch(/No quote lets through a part that fails/)
    const wide = swap('value: 0.5, datums: [A] } }, outcome: wasteful, margin: 0.05', 'value: 0.7, datums: [A] } }, outcome: jams, margin: -0.05').replace('from: North, answer: { position: { value: 0.5,', 'from: North, answer: { position: { value: 0.7,')
    expect(check(wide)).toMatch(/No quote turns down/)
  })

  it('says under expect what becomes of each of them', () => {
    expect(check(rail.replace(/^ {2}- \{ answer: \{ position: \{ value: 0\.5, datums: \[A\] \} \}, outcome: wasteful.*\n/m, ''))).toMatch(/North.*should be under expect/)
  })
})
