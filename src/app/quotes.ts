import { createTrial, shows, type Verdict } from '../engine'
import { answerToPart, type Puzzle, type Quote } from '../puzzle/load'
import type { Act } from './acts/types'
import type { Order } from './save'
import type { ShopNote } from './words'

/*
 * A puzzle where the player draws nothing. Three shops each sent a finished drawing, and the player stamps every one
 * of them: this is the one to order from, this one lets bad parts through, and this one turns good parts down. The
 * last two take a proof, which is the part that was on the bench when the stamp came down.
 */
export type { Order }
export type Stamp = Order[string]
export type Claim = Stamp['claim']

const sameStamp = (a: Stamp, b: Stamp) => a.claim === b.claim && JSON.stringify(Object.entries(a.made ?? {}).sort()) === JSON.stringify(Object.entries(b.made ?? {}).sort())

/** The order with one more stamp. There is only one of each, so it leaves the drawing where it was before. The same stamp again takes it away. */
export function stamp(order: Order, shop: string, next: Stamp): Order {
  const now = order[shop]
  const others = Object.fromEntries(Object.entries(order).filter(([name, { claim }]) => name !== shop && claim !== next.claim))
  return now && sameStamp(now, next) ? others : { ...others, [shop]: next }
}

export const complete = (order: Order, quotes: readonly Quote[]): boolean => quotes.every(({ from }) => order[from])
export const orderedFrom = (order: Order): string | undefined => Object.keys(order).find((shop) => order[shop]?.claim === 'order')

/** What was saved, as far as the puzzle still has those shops. */
export function stillThere(order: Order | undefined, quotes: readonly Quote[]): Order {
  return Object.entries(order ?? {}).reduce<Order>((kept, [shop, given]) => (quotes.some((q) => q.from === shop) && !Object.values(kept).some((s) => s.claim === given.claim) ? { ...kept, [shop]: given } : kept), {})
}

/** Whether what was said about one shop has been shown, and if not, what is wrong with the part that should have. */
export function evidence({ problem, ...puzzle }: Puzzle, act: Act, { from, answer }: Quote, { claim, made }: Stamp): { holds: boolean; words?: string } {
  if (claim === 'order') return { holds: true }
  if (!act.proves) throw new Error('On this bench nothing can be shown about a drawing')
  if (!made) return { holds: false, words: `Nothing was shown about ${from}.` }
  const trial = createTrial(problem)(answerToPart({ problem, ...puzzle }, answer), act.proves.made(made).state)
  return shows(trial, claim) ? { holds: true } : { holds: false, words: act.proves.not(from, claim, trial, made) }
}

/** What the player reads after placing the order, and whether that solves the puzzle. */
export function orderNote(puzzle: Puzzle, act: Act, order: Order, verdict: Verdict): { solved: boolean; note: ShopNote } {
  const { quotes = [] } = puzzle
  const shop = orderedFrom(order)
  const ordered = quotes.find((q) => q.from === shop)
  if (!ordered) throw new Error('Nothing was ordered')
  const { title, tone, lines } = act.verdict(verdict, answerToPart(puzzle, ordered.answer))
  const { part } = puzzle.names
  if (verdict.outcome !== 'solved') return { solved: false, note: { title, tone, lines: [`You ordered from ${ordered.from}. ${lines[0] ?? ''}`, ...lines.slice(1)] } }
  const others = quotes.filter((q) => q !== ordered)
  const unproven = others.flatMap((quote) => evidence(puzzle, act, quote, order[quote.from] ?? { claim: 'unsafe' }).words ?? [])
  if (unproven.length) return { solved: false, note: { title: 'Right shop, wrong reason', tone: 'fair', lines: [`Every ${part} from ${ordered.from} works, and no good one is scrapped.`, ...unproven] } }
  return { solved: true, note: { title, tone, lines: [...lines, `You also showed what ${others.map((q) => q.from).join(' and ')} would do.`] } }
}

export const CLAIM_WORDS: Record<Claim, string> = { order: 'Order here', unsafe: 'Lets bad ones through', wasteful: 'Scraps good ones' }

/** An order on one line, for the list of tries and for a report. */
export function orderWords({ quotes = [] }: Puzzle, act: Act, order: Order): string {
  return quotes.map(({ from }) => {
    const given = order[from]
    if (!given) return `${from}: no stamp`
    return `${from}: ${CLAIM_WORDS[given.claim].toLowerCase()}${given.made && act.proves ? ` (${act.proves.made(given.made).words})` : ''}`
  }).join('. ')
}
