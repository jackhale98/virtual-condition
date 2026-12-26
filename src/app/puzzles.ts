import { parse } from 'yaml'
import inOrder from '../../puzzles/order.yaml?raw'
import { canShow, loadPuzzle, type Puzzle } from '../puzzle/load'

const files = import.meta.glob<string>('../../puzzles/*/puzzle.yaml', { query: '?raw', import: 'default', eager: true })
const reviews = import.meta.glob<string>('../../puzzles/*/review.yaml', { query: '?raw', import: 'default', eager: true })

/** Where a puzzle comes in the list. One that the file leaves out comes after the others. */
const order = parse(inOrder) as string[]
const place = (id: string) => order.includes(id) ? order.indexOf(id) : order.length

/** `playable` is false for puzzles that are written but still need their own drawings and scenes. */
export type Entry = { puzzle: Puzzle; approved: boolean; playable: boolean }

export const entries: readonly Entry[] = Object.entries(files).map(([path, text]) => {
  const review = reviews[path.replace('puzzle.yaml', 'review.yaml')]
  const puzzle = loadPuzzle(text)
  return { puzzle, playable: canShow(puzzle), approved: review !== undefined && (parse(review) as { status?: string }).status === 'approved' }
}).sort((a, b) => place(a.puzzle.id) - place(b.puzzle.id) || a.puzzle.id.localeCompare(b.puzzle.id))
