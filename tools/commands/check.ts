import { checkFolder, handbookPages, pick } from '../files'

/** npm run puzzle:check, or with names: npm run puzzle:check -- p08 p12 */
export default function check(names: string[]): number {
  let wrong = 0
  for (const folder of pick(names)) {
    const { problems, notes, content, sweep } = checkFolder(folder)
    console.log(problems.length ? `✗ ${folder}` : `✓ ${folder}  (${sweep?.tried} answers tried, mark ${content})`)
    for (const line of problems) console.log(`    ${line}`)
    for (const line of notes) console.log(`    Still to come: ${line}`)
    wrong += problems.length
  }
  for (const { page, problems } of handbookPages()) {
    if (problems.length) console.log(`✗ handbook/${page.id}`)
    for (const line of problems) console.log(`    ${line}`)
    wrong += problems.length
  }
  if (wrong) console.log(`\n${wrong} ${wrong === 1 ? 'problem' : 'problems'} to put right.`)
  return wrong ? 1 : 0
}
