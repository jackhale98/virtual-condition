import { describe, expect, it } from 'vitest'
import { emptySave, progressIn, readSave, type Save, withProgress, writeSave } from '../../src/app/save'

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
  const flat = { flatness: { value: 0.05, attach: 'size' as const, datums: [] } }
  const puzzle = (...features: [string, ...string[]]) => ({ id: 'p03', problem: { player: { part: 'head', features } } })

  it('is what a colleague drew, until the player changes it', () => {
    const colleague = { ...puzzle('face'), startsFrom: { face: flat } }
    expect(progressIn(emptySave, colleague)).toEqual({ draft: { face: flat }, tries: [], solved: false })
    expect(progressIn(emptySave, puzzle('face')).draft).toEqual({ face: {} })
    expect(progressIn({ ...emptySave, puzzles: { p03: { draft: {}, tries: [], solved: false } } }, colleague).draft).toEqual({ face: {} })
  })

  it('leaves the name of the feature out of the save where there is only one, as every save so far does', () => {
    const progress = { draft: { face: flat }, tries: [{ answer: { face: {} }, outcome: 'jams' as const, margin: -0.1 }], solved: true }
    const kept = withProgress(emptySave, puzzle('face'), progress)
    expect(kept.puzzles).toEqual({ p03: { draft: flat, tries: [{ answer: {}, outcome: 'jams', margin: -0.1 }], solved: true } })
    expect(progressIn(readSave(writeSave(kept)).save, puzzle('face'))).toEqual(progress)
  })

  it('has the name of each feature where there are several', () => {
    const progress = { draft: { seal: flat, drum: {} }, tries: [{ answer: { seal: {}, drum: flat }, outcome: 'sent-back' as const }], solved: false }
    const kept = withProgress(emptySave, puzzle('seal', 'drum'), progress)
    expect(progressIn(readSave(writeSave(kept)).save, puzzle('seal', 'drum'))).toEqual(progress)
    // A save from before the puzzle had these features cannot be put on them, so it starts again.
    expect(progressIn(kept, puzzle('seal', 'sleeve')).draft).toEqual({ seal: {}, sleeve: {} })
  })
})
