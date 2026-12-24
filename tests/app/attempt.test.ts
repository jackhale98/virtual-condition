import { describe, expect, it } from 'vitest'
import { change, type History, start, swapped } from '../../src/app/attempt'

const run = (...actions: Parameters<typeof change>[1][]): History => actions.reduce(change, start({}))

describe('editing the drawing', () => {
  it('adds a frame that leaves the choices to the player', () => {
    const { present } = run({ type: 'place', frame: 'position', attach: 'size' })
    // Nothing is filled in that would give the answer away.
    expect(present).toEqual({ position: { value: 0.5, datums: [], diameter: false, attach: 'size' } })
  })

  it('moves a frame that is already on the drawing instead of adding a second', () => {
    const { present } = run({ type: 'place', frame: 'position', attach: 'size' }, { type: 'edit', frame: 'position', set: { value: 0.2 } }, { type: 'place', frame: 'position', attach: 'surface' })
    expect(present.position).toMatchObject({ value: 0.2, attach: 'surface' })
  })

  it('removes optional things when they are cleared', () => {
    const { present } = run({ type: 'count', value: 4 }, { type: 'place', frame: 'position', attach: 'size' },
      { type: 'edit', frame: 'position', set: { modifier: 'M' } }, { type: 'edit', frame: 'position', set: { modifier: undefined } }, { type: 'count', value: undefined })
    expect(Object.keys(present)).toEqual(['position'])
    expect(present.position).not.toHaveProperty('modifier')
  })

  it('undoes and redoes one step at a time', () => {
    const after = run({ type: 'count', value: 4 }, { type: 'place', frame: 'position', attach: 'size' }, { type: 'undo' })
    expect(after.present).toEqual({ count: 4 })
    expect(change(after, { type: 'undo' }).present).toEqual({})
    expect(change(after, { type: 'redo' }).present).toHaveProperty('position')
  })

  it('forgets undone steps after a new change', () => {
    const after = run({ type: 'count', value: 4 }, { type: 'undo' }, { type: 'count', value: 3 })
    expect(change(after, { type: 'redo' })).toBe(after)
  })

  it('treats one drag of a slider as one step', () => {
    const drag = [0.4, 0.3, 0.2].map((value) => ({ type: 'edit', frame: 'position', set: { value }, gesture: 'drag-1' } as const))
    const after = run({ type: 'place', frame: 'position', attach: 'size' }, ...drag)
    expect(after.present.position?.value).toBe(0.2)
    expect(change(after, { type: 'undo' }).present.position?.value).toBe(0.5)
  })

  it('adds no step when nothing changes, and nothing breaks with an empty history', () => {
    const one = run({ type: 'count', value: 4 })
    expect(change(one, { type: 'count', value: 4 })).toBe(one)
    const empty = start({})
    expect(change(empty, { type: 'undo' })).toBe(empty)
    expect(change(empty, { type: 'remove', frame: 'position' })).toBe(empty)
  })

  it('clears everything in one step that can be undone', () => {
    const before = run({ type: 'count', value: 4 }, { type: 'place', frame: 'position', attach: 'size' })
    const cleared = change(before, { type: 'replace', answer: {} })
    expect(cleared.present).toEqual({})
    expect(change(cleared, { type: 'undo' }).present).toEqual(before.present)
  })

  it('starts a new undo step for each new drag', () => {
    const slide = (value: number) => ({ type: 'edit', frame: 'position', set: { value }, gesture: 'slide' }) as const
    const after = run({ type: 'place', frame: 'position', attach: 'size' }, slide(0.4), slide(0.3), { type: 'settle' }, slide(0.2), slide(0.1))
    expect(change(after, { type: 'undo' }).present.position?.value).toBe(0.3)
  })
})

describe('datums that can only change places', () => {
  const of = (...letters: string[]) => letters.map((letter) => ({ letter }))

  it('swaps a letter with the box it was in, so that no letter is there twice', () => {
    expect(swapped(of('A', 'B', 'C'), 1, 'C')).toEqual(of('A', 'C', 'B'))
    expect(swapped(of('A', 'B', 'C'), 2, 'A')).toEqual(of('C', 'B', 'A'))
  })

  it('takes a letter that is not there yet as it is, and leaves one that is there already', () => {
    expect(swapped(of('A', 'B'), 1, 'D')).toEqual(of('A', 'D'))
    expect(swapped(of('A', 'B', 'C'), 0, 'A')).toEqual(of('A', 'B', 'C'))
  })
})
