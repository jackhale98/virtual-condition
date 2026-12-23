import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parse } from 'yaml'
import drawing from '../../src/drawing/drawing.css?raw'
import theme from '../../src/theme.css?raw'
import { topicsOf } from '../../src/puzzle/load'
import { reviewFile } from '../check'
import { checkFolder, handbookPages, pick, root } from '../files'
import { HandbookPacket, Packet } from '../Packet'
import styles from '../packet.css?raw'

/** The letters go inside the page, so that a packet is a single file that can be kept or sent. */
const fonts = theme.replace(/url\('\/fonts\/([^']+)'\)/g, (_all, name: string) =>
  `url('data:font/${name.split('.').pop()};base64,${readFileSync(join(root, 'public/fonts', name)).toString('base64')}')`)

/** npm run puzzle:review -- p08, with --out FOLDER to choose where the packets go. */
export default function run(args: string[]): number {
  const at = args.indexOf('--out')
  const out = resolve(at < 0 ? join(root, 'review') : args[at + 1] ?? 'review')
  const pages = handbookPages()
  mkdirSync(out, { recursive: true })
  const write = (name: string, title: string, body: string) => {
    const file = join(out, `${name}.html`)
    writeFileSync(file, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}: review packet</title><style>${fonts}${drawing}${styles}</style></head><body>${body}</body></html>\n`)
    console.log(`✓ ${file}`)
  }
  write('handbook', 'Handbook', renderToStaticMarkup(createElement(HandbookPacket, { pages })))
  let failed = 0
  for (const folder of pick(at < 0 ? args : args.filter((_, i) => i !== at && i !== at + 1))) {
    const { puzzle, sweep, content, problems, review } = checkFolder(folder)
    if (!puzzle || !sweep || !content || problems.length) {
      console.log(`✗ ${folder}: no packet until these are put right.\n    ${problems.join('\n    ')}`)
      failed++
      continue
    }
    const { status, questions } = reviewFile.parse(parse(review))
    const topics = topicsOf(puzzle)
    const body = renderToStaticMarkup(createElement(Packet, {
      puzzle, sweep, content, status, questions,
      pages: pages.filter((p) => topics.includes(p.page.id)),
      missing: puzzle.teaches.filter((topic) => !pages.some((p) => p.page.id === topic)),
    }))
    write(folder, puzzle.title, body)
  }
  return failed ? 1 : 0
}
