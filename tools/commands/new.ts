import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { puzzleFolders, root } from '../files'
import { type Kind, newPuzzle, TEMPLATES } from '../new'

/** npm run puzzle:new -- p17-loose-bracket "Loose bracket" plates */
export default function run([id, title, kind = 'plates']: string[]): number {
  if (!id || !title || !TEMPLATES.includes(kind as Kind)) {
    console.log(`Give a name, a title and a kind of part (${TEMPLATES.join(', ')}). For example:\n  npm run puzzle:new -- p17-loose-bracket "Loose bracket" plates`)
    return 1
  }
  try {
    const { puzzle, review } = newPuzzle({ id, title, kind: kind as Kind, taken: puzzleFolders() })
    const folder = join(root, 'puzzles', id)
    mkdirSync(folder)
    writeFileSync(join(folder, 'puzzle.yaml'), puzzle)
    writeFileSync(join(folder, 'review.yaml'), review)
  } catch (error) {
    console.log(error instanceof Error ? error.message : String(error))
    return 1
  }
  console.log(`Made puzzles/${id}. It works as it is. Write the parts marked TODO, change the numbers, then run:\n  npm run puzzle:check -- ${id.slice(0, 3)}\nIt is the last in the list until puzzles/order.yaml names it.`)
  return 0
}
