import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import form from '../../.github/ISSUE_TEMPLATE/puzzle.yml?raw'
import { reportLink } from '../../src/app/report'
import { entries } from '../../src/app/puzzles'
import { createJudge } from '../../src/engine'
import { answerToParts } from '../../src/puzzle/load'
import { asWritten, featuresOf } from '../../src/puzzle/answers'
import { type Answer, answer as answerForm } from '../../src/puzzle/schema'

type Field = { type: string; id?: string; attributes: { label?: string; options?: string[] }; validations?: { required?: boolean } }
const { body: fields } = parse(form) as { body: Field[] }
const open = (link: string) => { const url = new URL(link); return { url, get: (id: string) => url.searchParams.get(id) ?? '' } }

describe.each(entries.map((e) => [e.puzzle.id, e] as const))('a report about %s', (id, entry) => {
  const { puzzle } = entry
  const { answer } = puzzle.expect[0] ?? { answer: puzzle.reference }
  const [part, ...others] = answerToParts(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(part, ...others)
  const { url, get } = open(reportLink(entry, answer, { verdict }))

  it('opens the form on the project itself, and only fills in boxes that the form has', () => {
    expect(url.origin + url.pathname).toBe('https://github.com/jackhale98/virtual-condition/issues/new')
    expect(get('template')).toBe('puzzle.yml')
    const boxes = fields.map((f) => f.id)
    for (const name of url.searchParams.keys()) if (name !== 'template' && name !== 'title') expect(boxes).toContain(name)
    expect(url.href.length).toBeLessThan(4000)
  })

  it('names the puzzle, and whether it was reviewed', () => {
    expect(get('title')).toContain(puzzle.title)
    expect(get('puzzle')).toBe(`${id} (${entry.approved ? 'approved' : 'draft'})`)
  })

  it('holds the drawing in a form that can be pasted into the puzzle file', () => {
    const [, written = ''] = get('drawing').split('\n')
    // A size is a pair in the file, and has names once it is read.
    const inFile = ({ size, ...frames }: Answer) => answerForm.parse({ ...frames, ...(size && { size: [size.min, size.max] }) })
    const features = featuresOf(puzzle.problem)
    const file = parse(written) as Record<string, unknown>
    if (features.length === 1) expect(answerForm.parse(file)).toEqual(inFile(asWritten(features, answer) as Answer))
    else expect(Object.fromEntries(features.map((f) => [f, answerForm.parse(file[f] ?? {})]))).toEqual(Object.fromEntries(features.map((f) => [f, inFile(answer[f] ?? {})])))
  })

  it('says what the shop answered', () => { expect(get('shop')).toContain(verdict.outcome) })
})

describe('a report', () => {
  const [entry] = entries
  if (!entry) throw new Error('No puzzles')
  const { reference } = entry.puzzle

  it('says so when the drawing has not been sent yet', () => { expect(open(reportLink(entry, reference, {})).get('shop')).toBe('Not sent to the shop yet.') })
  it('carries the message when the game itself broke', () => { expect(open(reportLink(entry, reference, { broken: 'Formula 0.1, search 0.2' })).get('shop')).toContain('Formula 0.1, search 0.2') })
  it('leaves what is wrong for the person to say, and asks for nothing else', () => {
    expect(fields.filter((f) => f.validations?.required).map((f) => f.id)).toEqual(['wrong'])
    expect(open(reportLink(entry, reference, {})).get('wrong')).toBe('')
  })
})
