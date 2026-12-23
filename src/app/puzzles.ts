import { parse } from 'yaml'
import { loadPuzzle, type Puzzle } from '../puzzle/load'

const files = import.meta.glob<string>('../../puzzles/*/puzzle.yaml', { query: '?raw', import: 'default', eager: true })
const reviews = import.meta.glob<string>('../../puzzles/*/review.yaml', { query: '?raw', import: 'default', eager: true })

export type Entry = { puzzle: Puzzle; approved: boolean }

/** Puzzles this version can draw and act out. The others are written, but still need their own scenes. */
const PLAYABLE = ['p08-dowel-cover']

const read = (id: string): Entry => {
  const folder = `../../puzzles/${id}/`
  const [text, review] = [files[`${folder}puzzle.yaml`], reviews[`${folder}review.yaml`]]
  if (!text || !review) throw new Error(`Puzzle ${id} is missing a file`)
  return { puzzle: loadPuzzle(text), approved: (parse(review) as { status?: string }).status === 'approved' }
}

export const entries: readonly Entry[] = PLAYABLE.map(read)
export const comingCount = Object.keys(files).length - entries.length
