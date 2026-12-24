import { parse } from 'yaml'
import { loadPage } from '../handbook/load'
import type { Page } from '../handbook/schema'

const files = import.meta.glob<string>('../../handbook/*/page.yaml', { query: '?raw', import: 'default', eager: true })
const reviews = import.meta.glob<string>('../../handbook/*/review.yaml', { query: '?raw', import: 'default', eager: true })

export type BookPage = { page: Page; approved: boolean }

/** Every page of the handbook, in order. */
export const pages: readonly BookPage[] = Object.entries(files)
  .map(([path, text]) => {
    const review = reviews[path.replace('page.yaml', 'review.yaml')]
    return { page: loadPage(text), approved: review !== undefined && (parse(review) as { status?: string }).status === 'approved' }
  })
  .sort((a, b) => a.page.order - b.page.order)

export const pageFor = (id: string | undefined): BookPage | undefined => pages.find((p) => p.page.id === id)

/** Where to read more about a reason the shop gives for sending a drawing back. */
export const RULE_PAGES: Readonly<Record<string, string>> = {
  'count-matches': 'pattern-count',
  'position-needs-round-zone': 'position',
  'position-on-size': 'position',
  'orientation-needs-datum': 'perpendicularity',
  'modifier-needs-size': 'mmc',
  'zero-needs-modifier': 'bonus',
  'no-material-condition': 'mmc',
  'unequal-within-total': 'unequally-disposed',
  'axis-needs-round-zone': 'straightness',
  'position-needs-a-place': 'position',
  'projected-needs-height': 'projected-zone',
  uncontrolled: 'datum-reference-frame',
  'runout-needs-axis': 'common-datum-axis',
  'runout-datum-as-made': 'common-datum-axis',
  'removed-in-2018': 'concentricity',
}
