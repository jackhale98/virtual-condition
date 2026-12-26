import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import { entries } from '../../src/app/puzzles'

const order = parse(readFileSync(join(import.meta.dirname, '../../puzzles/order.yaml'), 'utf8')) as string[]
const ids = entries.map((e) => e.puzzle.id)

it('names each puzzle once, and only puzzles that exist', () => {
  expect(new Set(order).size).toBe(order.length)
  expect(order.filter((id) => !ids.includes(id))).toEqual([])
})

it('puts the puzzles in the order of the file, and any that it leaves out after them', () => {
  expect(ids.slice(0, order.length)).toEqual(order)
  expect(ids.slice(order.length)).toEqual(ids.filter((id) => !order.includes(id)).sort())
})
