import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadPage } from '../src/handbook/load'
import type { Page } from '../src/handbook/schema'
import { canShow, loadPuzzle } from '../src/puzzle/load'
import { type Checked, checkPuzzle, fingerprint, reviewProblems } from './check'

export const root = join(import.meta.dirname, '..')
const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8')
const folders = (name: string) => readdirSync(join(root, name), { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name).sort()

export const puzzleFolders = (): string[] => folders('puzzles')

/** The folders named on the command line, such as p08 or p08-dowel-cover, or all of them. */
export function pick(names: readonly string[]): string[] {
  const all = puzzleFolders()
  if (!names.length) return all
  return names.flatMap((name) => {
    const found = all.filter((folder) => folder === name || folder.startsWith(`${name}-`))
    if (!found.length) throw new Error(`There is no puzzle called ${name}. There are: ${all.join(', ')}.`)
    return found
  })
}

function playable(text: string): boolean {
  try {
    return canShow(loadPuzzle(text))
  } catch {
    // The check reports what is wrong with the file.
    return false
  }
}

const reviewOf = (kind: 'puzzles' | 'handbook', folder: string) => {
  if (!existsSync(join(root, kind, folder, 'review.yaml'))) throw new Error(`${kind}/${folder} has no review.yaml`)
  return read(kind, folder, 'review.yaml')
}

export function checkFolder(folder: string): Checked & { review: string } {
  const [text, review] = [read('puzzles', folder, 'puzzle.yaml'), reviewOf('puzzles', folder)]
  return { ...checkPuzzle({ folder, text, review, topics: folders('handbook'), needed: playable(text) }), review }
}

export type ReviewedPage = { page: Page; review: string; content: string; problems: string[] }

export const handbookPages = (): ReviewedPage[] => folders('handbook').map((folder) => {
  const [page, review] = [loadPage(read('handbook', folder, 'page.yaml')), reviewOf('handbook', folder)]
  const content = fingerprint(page)
  return { page, review, content, problems: reviewProblems(review, content) }
}).sort((a, b) => a.page.order - b.page.order)
