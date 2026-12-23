import { checkFolder, pick } from '../files'
import { percent, values } from '../words'

/** npm run puzzle:sweep -- p08 */
export default function run(names: string[]): number {
  for (const folder of pick(names)) {
    const { sweep, problems } = checkFolder(folder)
    console.log(`\n${folder}`)
    if (!sweep) {
      console.log(`  Not swept, because puzzle:check found:\n    ${problems.join('\n    ')}`)
      return 1
    }
    console.log(`  ${sweep.tried} answers tried. These always work, for the values of v shown:`)
    for (const form of sweep.forms) {
      console.log(`    ${form.words}\n        solves ${values(form.solved)}   wasteful ${values(form.wasteful)}   best score ${percent(form.bestScore)}${form.exact ? '' : '   (a few values tried)'}`)
    }
    console.log('  Sent back:')
    for (const { rule, count, example } of sweep.sentBack) console.log(`    ${String(count).padStart(6)}  ${rule}, such as ${example}`)
    for (const { words, score } of sweep.better) console.log(`  BETTER THAN THE REFERENCE: ${words}, ${percent(score)}`)
  }
  return 0
}
