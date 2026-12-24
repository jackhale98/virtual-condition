import { describe, expect, it } from 'vitest'
import { emptySave, progressIn, readSave, type Save, writeSave } from '../../src/app/save'

const save: Save = {
  version: 1,
  puzzles: {
    'p08-dowel-cover': {
      draft: { count: 4, position: { value: 0.2, modifier: 'M', datums: [{ letter: 'A' }], diameter: true, attach: 'size' } },
      tries: [{ answer: { count: 4 }, outcome: 'sent-back' }, { answer: { count: 4 }, outcome: 'wasteful', score: 0.93 }],
      solved: false,
    },
  },
  read: ['mmc'],
}

describe('saved progress', () => {
  it('reads back what it wrote', () => {
    expect(readSave(writeSave(save))).toEqual({ save, keep: false })
  })

  it('starts fresh when there is nothing saved', () => {
    expect(readSave(null)).toEqual({ save: emptySave, keep: false })
  })

  // Damaged data must never stop the game from opening.
  it.each(['', '{', 'null', '[]', '{"version":1}', '{"version":1,"puzzles":{"p08-dowel-cover":{"draft":{"count":"four"}}}}'])('starts fresh from damaged data: %s', (text) => {
    expect(readSave(text).save).toEqual(emptySave)
  })

  it('keeps the good puzzles when one is damaged', () => {
    const text = JSON.stringify({ ...save, puzzles: { ...save.puzzles, 'p09-x': { draft: 7 } } })
    expect(readSave(text).save).toEqual(save)
  })

  it('opens a save from before the handbook', () => {
    const { read, ...old } = save
    expect(read).toEqual(['mmc'])
    expect(readSave(JSON.stringify(old)).save).toEqual({ ...save, read: [] })
  })

  it('reads back what the player said about three quotes, and opens a puzzle from before it had any', () => {
    const order = { Hill: { claim: 'order' as const }, North: { claim: 'wasteful' as const, made: { size: 10, off: 0.3 } } }
    const quoted: Save = { ...save, puzzles: { p12: { draft: {}, tries: [{ answer: {}, outcome: 'solved', order, proven: false }], solved: false, order } } }
    expect(readSave(writeSave(quoted)).save).toEqual(quoted)
    const before = { draft: {}, tries: [{ answer: {}, outcome: 'jams' as const, margin: -0.1 }], solved: true }
    expect(readSave(writeSave({ ...save, puzzles: { p12: before } })).save.puzzles).toEqual({ p12: before })
    // What cannot be read of it is left out, without losing the rest.
    expect(readSave(JSON.stringify({ ...save, puzzles: { p12: { ...before, order: { Hill: 'best' } } } })).save.puzzles.p12).toMatchObject(before)
  })

  it('leaves progress from a newer version of the game alone', () => {
    expect(readSave('{"version":2,"puzzles":{}}')).toEqual({ save: emptySave, keep: true })
  })
})

describe('where a puzzle starts', () => {
  const drawn = { flatness: { value: 0.05, attach: 'size' as const, datums: [] } }

  it('is what a colleague drew, until the player changes it', () => {
    expect(progressIn(emptySave, { id: 'p03', startsFrom: drawn })).toEqual({ draft: drawn, tries: [], solved: false })
    expect(progressIn(emptySave, { id: 'p03' }).draft).toEqual({})
    const changed = { draft: {}, tries: [], solved: false }
    expect(progressIn({ ...emptySave, puzzles: { p03: changed } }, { id: 'p03', startsFrom: drawn })).toEqual(changed)
  })
})
